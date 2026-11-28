import type { Point } from '../../core/types';
import type { LocalBox, MapObjectSpec } from './MapObjectCatalog';

/**
 * Orientation maths for map objects (pure - shared by collision, depth sorting, rendering, the editor and the tests).
 *
 * WHY A MIRROR IS A TRANSPOSE: the projection is worldX = (x - y) * 32, worldY = (x + y) * 16 (IsoProjection). Flipping
 * a sprite horizontally negates worldX and keeps worldY, which in tile space is exactly swapping the two axes:
 * (x, y) -> (y, x). So a mirrored object is drawn with Flip X AND has its footprint, collision mask, solid boxes,
 * ground anchor and depth box transposed - a 3 x 2 wall along +x becomes a 2 x 3 wall along +y. Everything below is that
 * one rule applied to each piece of an object's gameplay data.
 */

/** Marks a solid tile in a collision mask row; anything else is open ground on the object's lot. */
export const MASK_SOLID = '#';
export const MASK_OPEN = '.';

/** A box in tile offsets, mirrored (transposed). */
export const mirrorBox = (b: LocalBox): LocalBox => ({ x: b.y, y: b.x, w: b.h, h: b.w });

/** A point in tile offsets, mirrored (transposed). */
export const mirrorPoint = (p: Point): Point => ({ x: p.y, y: p.x });

/**
 * A collision mask mirrored: `mask` is h rows (index = row offset) of w characters (index = col offset); the result is
 * w rows of h characters with out[x][y] = mask[y][x].
 */
export function mirrorMask(mask: readonly string[], w: number, h: number): string[] {
  const out: string[] = [];
  for (let x = 0; x < w; x++) {
    let row = '';
    for (let y = 0; y < h; y++) row += mask[y]?.[x] === MASK_SOLID ? MASK_SOLID : MASK_OPEN;
    out.push(row);
  }
  return out;
}

/** The same object placed mirrored: every part of its gameplay data transposed. Mirroring twice gives the original. */
export function mirrorSpec(spec: MapObjectSpec): MapObjectSpec {
  const out: MapObjectSpec = { ...spec, w: spec.h, h: spec.w };
  if (spec.ground) out.ground = { walls: mirrorBox(spec.ground.walls), ...(spec.ground.extra ? { extra: spec.ground.extra.map(mirrorBox) } : {}) };
  if (spec.boxes) out.boxes = spec.boxes.map(mirrorBox);
  if (spec.mask) out.mask = mirrorMask(spec.mask, spec.w, spec.h);
  if (spec.anchor) out.anchor = mirrorPoint(spec.anchor);
  if (spec.depth) out.depth = { ...spec.depth, ...(spec.depth.box ? { box: mirrorBox(spec.depth.box) } : {}) };
  return out;
}

export const orientSpec = (spec: MapObjectSpec, mirrored: boolean): MapObjectSpec => (mirrored ? mirrorSpec(spec) : spec);

/** Is the tile at offset (x, y) of the footprint blocked as a whole tile? */
export function isSolidTile(spec: MapObjectSpec, x: number, y: number): boolean {
  if (spec.category !== 'blocking') return false;
  if (spec.mask) return spec.mask[y]?.[x] === MASK_SOLID;
  // fractional collision only (a building on a walkable lot): no whole tile is blocked
  return !spec.ground && !spec.boxes;
}

/** Whole tiles the object blocks, as offsets from its footprint's minimum corner. */
export function solidTiles(spec: MapObjectSpec): Point[] {
  const out: Point[] = [];
  for (let y = 0; y < spec.h; y++) for (let x = 0; x < spec.w; x++) if (isSolidTile(spec, x, y)) out.push({ x, y });
  return out;
}

/** Fractional solid boxes (tile offsets): the walls' base, boulders, anything smaller than or off the tile grid. */
export function solidBoxes(spec: MapObjectSpec): LocalBox[] {
  if (spec.category !== 'blocking') return [];
  return [...(spec.ground ? [spec.ground.walls, ...(spec.ground.extra ?? [])] : []), ...(spec.boxes ?? [])];
}

/** Where the sprite stands on the ground, in tile offsets (default: the footprint's centre). */
export const anchorOf = (spec: MapObjectSpec): Point => spec.anchor ?? { x: spec.w / 2, y: spec.h / 2 };

/**
 * The box an object depth-sorts (and fades) by: its own `depth.box`, else its walls' base, else the bounds of its
 * solid tiles (a mask), else the whole footprint.
 */
export function depthBoxOf(spec: MapObjectSpec): LocalBox {
  if (spec.depth?.box) return spec.depth.box;
  if (spec.ground) return spec.ground.walls;
  if (spec.mask) {
    const tiles = solidTiles(spec);
    if (tiles.length) {
      const minX = Math.min(...tiles.map((t) => t.x));
      const minY = Math.min(...tiles.map((t) => t.y));
      return { x: minX, y: minY, w: Math.max(...tiles.map((t) => t.x)) + 1 - minX, h: Math.max(...tiles.map((t) => t.y)) + 1 - minY };
    }
  }
  return { x: 0, y: 0, w: spec.w, h: spec.h };
}

/** Problems of a spec's own data (empty = valid). Checked for every data-driven asset before it is registered. */
export function specProblems(spec: MapObjectSpec): string[] {
  const out: string[] = [];
  const whole = (n: number): boolean => Number.isInteger(n) && n >= 1;
  if (!whole(spec.w) || !whole(spec.h)) out.push(`footprint must be whole tiles >= 1 (got ${spec.w} x ${spec.h})`);
  if (spec.mask) {
    if (spec.mask.length !== spec.h) out.push(`collision mask needs ${spec.h} rows (got ${spec.mask.length})`);
    spec.mask.forEach((row, y) => {
      if (row.length !== spec.w) out.push(`collision mask row ${y} needs ${spec.w} characters (got ${row.length})`);
      if (/[^#.]/.test(row)) out.push(`collision mask row ${y} may only hold '#' (solid) and '.' (open)`);
    });
  }
  const finite = (b: LocalBox): boolean => [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 0 && b.h > 0;
  for (const b of [...(spec.boxes ?? []), ...(spec.ground ? [spec.ground.walls, ...(spec.ground.extra ?? [])] : [])]) {
    if (!finite(b)) out.push('collision boxes need finite numbers and a positive size');
  }
  if (spec.depth?.box && !finite(spec.depth.box)) out.push('depth box needs finite numbers and a positive size');
  if (spec.anchor && !(Number.isFinite(spec.anchor.x) && Number.isFinite(spec.anchor.y))) out.push('ground anchor needs finite numbers');
  return out;
}
