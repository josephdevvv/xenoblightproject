import type { Point, TileCoord } from '../core/types';
import type { DecorPlacement, MapDefinition, MapObjectPlacement, MapObjectType, SurfaceType } from './MapData';
import type { MapObjectSpec } from './objects/MapObjectCatalog';
import { anchorOf, depthBoxOf, isSolidTile, solidBoxes, solidTiles } from './objects/ObjectGeometry';
import { resolveObject, type ResolvedObject } from './objects/ObjectRegistry';
import { STRUCTURE_BLUEPRINTS, type FloorType } from './structures/StructureBlueprints';
import { boxesOverlap, structurePieces, wallRunPieces, type PieceSpec, type TileBox } from './structures/StructureGeometry';

export type GroundType = 'ground' | SurfaceType | 'vent' | 'floor' | 'stone_floor' | 'rubble_floor';

const FLOOR_GROUND: Record<FloorType, GroundType> = { wood: 'floor', stone: 'stone_floor', rubble: 'rubble_floor' };

/** A placed prop (map-level or part of a building). (col, row) = minimum footprint tile as placed. */
export interface ObjectInstance extends TileCoord {
  type: MapObjectType;
  /** The map data it came from (orientation, variant, visual offset, scale) - what a save writes back. */
  placement: MapObjectPlacement;
  /** Gameplay data in the PLACED orientation (a mirrored instance: the catalog's spec transposed). */
  spec: MapObjectSpec;
  /** Whether it is drawn with Flip X and which art is drawn (see ObjectRegistry.resolveObject). */
  resolved: ResolvedObject;
  /** Tile-space footprint box (reserved: nothing else is placed on it). */
  box: TileBox;
  /** The box it depth-sorts by: its own depth box, its walls' base, its solid tiles, else the footprint. */
  depthBox: TileBox;
  /** Ground point the sprite stands on (its ground anchor - the footprint centre by default; tile space). */
  centre: Point;
  /** Index of the structure it belongs to (an interior prop), or -1 for a map-level object. */
  structure: number;
  /** What it blocks: whole tiles (row * cols + col) and fractional boxes. */
  blockedTiles: number[];
  solids: { box: TileBox }[];
}

/** Index of the structure (in definition.structures) whose footprint holds a tile, or -1. */
type StructureIndex = number;

/**
 * Pure map model: ground types, blocked tiles, props, wall pieces and collision - everything a map
 * needs except rendering. Shared by IsometricMap (game) and the navigation tests, so validation
 * checks exactly the collision the player experiences.
 *
 * Throws on invalid data (overlapping props / buildings, props outside the map, blocked spawn) so
 * a broken map fails at load time instead of producing invisible walls.
 */
export class MapLayout {
  readonly cols: number;
  readonly rows: number;
  readonly ground: GroundType[][];
  readonly objects: ObjectInstance[] = [];
  readonly pieces: PieceSpec[] = [];
  readonly decor: DecorPlacement[] = [];
  readonly footprints: TileBox[] = [];

  private readonly blocked: boolean[][];
  /** Footprints of solid objects (whole lot, walkable or not): no other object may be placed there. */
  private readonly reserved: boolean[][];
  /** Reserved tiles that are open ground all the same (a plot around a building's walls): ground details may lie there. */
  private readonly openLot: boolean[][];
  private readonly owner: StructureIndex[][];
  /** Coarse grid of solid boxes - wall pieces and objects' ground collision (cell = 4 x 4 tiles) - for fast queries. */
  private readonly pieceGrid = new Map<number, { box: TileBox }[]>();
  /** Tiles blocked by the map itself (MapDefinition.blocked): they stay blocked when an object on them is removed. */
  private readonly alwaysBlocked = new Set<number>();
  /** Grows with every change to collision after loading (objects added / removed): cached walkability is stale. */
  revision = 0;

