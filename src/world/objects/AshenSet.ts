import type { MapObjectPlacement } from '../MapData';

/**
 * The Ashen environment set: the reusable object library of every map in the Ashen category (ruined, burnt, abandoned
 * medieval outskirts - Ashen Crossroads is the first). The art and the definitions (footprint, anchor, collision,
 * depth, layers) are data: `environmentAssets.json`, ids `ashen_*`, files under `assets/environment/ashen/`, built by
 * `art-source/environment/ashen/build.mjs`. This module is the catalogue a map author works from: the families, the
 * walk-in houses, and small helpers that place a member of a family.
 *
 * A helper picks the variant (and, for symmetric props, whether it is mirrored) from the tile itself, so a map reads
 * `ashen.tree(3, 93)` and still shows variety - and always shows the same thing in the same place.
 */

const letters = (base: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${base}_${'abcdefghijkl'[i]}`);

/** Every family of the set: asset ids. */
export const ASHEN_FAMILIES = {
  /** Walk-in ruins: a floor a character can stand on, a doorway (a breach in a front wall), walls that sort in front and behind. */
  houses: ['ashen_house_stone', 'ashen_house_timber', 'ashen_house_hall', 'ashen_house_small', 'ashen_chapel'],
  /** Sealed ruins: caved in, nothing walkable. */
  ruins: ['ashen_ruin_collapsed', 'ashen_ruin_hall'],
  landmarks: ['ashen_monument', 'ashen_bell_tower', ...letters('ashen_shrine', 4)],
  wallsLow: ['ashen_wall_low_a', 'ashen_wall_low_b', 'ashen_wall_low_c', 'ashen_wall_low_d'],
  wallsMid: ['ashen_wall_mid_a', 'ashen_wall_mid_b', 'ashen_wall_mid_c', 'ashen_wall_stub'],
  wallsTall: letters('ashen_wall_tall', 4),
  arches: letters('ashen_arch', 3),
  gatePiers: [...letters('ashen_gate_pier', 4), ...letters('ashen_tower_stump', 2)],
  deadTrees: letters('ashen_dead_tree', 4),
  burntTrees: letters('ashen_burnt_tree', 4),
  rocks: letters('ashen_rock', 6),
  rubble: letters('ashen_rubble', 5),
  beams: letters('ashen_beams', 4),
  rubbleMounds: letters('ashen_rubble_mound', 4),
  supplies: letters('ashen_supplies', 8),
  furniture: letters('ashen_furniture', 8),
  carts: letters('ashen_cart', 4),
  fences: letters('ashen_fence', 6),
  signs: letters('ashen_sign', 6),
  graves: letters('ashen_grave', 8),
  braziers: letters('ashen_brazier', 4),
  pillars: letters('ashen_pillar', 4),
  statues: letters('ashen_statue', 4),
  fallenColumns: letters('ashen_fallen_column', 4),
  wells: letters('ashen_well', 4),
  /** Ashland decor: flat ground clutter (bones, pottery, ash, dry weeds, roof tiles) - never blocks. */
  decor: letters('ashen_decor', 12),
} as const;

export type AshenHouse = 'stone' | 'timber' | 'hall' | 'small' | 'chapel';

/**
 * The walk-in houses: lot size and the tiles (lot offsets) just OUTSIDE each doorway, as placed unmirrored. A mirrored
 * house is transposed: a lot of h x w, a door at (y, x).
 */
export const ASHEN_HOUSES: Readonly<Record<AshenHouse, { id: string; w: number; h: number; doors: readonly { x: number; y: number }[] }>> = {
  // one breach in the front-right wall
  stone: { id: 'ashen_house_stone', w: 4, h: 4, doors: [{ x: 4, y: 2 }] },
  // a breach in each front wall
  timber: { id: 'ashen_house_timber', w: 4, h: 4, doors: [{ x: 2, y: 4 }, { x: 4, y: 2 }] },
  hall: { id: 'ashen_house_hall', w: 4, h: 4, doors: [{ x: 2, y: 4 }, { x: 4, y: 2 }] },
  // one wide breach in the front-left wall
  small: { id: 'ashen_house_small', w: 3, h: 3, doors: [{ x: 1, y: 3 }] },
  // the ruined chapel (a landmark): its collapsed portal in the short front wall, and a breach in the long front-right wall
  chapel: { id: 'ashen_chapel', w: 5, h: 9, doors: [{ x: 2, y: 9 }, { x: 5, y: 4 }] },
};

const ENTERABLE = new Set<string>(ASHEN_FAMILIES.houses);
const BUILDINGS = new Set<string>([...ASHEN_FAMILIES.houses, ...ASHEN_FAMILIES.ruins]);

/** Is this asset a house a character can walk into? */
export const isAshenEnterable = (type: string): boolean => ENTERABLE.has(type);
/** Is this asset a house of the set, enterable or sealed? */
export const isAshenBuilding = (type: string): boolean => BUILDINGS.has(type);

/** A stable pseudo-random number from a tile (the same tile always gives the same pick). */
function hash(col: number, row: number, salt = 0): number {
  let h = (Math.imul(col + 1, 73856093) ^ Math.imul(row + 1, 19349663) ^ Math.imul(salt + 1, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}

const pick = (ids: readonly string[], col: number, row: number): string => ids[hash(col, row) % ids.length];
/** A member of a family on a tile; symmetric props are mirrored on about half the tiles. */
function scatter(ids: readonly string[], col: number, row: number): MapObjectPlacement {
  return hash(col, row, 7) % 2 ? { type: pick(ids, col, row), col, row, mirror: true } : { type: pick(ids, col, row), col, row };
}
/** A member of a family whose art runs along +y: `y` as drawn, `x` mirrored. */
function along(ids: readonly string[], col: number, row: number, axis: 'x' | 'y'): MapObjectPlacement {
  return axis === 'x' ? { type: pick(ids, col, row), col, row, mirror: true } : { type: pick(ids, col, row), col, row };
}

/** Height of one tile of a ruined wall line (null = a gap to walk through). */
export type AshenWallHeight = 'low' | 'mid' | 'tall' | null;

interface WallPiece {
  ids: readonly string[];
  length: number;
  height: Exclude<AshenWallHeight, null>;
}
/** The wall pieces by lot length. */
const WALL_PIECES: readonly WallPiece[] = [
  { ids: ['ashen_wall_low_a', 'ashen_wall_low_b', 'ashen_wall_low_c'], length: 4, height: 'low' },
  { ids: ['ashen_wall_low_d'], length: 3, height: 'low' },
  { ids: ASHEN_FAMILIES.wallsTall, length: 3, height: 'tall' },
  { ids: ['ashen_wall_mid_a', 'ashen_wall_mid_b', 'ashen_wall_mid_c'], length: 2, height: 'mid' },
  { ids: ['ashen_wall_stub'], length: 1, height: 'mid' },
];

/**
 * A ruined wall line on a tile edge, built from the set's wall pieces: `y` runs along +y on the edge x = col (its lots
 * are the tiles of column `col`), `x` along +x on the edge y = row. `heights` gives one entry per tile; every stretch
 * between gaps is covered exactly, with the pieces whose height matches best and as few pieces as possible.
 */
export function ashenWallRun(axis: 'x' | 'y', col: number, row: number, heights: readonly AshenWallHeight[]): MapObjectPlacement[] {
  const out: MapObjectPlacement[] = [];
  let i = 0;
  while (i < heights.length) {
    if (heights[i] === null) {
      i++;
      continue;
    }
    let end = i;
    while (end < heights.length && heights[end] !== null) end++;
    // best cover of tiles i .. end - 1: most matching tiles, then fewest pieces
    const n = end - i;
    const best: ({ score: number; piece: WallPiece } | null)[] = new Array(n + 1).fill(null);
    const total: number[] = new Array(n + 1).fill(0);
    for (let at = n - 1; at >= 0; at--) {
      for (const piece of WALL_PIECES) {
        if (at + piece.length > n) continue;
        let score = total[at + piece.length] - 0.4;
        for (let k = 0; k < piece.length; k++) if (heights[i + at + k] === piece.height) score += 1;
        if (!best[at] || score > best[at]!.score) best[at] = { score, piece };
      }
      total[at] = best[at]!.score;
    }
    for (let at = 0; at < n; ) {
      const piece = best[at]!.piece;
      const c = axis === 'x' ? col + i + at : col;
      const r = axis === 'x' ? row : row + i + at;
      out.push(along(piece.ids, c, r, axis));
      at += piece.length;
    }
    i = end;
  }
  return out;
}

/** Placement helpers: one member of a family on a tile (the minimum corner of its lot). */
export const ashen = {
  /** A walk-in house. Mirrored: transposed (its front-right breach becomes a front-left one and the other way round). */
  house: (kind: AshenHouse, col: number, row: number, mirror = false): MapObjectPlacement => (mirror ? { type: ASHEN_HOUSES[kind].id, col, row, mirror: true } : { type: ASHEN_HOUSES[kind].id, col, row }),
  /** A sealed ruin on a 4 x 4 lot. */
  ruin: (kind: 'collapsed' | 'hall', col: number, row: number, mirror = false): MapObjectPlacement => {
    const type = kind === 'hall' ? 'ashen_ruin_hall' : 'ashen_ruin_collapsed';
    return mirror ? { type, col, row, mirror: true } : { type, col, row };
  },
  /** A dead tree - on about one tile in three a burnt one. */
  tree: (col: number, row: number): MapObjectPlacement => scatter(hash(col, row, 3) % 3 === 0 ? ASHEN_FAMILIES.burntTrees : ASHEN_FAMILIES.deadTrees, col, row),
  burntTree: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.burntTrees, col, row),
  rock: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.rocks, col, row),
  rubble: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.rubble, col, row),
  beams: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.beams, col, row),
  /** A 2 x 2 heap. */
  mound: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.rubbleMounds, col, row),
  supplies: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.supplies, col, row),
  furniture: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.furniture, col, row),
  /** A broken cart, two tiles long along `axis`. */
  cart: (col: number, row: number, axis: 'x' | 'y' = 'x'): MapObjectPlacement => along(ASHEN_FAMILIES.carts, col, row, axis),
  /** One tile of broken fence running along `axis`. */
  fence: (col: number, row: number, axis: 'x' | 'y'): MapObjectPlacement => along(ASHEN_FAMILIES.fences, col, row, axis),
  sign: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.signs, col, row),
  grave: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.graves, col, row),
  brazier: (col: number, row: number): MapObjectPlacement => ({ type: pick(ASHEN_FAMILIES.braziers, col, row), col, row }),
  pillar: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.pillars, col, row),
  statue: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.statues, col, row),
  /** A toppled column, two tiles long along `axis`. */
  column: (col: number, row: number, axis: 'x' | 'y' = 'x'): MapObjectPlacement => along(ASHEN_FAMILIES.fallenColumns, col, row, axis),
  shrine: (col: number, row: number): MapObjectPlacement => ({ type: pick(letters('ashen_shrine', 4), col, row), col, row }),
  well: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.wells, col, row),
  /** A square gate pier / tower stump (one solid tile, tall). */
  pier: (col: number, row: number): MapObjectPlacement => scatter(letters('ashen_gate_pier', 4), col, row),
  /** A walk-through arch across three tiles along `axis`: the piers stand on the outer two, the middle one is the way through. */
  arch: (col: number, row: number, axis: 'x' | 'y'): MapObjectPlacement => along(ASHEN_FAMILIES.arches, col, row, axis),
  monument: (col: number, row: number): MapObjectPlacement => ({ type: 'ashen_monument', col, row }),
  bellTower: (col: number, row: number): MapObjectPlacement => ({ type: 'ashen_bell_tower', col, row }),
  /** Flat ground clutter: never blocks. */
  decor: (col: number, row: number): MapObjectPlacement => scatter(ASHEN_FAMILIES.decor, col, row),
  wall: ashenWallRun,
} as const;
