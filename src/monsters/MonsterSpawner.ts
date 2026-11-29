import type Phaser from 'phaser';
import type { Point, TileCoord } from '../core/types';
import { entersTile } from '../world/navigation/Occupancy';
import type { CollisionQuery } from '../player/PlayerMovement';
import type { PerformanceManager } from '../systems/performance/PerformanceManager';
import type { IsometricMap } from '../world/IsometricMap';
import type { TileBox } from '../world/structures/StructureLayer';
import { ELITE_RESPAWNS, eliteSpawnKey } from './EliteRespawn';
import { isElite, MONSTER_DEFINITIONS } from './MonsterDefinition';
import { MonsterEntity, type MonsterCombatContext } from './MonsterEntity';
import type { MonsterSpawnPoint } from './MonsterSpawns';

export interface SpawnConstraints {
  /** World-space point monsters must keep away from (e.g. the player spawn), with the minimum distance. */
  avoid: { world: Point; minDistancePx: number };
  /** Tile-space areas monsters must not overlap (e.g. the player's spawn collision box). */
  reserved: TileBox[];
  /** The map (Elites keep their respawn time per map spawn point across visits). */
  mapId?: string;
}

export interface SpawnReport {
  spawned: MonsterEntity[];
  rejected: { point: MonsterSpawnPoint; reason: string }[];
}

const overlaps = (a: TileBox, b: TileBox): boolean =>
  a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

/**
 * Validates spawn points against the map, creates monsters and drives their (idle) movement.
 * Kept separate from player logic: the scene passes player-related constraints in.
 * Invalid spawn points are reported, never placed.
 */
export class MonsterSpawner {
  private readonly monsters: MonsterEntity[] = [];
  private readonly buildings: TileBox[];
  /**
   * The player's ground tile (null: none to avoid - not alive): a monster never moves its own ground position onto
   * it, so the two never share a tile (one that is already on it may walk off). Set by the scene.
   */
  playerTile: (() => TileCoord | null) | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly map: IsometricMap,
  ) {
    this.buildings = map.structures.footprints();
  }

  spawn(points: readonly MonsterSpawnPoint[], constraints: SpawnConstraints): SpawnReport {
    const report: SpawnReport = { spawned: [], rejected: [] };
    for (const point of points) {
      const reason = this.validate(point, constraints);
      if (reason) {
        report.rejected.push({ point, reason });
        continue;
      }
      const definition = MONSTER_DEFINITIONS[point.monster];
      // Placeholder until the entity exists; the query needs the entity to ignore itself.
      let self: MonsterEntity | null = null;
      const collision: CollisionQuery = { isAreaFree: (box) => this.isAreaFreeFor(self, box) };
      const monster = new MonsterEntity(
        this.scene,
        this.map,
        definition,
        { x: point.col + 0.5, y: point.row + 0.5 },
        collision,
        point.col * 1009 + point.row * 31 + 7,
      );
      self = monster;
      if (definition.socialAggro) monster.onProvoked = (m) => this.alertPack(m);
      if (isElite(definition) && constraints.mapId) {
        monster.eliteKey = eliteSpawnKey(constraints.mapId, point.monster, point.col, point.row);
        // died on an earlier visit and not due yet: it waits, gone, for exactly the time that is left
        if (ELITE_RESPAWNS.remainingMs(monster.eliteKey) > 0) monster.startGone();
      }
      this.monsters.push(monster);
      report.spawned.push(monster);
    }
    if (report.rejected.length > 0) {
      console.warn(
        `[monsters] ${report.rejected.length} spawn point(s) rejected:`,
        report.rejected.map((r) => `${r.point.monster}@(${r.point.col},${r.point.row}): ${r.reason}`),
      );
    }
    return report;
  }

  /**
   * Moves monsters and runs their combat states. Wandering monsters in the "dormant" distance band (far
   * from the camera) are skipped; fighting, returning, dying and respawning ones always update.
   */
  update(deltaMs: number, camera: Phaser.Cameras.Scene2D.Camera, performance: PerformanceManager, ctx: MonsterCombatContext): void {
    const cx = camera.midPoint.x;
    const cy = camera.midPoint.y;
    for (const monster of this.monsters) {
      if (monster.getMode() === 'wander') {
        if (!monster.moves) continue;
        const w = monster.world;
        if (performance.priorityForDistance(Math.hypot(w.x - cx, w.y - cy)) === 'dormant') continue;
      }
      monster.update(deltaMs, (p) => this.isAreaFreeFor(monster, monster.footprint(p)), ctx);
    }
  }

  getMonsters(): readonly MonsterEntity[] {
    return this.monsters;
  }

  /**
   * Social Aggro: a monster was attacked - the living ones of its kind within its radius (from where it stands) that
   * are not fighting yet join against the same attacker. One step only: those that join alert nobody.
   */
  alertPack(attacked: MonsterEntity): MonsterEntity[] {
    const social = attacked.definition.socialAggro;
    if (!social) return [];
    const at = attacked.position;
    return this.monsters.filter(
      (m) => m !== attacked && m.definition.id === attacked.definition.id && m.isAlive() && Math.hypot(m.position.x - at.x, m.position.y - at.y) <= social.radiusTiles && m.joinFight(),
    );
  }

  /** Map collision + no buildings + no other monster + not onto the player's tile. */
  private isAreaFreeFor(self: MonsterEntity | null, box: TileBox): boolean {
    if (!this.map.isAreaFree(box)) return false;
    if (this.buildings.some((b) => overlaps(box, b))) return false;
    if (self && entersTile(self.position, box, this.playerTile?.() ?? null)) return false;
    return !this.monsters.some((m) => m !== self && m.isAlive() && overlaps(box, m.footprint()));
  }

  /** Returns why a point is invalid, or null when it may be used. */
  private validate(point: MonsterSpawnPoint, constraints: SpawnConstraints): string | null {
    const definition = MONSTER_DEFINITIONS[point.monster];
    if (!definition) return `unknown monster "${point.monster}"`;
    const { col, row } = point;
    if (!this.map.isInside(col, row)) return 'outside the map';
    if (this.map.isTileBlocked(col, row)) return 'blocked tile (obstacle)';
    if (this.buildings.some((f) => col >= f.minX && col < f.maxX && row >= f.minY && row < f.maxY)) {
      return 'inside a building';
    }

    const x = col + 0.5;
    const y = row + 0.5;
    const r = definition.footprintRadius;
    const box: TileBox = { minX: x - r, minY: y - r, maxX: x + r, maxY: y + r };
    if (!this.map.isAreaFree(box)) return 'footprint touches a wall, obstacle or the map edge';

    const world = this.map.tileToWorld(x, y);
    const distance = Math.hypot(world.x - constraints.avoid.world.x, world.y - constraints.avoid.world.y);
    if (distance < constraints.avoid.minDistancePx) return `only ${distance.toFixed(1)}px from the player spawn`;
    if (constraints.reserved.some((area) => overlaps(box, area))) return 'overlaps the player spawn area';
    if (this.monsters.some((m) => overlaps(box, m.footprint()))) return 'overlaps another monster';
    return null;
  }
}