  constructor(readonly definition: MapDefinition) {
    const d = definition;
    this.cols = d.cols;
    this.rows = d.rows;
    this.ground = Array.from({ length: this.rows }, () => Array<GroundType>(this.cols).fill('ground'));
    this.blocked = Array.from({ length: this.rows }, () => Array<boolean>(this.cols).fill(false));
    this.reserved = Array.from({ length: this.rows }, () => Array<boolean>(this.cols).fill(false));
    this.openLot = Array.from({ length: this.rows }, () => Array<boolean>(this.cols).fill(false));
    this.owner = Array.from({ length: this.rows }, () => Array<StructureIndex>(this.cols).fill(-1));

    for (const r of d.paths) {
      for (let row = r.row; row < r.row + r.h; row++) {
        for (let col = r.col; col < r.col + r.w; col++) {
          if (this.isInside(col, row)) this.ground[row][col] = r.surface ?? 'path';
        }
      }
    }
    for (const v of d.vents) {
      if (this.isInside(v.col, v.row)) this.ground[v.row][v.col] = 'vent';
    }

    // Buildings: floor tiles, wall pieces, interior props.
    d.structures.forEach((s, index) => {
      const bp = STRUCTURE_BLUEPRINTS[s.type];
      const box: TileBox = { minX: s.col, minY: s.row, maxX: s.col + bp.width, maxY: s.row + bp.height };
      if (!this.isInside(box.minX, box.minY) || !this.isInside(box.maxX - 1, box.maxY - 1)) {
        throw new Error(`Map "${d.id}": structure ${s.type} at (${s.col}, ${s.row}) lies outside the map.`);
      }
      for (let row = box.minY; row < box.maxY; row++) {
        for (let col = box.minX; col < box.maxX; col++) {
          if (this.owner[row][col] !== -1) throw new Error(`Map "${d.id}": structures overlap at (${col}, ${row}).`);
          this.owner[row][col] = index;
          this.ground[row][col] = FLOOR_GROUND[bp.floor];
        }
      }
      this.footprints.push(box);
      this.pieces.push(...structurePieces(s.type, s.col, s.row));
      for (const p of bp.props ?? []) this.placeObject({ type: p.type, col: s.col + p.x, row: s.row + p.y }, index);
    });

    for (const run of d.walls ?? []) this.pieces.push(...wallRunPieces(run));

    for (const o of d.objects) this.placeObject(o, -1);
    for (const t of d.blocked ?? []) {
      if (!this.isInside(t.col, t.row)) throw new Error(`Map "${d.id}": blocked tile (${t.col}, ${t.row}) lies outside the map.`);
      this.blocked[t.row][t.col] = true;
      this.alwaysBlocked.add(t.row * this.cols + t.col);
    }

    for (const p of this.pieces) if (p.solid) this.addSolid(p);

    this.decor.push(...(d.decor ?? []));
    this.scatterDecor();

    const { col, row } = d.spawn;
    if (!this.isInside(col, row) || this.blocked[row][col]) {
      throw new Error(`Map "${d.id}": spawn tile (${col}, ${row}) is outside the map or blocked.`);
    }
  }

  // -------------------------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------------------------

  isInside(col: number, row: number): boolean {
    return col >= 0 && row >= 0 && col < this.cols && row < this.rows;
  }

  isTileBlocked(col: number, row: number): boolean {
    return !this.isInside(col, row) || this.blocked[row][col];
  }

  isWalkable(x: number, y: number): boolean {
    return !this.isTileBlocked(Math.floor(x), Math.floor(y));
  }

  /** The structure footprint containing a tile (index into definition.structures), or -1. */
  structureAt(col: number, row: number): number {
    return this.isInside(col, row) ? this.owner[row][col] : -1;
  }

  /**
   * Movement collision for a footprint box (smaller than one tile): blocked tiles are tested at the
   * four corners, thin walls and posts with a box-overlap test.
   */
  isAreaFree(box: TileBox): boolean {
    if (
      !this.isWalkable(box.minX, box.minY) ||
      !this.isWalkable(box.maxX, box.minY) ||
      !this.isWalkable(box.minX, box.maxY) ||
      !this.isWalkable(box.maxX, box.maxY)
    ) {
      return false;
    }
    return !this.collidesWithPiece(box);
  }

