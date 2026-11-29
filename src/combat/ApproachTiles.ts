import type { Point, TileCoord } from '../core/types';

/**
 * Where to stand to hit a monster - pure, unit-tested. The player can neither stand on a monster's tile nor walk
 * through it (world/navigation/Occupancy), so a melee approach goes for a free tile whose centre is inside the real
 * attack reach of the monster, not for the monster itself.
 */

/** Kept inside the reach when choosing a tile: the monster may shift a little while the player walks up. */
export const APPROACH_MARGIN = 0.15;

const centre = (t: TileCoord): Point => ({ x: t.col + 0.5, y: t.row + 0.5 });
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** A tile's centre is close enough to hit the target from it. */
export function tileInReach(tile: TileCoord, target: Point, reach: number): boolean {
  return dist(centre(tile), target) <= reach - APPROACH_MARGIN;
}

/**
 * The free tiles (canStand) from which the target is in reach, nearest to the player first (then nearest to the
 * target). The target's own tile is never one of them.
 */
export function approachTiles(me: Point, target: Point, reach: number, canStand: (col: number, row: number) => boolean): TileCoord[] {
  const tc = Math.floor(target.x);
  const tr = Math.floor(target.y);
  const r = Math.ceil(reach) + 1;
  const out: TileCoord[] = [];
  for (let row = tr - r; row <= tr + r; row++) {
    for (let col = tc - r; col <= tc + r; col++) {
      if (col === tc && row === tr) continue;
      const tile = { col, row };
      if (tileInReach(tile, target, reach) && canStand(col, row)) out.push(tile);
    }
  }
  return out.sort((a, b) => dist(centre(a), me) - dist(centre(b), me) || dist(centre(a), target) - dist(centre(b), target));
}

export { centre as tileCentre };
