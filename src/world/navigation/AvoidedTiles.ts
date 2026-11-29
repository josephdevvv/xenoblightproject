import type { Point, TileCoord } from '../../core/types';
import type { TileBox } from '../structures/StructureLayer';
import { tilesUnder } from './Occupancy';
import type { NavigationGrid } from './Pathfinder';

/** How long a tile the walker got stuck at stays out of its routes (game time). */
export const AVOID_MS = 3000;

/**
 * Tiles a walker got stuck at recently - pure (no Phaser). Routes planned meanwhile go around them, so a walk that was
 * blocked is not sent down the same blocked way again (also not by a new walk to the same place, e.g. the combat loop
 * re-planning its approach). They expire after AVOID_MS: a monster that stood in the way is not avoided for good.
 */
export class AvoidedTiles {
  private readonly until = new Map<number, number>();
  private clock = 0;
  /** Grows with every change (path caches refresh). */
  version = 0;

  constructor(
    readonly cols: number,
    private readonly ttlMs = AVOID_MS,
  ) {}

  /** Game time passes: expired tiles are dropped. */
  tick(deltaMs: number): void {
    this.clock += deltaMs;
    for (const [key, end] of this.until) {
      if (end <= this.clock) {
        this.until.delete(key);
        this.version++;
      }
    }
  }

  add(tile: TileCoord): void {
    this.until.set(tile.row * this.cols + tile.col, this.clock + this.ttlMs);
    this.version++;
  }

  has(col: number, row: number): boolean {
    return this.until.has(row * this.cols + col);
  }

  clear(): void {
    if (!this.until.size) return;
    this.until.clear();
    this.version++;
  }

  get size(): number {
    return this.until.size;
  }
}

/**
 * The grid a walker's routes are planned on: its own collision plus the tiles it avoids for now, and the tiles it keeps
 * off (portals: stepping on one warps to another map) unless the walk's destination is on that very tile. Movement
 * itself never uses this - only planning: nothing is ever walked through or around by a shortcut. A tile the walker
 * already stands on never counts (it can always step off it).
 */
export class AvoidingGrid implements NavigationGrid {
  private readonly keepOffTiles = new Set<number>();
  /** The tile of the walk's destination (a kept-off tile there is allowed: a click on a portal walks onto it). */
  private destination = -1;

  constructor(
    private readonly grid: NavigationGrid,
    readonly avoided: AvoidedTiles,
    private readonly self: () => TileBox,
  ) {}

  /** Tiles routes never cross (portals of this map). */
  keepOff(tiles: Iterable<TileCoord>): void {
    this.keepOffTiles.clear();
    for (const t of tiles) this.keepOffTiles.add(t.row * this.grid.cols + t.col);
  }

  /** Where the walk being planned goes (null: none). */
  setDestination(p: Point | null): void {
    this.destination = p ? Math.floor(p.y) * this.grid.cols + Math.floor(p.x) : -1;
  }

  get cols(): number {
    return this.grid.cols;
  }

  get rows(): number {
    return this.grid.rows;
  }

  get revision(): string {
    // the destination matters only when it is on a kept-off tile (path caches stay valid for every other walk)
    const to = this.keepOffTiles.has(this.destination) ? this.destination : -1;
    return `${this.grid.revision ?? 0}|avoid${this.avoided.version}|to${to}`;
  }

  isInside(col: number, row: number): boolean {
    return this.grid.isInside(col, row);
  }

  isAreaFree(box: TileBox): boolean {
    if (!this.grid.isAreaFree(box)) return false;
    if (!this.avoided.size && !this.keepOffTiles.size) return true;
    let own: TileCoord[] | null = null;
    for (const t of tilesUnder(box)) {
      const key = t.row * this.grid.cols + t.col;
      const keptOff = this.keepOffTiles.has(key) && key !== this.destination;
      if (!keptOff && !this.avoided.has(t.col, t.row)) continue;
      own ??= tilesUnder(this.self());
      if (!own.some((o) => o.col === t.col && o.row === t.row)) return false;
    }
    return true;
  }
}