  /** Thin walls, posts and objects' ground collision (box overlap). */
  collidesWithPiece(box: TileBox): boolean {
    for (const key of this.cellsOf(box)) {
      const list = this.pieceGrid.get(key);
      if (list && list.some((p) => boxesOverlap(box, p.box))) return true;
    }
    return false;
  }

  /** Deterministic per-tile random value in [0, 1) (stable when the map grows). */
  tileNoise(col: number, row: number, salt = 0): number {
    let h = (this.definition.seed ^ Math.imul(col + 1, 374761393) ^ Math.imul(row + 7, 668265263) ^ Math.imul(salt + 3, 2246822519)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // -------------------------------------------------------------------------------------------
  // Construction helpers
  // -------------------------------------------------------------------------------------------

  /**
   * Why a placement cannot stand there (null = it can): unknown type / variant, not mirrorable, off the tile grid,
   * outside the map, on a structure it does not belong to, or on another object's footprint.
   */
  placementProblem(p: MapObjectPlacement, structure: StructureIndex = -1): string | null {
    const resolved = resolveObject(p);
    if ('error' in resolved) return resolved.error;
    return this.footprintProblem(p, resolved.spec, structure);
  }

  /**
   * Adds an object to a loaded map (the editor; later doors, destructibles). Same rules as load-time placement -
   * throws when it does not fit. Collision and depth data update at once; `revision` tells path caches to refresh.
   */
  addObject(p: MapObjectPlacement): ObjectInstance {
    const instance = this.placeObject(p, -1);
    this.revision++;
    return instance;
  }

  /** Removes a placed object: its tiles and boxes stop blocking and its footprint is free again. */
  removeObject(o: ObjectInstance): void {
    const index = this.objects.indexOf(o);
    if (index < 0) return;
    this.objects.splice(index, 1);
    if (o.spec.category === 'blocking') {
      for (let r = o.row; r < o.row + o.spec.h; r++) {
        for (let c = o.col; c < o.col + o.spec.w; c++) {
          this.reserved[r][c] = false;
          this.openLot[r][c] = false;
        }
      }
    }
    for (const key of o.blockedTiles) {
      if (!this.alwaysBlocked.has(key)) this.blocked[Math.floor(key / this.cols)][key % this.cols] = false;
    }
    for (const solid of o.solids) {
      for (const key of this.cellsOf(solid.box)) {
        const list = this.pieceGrid.get(key);
        const i = list ? list.indexOf(solid) : -1;
        if (i >= 0) list!.splice(i, 1);
      }
    }
    this.revision++;
  }

  private footprintProblem(p: MapObjectPlacement, spec: MapObjectSpec, structure: StructureIndex): string | null {
    const { type, col, row } = p;
    if (!Number.isInteger(col) || !Number.isInteger(row)) return `object ${type} at (${col}, ${row}) is not on a whole tile`;
    for (let r = row; r < row + spec.h; r++) {
      for (let c = col; c < col + spec.w; c++) {
        if (!this.isInside(c, r)) return `object ${type} at (${col}, ${row}) lies outside the map`;
        if (this.owner[r][c] !== structure) return `object ${type} at (${col}, ${row}) overlaps a structure`;
        if (this.reserved[r][c]) return `object ${type} at (${col}, ${row}) overlaps another object`;
      }
    }
    return null;
  }

  /**
   * What a placement would become, without placing it (the editor's live preview): the instance with its footprint,
   * collision, depth box and ground point, plus why it cannot stand there (`problem`, null = it can). `error`: the
   * placement itself is meaningless (unknown type or variant, not mirrorable).
   */
  previewObject(p: MapObjectPlacement): { instance: ObjectInstance; problem: string | null } | { error: string } {
    const resolved = resolveObject(p);
    if ('error' in resolved) return { error: resolved.error };
    return { instance: this.describe(p, resolved, -1), problem: this.footprintProblem(p, resolved.spec, -1) };
  }

  private placeObject(p: MapObjectPlacement, structure: StructureIndex): ObjectInstance {
    const fail = (reason: string): never => {
      throw new Error(`Map "${this.definition.id}": ${reason}.`);
    };
    // type + variant + mirror -> this instance's own gameplay data, already oriented (a mirror transposes everything)
    const resolved = resolveObject(p);
    if ('error' in resolved) return fail(resolved.error);
    const problem = this.footprintProblem(p, resolved.spec, structure);
    if (problem) fail(problem);

    const instance = this.describe(p, resolved, structure);
    const { col, row, spec } = instance;
    if (spec.category === 'blocking') {
      for (let r = row; r < row + spec.h; r++) {
        for (let c = col; c < col + spec.w; c++) {
          this.reserved[r][c] = true;
          if (isSolidTile(spec, c - col, r - row)) {
            this.blocked[r][c] = true;
          } else if (!instance.solids.some(({ box: b }) => c + 0.5 > b.minX && c + 0.5 < b.maxX && r + 0.5 > b.minY && r + 0.5 < b.maxY)) {
            // the plot's tiles whose centre no wall or boulder covers stay open ground
            this.openLot[r][c] = true;
          }
        }
      }
      for (const solid of instance.solids) this.addSolid(solid);
    }
    this.objects.push(instance);
    return instance;
  }

  /** The instance of a resolved placement: pure geometry, nothing on the map changes. */
  private describe(p: MapObjectPlacement, resolved: ResolvedObject, structure: StructureIndex): ObjectInstance {
    const { type, col, row } = p;
    const spec = resolved.spec;
    const local = (b: { x: number; y: number; w: number; h: number }): TileBox => ({ minX: col + b.x, minY: row + b.y, maxX: col + b.x + b.w, maxY: row + b.y + b.h });
    const anchor = anchorOf(spec);
    return {
      type,
      col,
      row,
      placement: p,
      spec,
      resolved,
      box: { minX: col, minY: row, maxX: col + spec.w, maxY: row + spec.h },
      depthBox: local(depthBoxOf(spec)),
      centre: { x: col + anchor.x, y: row + anchor.y },
      structure,
      // whole tiles it blocks, and fractional collision (a building on a walkable lot: only its walls' base and the
      // solid extras collide)
      blockedTiles: solidTiles(spec).map((t) => (row + t.y) * this.cols + col + t.x),
      solids: solidBoxes(spec).map((b) => ({ box: local(b) })),
    };
  }

  private addSolid(solid: { box: TileBox }): void {
    for (const key of this.cellsOf(solid.box)) {
      const list = this.pieceGrid.get(key);
      if (list) list.push(solid);
      else this.pieceGrid.set(key, [solid]);
    }
  }

  private scatterDecor(): void {
    const taken = new Set(this.decor.map((p) => p.row * this.cols + p.col));
    (this.definition.scatter ?? []).forEach((s, si) => {
      const a = s.area;
      for (let row = a.row; row < a.row + a.h; row++) {
        for (let col = a.col; col < a.col + a.w; col++) {
          if (!this.isInside(col, row) || this.blocked[row][col] || (this.reserved[row][col] && !this.openLot[row][col]) || this.owner[row][col] !== -1) continue;
          if (taken.has(row * this.cols + col)) continue;
          if (this.tileNoise(col, row, 11 + si) >= s.density) continue;
          const pick = s.types[Math.floor(this.tileNoise(col, row, 23 + si) * s.types.length)];
          // Keep roads readable: only small, flat details on paved tiles.
          const paved = this.ground[row][col] !== 'ground';
          if (paved && pick !== 'moss' && pick !== 'tile_shards') continue;
          taken.add(row * this.cols + col);
          this.decor.push({
            type: pick,
            col,
            row,
            dx: (this.tileNoise(col, row, 31) - 0.5) * 0.5,
            dy: (this.tileNoise(col, row, 37) - 0.5) * 0.5,
          });
        }
      }
    });
  }

  private *cellsOf(box: TileBox): Generator<number> {
    const c0 = Math.floor(box.minX / 4);
    const c1 = Math.floor(box.maxX / 4);
    const r0 = Math.floor(box.minY / 4);
    const r1 = Math.floor(box.maxY / 4);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) yield (r + 8) * 4096 + (c + 8);
  }
}
