import type { TileCoord } from '../../core/types';
import type { CollisionQuery } from '../../player/PlayerMovement';
import type { TileBox } from '../structures/StructureLayer';
import type { NavigationGrid } from './Pathfinder';

/**
 * The tiles living monsters and NPCs stand on now - by their ground position (the tile under the feet), never by
 * their sprite. Set again every frame (monsters walk, die and respawn); `revision` grows only when the set really
 * changed, so cached walkability stays valid while nothing moved to another tile. Pure: no Phaser.
 */
export class TileOccupancy {
  private tiles = new Set<number>();
  private signature = '';
  revision = 0;

  constructor(readonly cols: number) {}

  /** The occupied tiles now (duplicates are fine). */
  set(tiles: Iterable<TileCoord>): void {
    const next = new Set<number>();
    for (const t of tiles) next.add(t.row * this.cols + t.col);
    const signature = [...next].sort((a, b) => a - b).join(',');
    if (signature === this.signature) return;
    this.signature = signature;
    this.tiles = next;
    this.revision++;
  }

  has(col: number, row: number): boolean {
    return this.tiles.has(row * this.cols + col);
  }

  get size(): number {
    return this.tiles.size;
  }
}

/** The tile under a ground point. */
export function tileOf(p: { x: number; y: number }): TileCoord {
  return { col: Math.floor(p.x), row: Math.floor(p.y) };
}

/** Tiles a footprint box overlaps (a box ending exactly on a tile edge does not reach into the next tile). */
export function tilesUnder(box: TileBox): TileCoord[] {
  const out: TileCoord[] = [];
  const c1 = Math.ceil(box.maxX) - 1;
  const r1 = Math.ceil(box.maxY) - 1;
  for (let row = Math.floor(box.minY); row <= r1; row++) for (let col = Math.floor(box.minX); col <= c1; col++) out.push({ col, row });
  return out;
}

/**
 * One walker's collision (the player's): the map's own footprint collision (blocked tiles, walls, objects) plus the
 * tiles taken by living monsters and NPCs. Used by its movement (click-to-move, W A S D, the joystick) AND by its
 * pathfinder, so a path is only ever planned through tiles the walker may really enter.
 *
 * A tile the walker already overlaps never blocks it (a monster that wandered onto the player's tile, a landing from
 * a leap): it can always step away, it just cannot step further into another occupied tile.
 */
export class WalkerCollision implements NavigationGrid, CollisionQuery {
  constructor(
    private readonly grid: NavigationGrid,
    private readonly occupancy: TileOccupancy,
    /** The walker's footprint where it stands now. */
    private readonly self: () => TileBox,
  ) {}

  get cols(): number {
    return this.grid.cols;
  }

  get rows(): number {
    return this.grid.rows;
  }

  /** Changes with the map, with the occupied tiles and with the tiles the walker itself stands on. */
  get revision(): string {
    return `${this.grid.revision ?? 0}|${this.occupancy.revision}|${this.ownTilesKey()}`;
  }

  isInside(col: number, row: number): boolean {
    return this.grid.isInside(col, row);
  }

  isAreaFree(box: TileBox): boolean {
    return this.grid.isAreaFree(box) && !this.blockedByOthers(box);
  }

  /** The box reaches into a tile another one stands on (one the walker does not stand on already). */
  blockedByOthers(box: TileBox): boolean {
    if (this.occupancy.size === 0) return false;
    let own: TileCoord[] | null = null;
    for (const t of tilesUnder(box)) {
      if (!this.occupancy.has(t.col, t.row)) continue;
      own ??= tilesUnder(this.self());
      if (!own.some((o) => o.col === t.col && o.row === t.row)) return true;
    }
    return false;
  }

  /** Someone (a living monster, an NPC) stands on this tile. */
  occupied(col: number, row: number): boolean {
    return this.occupancy.has(col, row);
  }

  private ownTilesKey(): string {
    return tilesUnder(this.self())
      .map((t) => t.row * this.grid.cols + t.col)
      .join(',');
  }
}

/**
 * The tiles taken now: every NPC's own tile and the ground tile of every LIVING monster. A dying monster frees its
 * tile on the frame it dies; a respawned one takes its tile again.
 */
export function occupiedTiles(npcTiles: readonly TileCoord[], monsters: readonly { position: { x: number; y: number }; isAlive(): boolean }[]): TileCoord[] {
  const out = [...npcTiles];
  for (const m of monsters) if (m.isAlive()) out.push(tileOf(m.position));
  return out;
}

/**
 * Would a monster at `from` move its ground position (the centre of `box`) onto `tile`? Ground positions only - not
 * sprites, not footprints - the same rule as the player's (WalkerCollision). Used by MonsterSpawner. Already standing
 * on it is no move onto it: it may walk off.
 */
export function entersTile(from: { x: number; y: number }, box: TileBox, tile: TileCoord | null): boolean {
  if (!tile) return false;
  const cx = Math.floor((box.minX + box.maxX) / 2);
  const cy = Math.floor((box.minY + box.maxY) / 2);
  if (cx !== tile.col || cy !== tile.row) return false;
  return Math.floor(from.x) !== tile.col || Math.floor(from.y) !== tile.row;
}
