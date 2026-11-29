import type { ActionDirection } from '../core/Direction';
import type { Point } from '../core/types';

/**
 * Where an area skill lands, in TILES (pure, unit-tested). The damage area, the VFX size and the leap all come from
 * here, so they can never drift apart.
 *
 * The four combat facings are the four tile axes of the isometric map (the same mapping the action art uses):
 *   SE = +col, SW = +row, NE = -row, NW = -col.
 *
 *   frontBand     `across` tiles wide (centred on the caster's line), `deep` tiles deep, starting on the tile in front
 *   squareAround  `size` x `size` tiles centred on a tile (the caster's, or a leap's landing tile)
 * A monster is hit when the tile it stands on is in the footprint.
 */
export const FACING_STEP: Readonly<Record<ActionDirection, Point>> = {
  SE: { x: 1, y: 0 },
  SW: { x: 0, y: 1 },
  NE: { x: 0, y: -1 },
  NW: { x: -1, y: 0 },
};

/** The tile (col, row) a tile-space point lies on. */
export function tileAt(p: Point): Point {
  return { x: Math.floor(p.x), y: Math.floor(p.y) };
}

export const tileKey = (t: Point): string => `${t.x},${t.y}`;

/** The centre of a tile in continuous tile space. */
export function tileCentre(t: Point): Point {
  return { x: t.x + 0.5, y: t.y + 0.5 };
}

/** A band in front of `caster` (a tile): rows 1..deep along the facing, `across` tiles wide. */
export function frontBand(caster: Point, facing: ActionDirection, across: number, deep: number): Point[] {
  const f = FACING_STEP[facing];
  const side = { x: -f.y, y: f.x }; // the tile axis across the facing
  const half = Math.floor(across / 2);
  const tiles: Point[] = [];
  for (let d = 1; d <= deep; d++) {
    for (let a = -half; a <= half; a++) tiles.push({ x: caster.x + f.x * d + side.x * a, y: caster.y + f.y * d + side.y * a });
  }
  return tiles;
}

/** `size` x `size` tiles centred on `centre` (size odd: 3, 5). */
export function squareAround(centre: Point, size: number): Point[] {
  const half = Math.floor(size / 2);
  const tiles: Point[] = [];
  for (let dy = -half; dy <= half; dy++) for (let dx = -half; dx <= half; dx++) tiles.push({ x: centre.x + dx, y: centre.y + dy });
  return tiles;
}

/** Is a tile-space position on one of the footprint's tiles? */
export function inFootprint(tiles: readonly Point[], position: Point): boolean {
  const t = tileAt(position);
  return tiles.some((f) => f.x === t.x && f.y === t.y);
}

/** Those of `targets` standing in the footprint. */
export function targetsIn<T extends { position: Point }>(tiles: readonly Point[], targets: readonly T[]): T[] {
  const keys = new Set(tiles.map(tileKey));
  return targets.filter((m) => keys.has(tileKey(tileAt(m.position))));
}

/**
 * The same areas in continuous tile space, measured from where the caster really stands (the effect is drawn on the
 * caster's feet, not on a tile corner):
 *   front band  from the caster up to 0.5 + `deep` tiles along the facing, `across` tiles wide around its line
 *   square      `size` x `size` tiles centred on a point (the caster, or the centre of a leap's landing tile)
 */
export function inFrontBand(caster: Point, facing: ActionDirection, across: number, deep: number, p: Point): boolean {
  const f = FACING_STEP[facing];
  const dx = p.x - caster.x;
  const dy = p.y - caster.y;
  const along = dx * f.x + dy * f.y;
  const side = Math.abs(-dx * f.y + dy * f.x);
  return along > 1e-9 && along <= deep + 0.5 + 1e-9 && side <= across / 2 + 1e-9;
}

export function inSquare(centre: Point, size: number, p: Point): boolean {
  return Math.abs(p.x - centre.x) <= size / 2 + 1e-9 && Math.abs(p.y - centre.y) <= size / 2 + 1e-9;
}

export type LeapResult = { ok: true; landing: Point; tile: Point } | { ok: false; problem: 'outOfRange' | 'blocked' };

/**
 * A leap from `from` (tile space) onto `tile`: allowed when the tile's centre is within `range` tiles and the straight
 * way there is free for the caster all along (`isFree`: can the caster stand at this point) - so it never crosses a
 * wall, a building or any other collision, and never lands inside one. Refused otherwise (nothing may be paid).
 */
export function leapTo(from: Point, tile: Point, range: number, isFree: (p: Point) => boolean, step = 0.2): LeapResult {
  const landing = tileCentre(tile);
  const dx = landing.x - from.x;
  const dy = landing.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (!(distance <= range + 1e-9)) return { ok: false, problem: 'outOfRange' };
  if (!isFree(landing)) return { ok: false, problem: 'blocked' };
  const steps = Math.max(1, Math.ceil(distance / step));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!isFree({ x: from.x + dx * t, y: from.y + dy * t })) return { ok: false, problem: 'blocked' };
  }
  return { ok: true, landing, tile: { x: tile.x, y: tile.y } };
}

/**
 * How much larger an effect must be drawn for an enlarged footprint (3 tiles -> 5 tiles = x 5/3), per axis. The
 * character and its weapon are never scaled - only the separate VFX layer.
 */
export function footprintScale(base: { across: number; deep: number }, now: { across: number; deep: number }): { across: number; deep: number } {
  return { across: base.across > 0 ? now.across / base.across : 1, deep: base.deep > 0 ? now.deep / base.deep : 1 };
}
