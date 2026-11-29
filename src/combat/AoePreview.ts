import type { ActionDirection } from '../core/Direction';
import type { Point } from '../core/types';
import type { SkillArea, SkillShape } from '../skills/VanguardSkillData';
import { frontBand, leapTo, squareAround, tileAt, tileCentre, tileKey, type LeapResult } from './SkillFootprint';

/**
 * The tiles a skill affects, and how its targeting preview is drawn (pure, unit-tested).
 *
 * ONE calculation - skillFootprintTiles - gives the tiles of a cast. The aiming preview shows them, the cast flashes
 * them during its wind-up, and the hit on the impact frame damages exactly the monsters standing on them
 * (CombatSystem keeps the tiles of the swing it started). The VFX is scaled from the same SkillArea. Nothing else
 * computes an area.
 *
 *   single  no tiles (one monster: nothing to preview)
 *   front   `across` wide, `deep` deep, starting on the tile in front of the caster's tile, along its facing
 *   leap    `across` x `across` centred on the landing tile
 *   around  `across` x `across` centred on the caster's tile
 */
export function skillFootprintTiles(shape: SkillShape, area: SkillArea, at: { caster: Point; facing: ActionDirection; landing?: Point | null }): Point[] {
  if (shape === 'single') return [];
  const casterTile = tileAt(at.caster);
  if (shape === 'front') return frontBand(casterTile, at.facing, area.across, area.deep);
  if (shape === 'leap') return squareAround(at.landing ? tileAt(at.landing) : casterTile, area.across);
  return squareAround(casterTile, area.across);
}

/**
 * The preview's look. Affected tiles: a very faint red block per tile with a thin red edge - the ground stays
 * readable underneath, nothing glows. The cast range is a different thing and looks different: a thin pale outline,
 * never filled. A destination that cannot be cast on shows its tiles in a dim neutral grey.
 */
export const AOE_PREVIEW = {
  /** Affected tiles. */
  fillColor: 0xc8322e,
  fillAlpha: 0.12,
  edgeColor: 0xd9483f,
  edgeAlpha: 0.42,
  edgeWidth: 1,
  /** A destination that cannot be cast on (out of range, blocked, over the cancel area). */
  invalidColor: 0x8d8d96,
  invalidFillAlpha: 0.07,
  invalidEdgeAlpha: 0.3,
  /** The maximum cast range (never filled). */
  rangeColor: 0xd8d2bc,
  rangeAlpha: 0.34,
  rangeWidth: 1,
  rangeSegments: 48,
  /** The wind-up flash stays this long after the impact frame, fading out. */
  flashFadeMs: 140,
} as const;

/** An edge between two tile corners (tile space). */
export interface TileEdge {
  a: Point;
  b: Point;
}

/**
 * Every tile edge of a footprint once (a shared edge between two tiles is listed once, so no line is drawn twice and
 * none looks heavier than another).
 */
export function footprintEdges(tiles: readonly Point[]): TileEdge[] {
  const seen = new Set<string>();
  const edges: TileEdge[] = [];
  const add = (ax: number, ay: number, bx: number, by: number): void => {
    const key = `${ax},${ay}>${bx},${by}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ a: { x: ax, y: ay }, b: { x: bx, y: by } });
  };
  const done = new Set<string>();
  for (const t of tiles) {
    if (done.has(tileKey(t))) continue;
    done.add(tileKey(t));
    add(t.x, t.y, t.x + 1, t.y); // the edge towards -row
    add(t.x, t.y + 1, t.x + 1, t.y + 1); // towards +row
    add(t.x, t.y, t.x, t.y + 1); // towards -col
    add(t.x + 1, t.y, t.x + 1, t.y + 1); // towards +col
  }
  return edges;
}

/** The cast range around `centre` as a closed outline in tile space (a circle there, an ellipse on screen). */
export function rangeOutline(centre: Point, range: number, segments: number = AOE_PREVIEW.rangeSegments): Point[] {
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    return { x: centre.x + Math.cos(a) * range, y: centre.y + Math.sin(a) * range };
  });
}

export interface GroundAim {
  /** The destination tile (col, row). */
  tile: Point;
  /** Can the skill be cast there now? */
  leap: LeapResult;
  valid: boolean;
}

/**
 * A ground-targeted skill aimed at a tile: valid when the leap there is allowed (inside the cast range, a free
 * straight way, a free landing) - the very check the cast itself makes.
 */
export function aimGround(me: Point, tile: Point, range: number, isFree: (p: Point) => boolean): GroundAim {
  const t = { x: Math.floor(tile.x), y: Math.floor(tile.y) };
  const leap = leapTo(me, t, range, isFree);
  return { tile: t, leap, valid: leap.ok };
}

/**
 * Mobile drag aiming: the finger's offset from where the hold began, as a share of the drag radius (screen space,
 * |offset| 1 = the full radius), becomes a destination tile - the full radius reaches the edge of the cast range, in
 * the screen direction of the drag. The tile is always one whose centre is inside the range (the furthest one on that
 * line), so dragging to the limit still aims at a castable tile.
 */
export function dragAimTile(me: Point, drag: Point, range: number): Point {
  const length = Math.hypot(drag.x, drag.y);
  if (length === 0 || range <= 0) return tileAt(me);
  // screen direction -> ground direction (isometric: screen x = (tx - ty) * 32, y = (tx + ty) * 16)
  const gx = drag.x / 64 + drag.y / 32;
  const gy = drag.y / 32 - drag.x / 64;
  const g = Math.hypot(gx, gy);
  const reach = Math.min(1, length) * range;
  for (let d = reach; d > 0; d -= 0.05) {
    const tile = tileAt({ x: me.x + (gx / g) * d, y: me.y + (gy / g) * d });
    const c = tileCentre(tile);
    if (Math.hypot(c.x - me.x, c.y - me.y) <= range + 1e-9) return tile;
  }
  return tileAt(me);
}

/** A drag shorter than this share of the radius is a tap (no destination was chosen by hand). */
export const DRAG_AIM_DEADZONE = 0.18;

export function isDragAim(drag: Point): boolean {
  return Math.hypot(drag.x, drag.y) > DRAG_AIM_DEADZONE;
}

/** How visible the wind-up flash is: full until the impact frame, then fading out over flashFadeMs. */
export function flashAlpha(elapsedMs: number, holdMs: number, fadeMs: number = AOE_PREVIEW.flashFadeMs): number {
  if (elapsedMs <= holdMs) return 1;
  if (fadeMs <= 0) return 0;
  return Math.max(0, 1 - (elapsedMs - holdMs) / fadeMs);
}
