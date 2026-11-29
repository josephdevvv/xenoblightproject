import type { TileCoord } from '../../core/types';
import type { DecorScatter, MapDefinition, MapObjectPlacement, MapRect } from '../MapData';
import { resolveObject } from '../objects/ObjectRegistry';

/**
 * Dawnkeep - the first fortress town (one of the six small cities; the Vanguard's town). 96 x 96 tiles.
 *
 * A dark fantasy fortified town after a disaster: inside its wall ring about two thirds of the houses still stand and
 * the rest are burned or caved in, round a citadel, a market plaza with a fountain and a gothic church.
 * Projection reminder (IsoProjection): +col runs down-right on screen, +row down-left, so tile (0, 0) is the top
 * corner, (95, 0) the right corner, (0, 95) the left corner and (95, 95) the bottom corner.
 *
 *   outer wall      a ring of curtain walls and towers on rows / cols 5-6 and 89-90 (a third of the pieces breached)
 *   main gate       the gatehouse on the lower-left wall (row 89-90), cols 44-50, its open arch over col 47; the warp
 *                   from Ashen lands just inside it (ARRIVAL) and the avenue runs straight up to the plaza
 *   castle zone     the top corner: an intact inner ring (cols / rows 10-32) round the keep, barracks, a forge and
 *                   stores; its gatehouse (rows 18-24) faces the plaza's north road
 *   plaza zone      the centre (cols 36-59, rows 37-59): a wide flagstone square, the fountain, market stalls
 *   church zone     the right corner: the church with its bell tower in a flagstone courtyard, a fenced graveyard
 *   residential     the west, south, east and north quarters: a grid of streets and town blocks (TOWN_BLOCKS)
 * Outside the gate a short apron holds the way back to Ashen (portal dawnkeep_exit).
 *
 * Every object is a generated environment asset (`dk2_*`, world/objects/environmentAssets.json; sources and the
 * generation log in art-source/environment/dawnkeep_v2). Orientation is per placement: a building facing the street
 * that runs along rows is placed as it is (door on its +x face), one facing a street that runs along cols is placed
 * `mirror: true` - which draws its dedicated other-direction art (door on its +y face, lit from the same side), not
 * a flip. Props and trees are plain mirrors.
 */
export const DAWNKEEP_SIZE = 96;
const N = DAWNKEEP_SIZE;

/** Where the warp from Ashen puts the player: just inside the main gate, looking up the avenue to the plaza. */
export const DAWNKEEP_ARRIVAL: TileCoord = { col: 47, row: 86 };
/** The main gate's lot (the gatehouse, cols 44-50) and the open passage under its arch (walkable). */
export const DAWNKEEP_GATEHOUSE = { col: 44, row: 89, w: 7, h: 2 } as const;
export const DAWNKEEP_GATE = { col: 47, row: 89, w: 1, h: 2 } as const;
/** The citadel's gatehouse (rows 18-24 of the inner wall) and its passage. */
export const DAWNKEEP_CASTLE_GATEHOUSE = { col: 31, row: 18, w: 2, h: 7 } as const;
export const DAWNKEEP_CASTLE_GATE = { col: 31, row: 21, w: 2, h: 1 } as const;
/** Right outside the gate: the portal back to Ashen (walkable) between two blocked tiles. */
export const DAWNKEEP_EXIT_PORTAL: TileCoord = { col: 47, row: 91 };
export const DAWNKEEP_EXIT_BLOCKED: readonly TileCoord[] = [
  { col: 46, row: 91 },
  { col: 48, row: 91 },
];

/**
 * The east gate (the wall's rows 65-71 at cols 89-90; its passage is row 68) and, right outside it, the portal to the
 * Ashen forest between two blocked tiles - the same rule as the main gate's portal. Where the warp back from the
 * forest puts the player: just inside the gate.
 */
export const DAWNKEEP_EAST_GATEHOUSE = { col: 89, row: 65, w: 2, h: 7 } as const;
export const DAWNKEEP_EAST_GATE = { col: 89, row: 68, w: 2, h: 1 } as const;
export const DAWNKEEP_EAST_PORTAL: TileCoord = { col: 91, row: 68 };
export const DAWNKEEP_EAST_BLOCKED: readonly TileCoord[] = [
  { col: 91, row: 67 },
  { col: 91, row: 69 },
];
export const DAWNKEEP_EAST_ARRIVAL: TileCoord = { col: 87, row: 68 };

const rect = (col: number, row: number, w: number, h: number, surface?: MapRect['surface']): MapRect => ({ col, row, w, h, surface });

// ---------------------------------------------------------------------------------------------
// Roads and paved areas (walkable; no prop is ever placed on them)
// ---------------------------------------------------------------------------------------------

const ROADS: MapRect[] = [
  // gate apron outside, the gate passage, the main avenue to the plaza
  rect(40, 91, 15, 5, 'cobble_broken'),
  rect(46, 89, 3, 2, 'path'),
  rect(46, 60, 3, 29, 'cobble_broken'),
  rect(46, 79, 3, 6, 'path'),
  // the plaza
  rect(36, 37, 24, 23, 'plaza'),
  // north road from the plaza to the castle gate (on to the north wall, a street of the north quarter)
  rect(46, 7, 3, 30, 'cobble_broken'),
  rect(33, 20, 13, 3, 'path'),
  rect(31, 20, 2, 3, 'path'),
  // the castle courtyard and its approach to the keep
  rect(12, 12, 19, 19, 'plaza'),
  rect(19, 20, 12, 3, 'path'),
  // the church: road from the plaza (on east as a street), up the street to the courtyard
  rect(60, 41, 29, 3, 'cobble_broken'),
  rect(64, 12, 13, 15, 'plaza'),
  // the town's street grid (see TOWN_BLOCKS): streets running along rows (buildings with +x doors face them) ...
  rect(19, 33, 2, 56, 'cobble_broken'),
  rect(33, 7, 3, 82, 'cobble_broken'),
  rect(60, 7, 2, 82, 'cobble_broken'),
  rect(74, 27, 2, 62, 'cobble_broken'),
  rect(87, 28, 2, 61, 'cobble_broken'),
  // ... and streets running along cols (buildings with +y doors face them)
  rect(7, 33, 29, 2, 'cobble_broken'),
  rect(49, 20, 13, 2, 'cobble_broken'),
  rect(60, 28, 29, 2, 'cobble_broken'),
  rect(33, 35, 29, 2, 'cobble_broken'),
  rect(7, 47, 29, 2, 'cobble_broken'),
  rect(7, 60, 82, 2, 'cobble_broken'),
  rect(7, 74, 82, 2, 'cobble_broken'),
  rect(7, 87, 29, 2, 'cobble_broken'),
  rect(60, 87, 29, 2, 'cobble_broken'),
];

// ---------------------------------------------------------------------------------------------
// Placement helpers
// ---------------------------------------------------------------------------------------------

const objects: MapObjectPlacement[] = [];
const occupied: boolean[][] = Array.from({ length: N }, () => Array<boolean>(N).fill(false));
const onRoad = (col: number, row: number): boolean => ROADS.some((r) => r.surface !== 'plaza' && col >= r.col && col < r.col + r.w && row >= r.row && row < r.row + r.h);

/** The lot of an object as placed (a mirrored 4 x 5 building covers 5 x 4 tiles). */
function lot(type: string, mirror = false): { w: number; h: number } {
  const resolved = resolveObject({ type, mirror });
  if ('error' in resolved) throw new Error(`Dawnkeep: ${resolved.error}`);
  return { w: resolved.spec.w, h: resolved.spec.h };
}

function isFree(col: number, row: number, w: number, h: number, roads: boolean): boolean {
  for (let r = row; r < row + h; r++) {
    for (let c = col; c < col + w; c++) {
      if (r < 0 || c < 0 || r >= N || c >= N || occupied[r][c] || (!roads && onRoad(c, r))) return false;
    }
  }
  return true;
}

function place(type: string, col: number, row: number, mirror: boolean): void {
  const { w, h } = lot(type, mirror);
  for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) occupied[r][c] = true;
  objects.push(mirror ? { type, col, row, mirror: true } : { type, col, row });
}

/** A planned structure (wall, gate, landmark): it must fit - a mistake in the plan fails loudly. Roads may run under a gate. */
function build(type: string, col: number, row: number, mirror = false): void {
  const { w, h } = lot(type, mirror);
  if (!isFree(col, row, w, h, true)) throw new Error(`Dawnkeep: ${type} does not fit at (${col}, ${row}).`);
  place(type, col, row, mirror);
}

/** A prop or house where its whole lot is free and off the roads (plazas / courtyards are fine); skipped otherwise. */
function prop(type: string, col: number, row: number, mirror = false): boolean {
  const { w, h } = lot(type, mirror);
  if (!isFree(col, row, w, h, false)) return false;
  place(type, col, row, mirror);
  return true;
}

/** Deterministic pick: the same map every time, without visible repetition. */
const hash = (a: number, b = 0, c = 0): number => {
  let h = (Math.imul(a + 11, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(c + 3, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};
const pick = <T>(list: readonly T[], a: number, b = 0, c = 0): T => list[hash(a, b, c) % list.length];
const variants = (id: string, count: number): string[] => Array.from({ length: count }, (_, i) => `${id}_${'abcdefgh'[i]}`);

const TREES = [...variants('dk2_dead_tree', 4), ...variants('dk2_oak', 4), ...variants('dk2_fir', 4)];
const DEAD_TREES = variants('dk2_dead_tree', 4);
const ROCKS = variants('dk2_rock', 6);
const CLUTTER = variants('dk2_clutter', 8);
const RUBBLE = variants('dk2_rubble', 4);
const CARTS = variants('dk2_cart', 4);
const FENCES = variants('dk2_fence', 4);
const GRAVES = variants('dk2_grave', 8);
const STALLS = variants('dk2_stall', 4);
const LANTERNS = variants('dk2_lantern', 3);
const STATUES = variants('dk2_statue', 3);
const BARRICADES = variants('dk2_barricade', 4);

// ---------------------------------------------------------------------------------------------
// Walls: the outer ring and the castle ring, fitted from wall pieces (3 long) and towers (2)
// ---------------------------------------------------------------------------------------------

/** Splits a wall line of `length` tiles into wall pieces (3) and towers (2), a tower about every 16 tiles. */
export function fitWallRun(length: number): ('wall' | 'tower')[] {
  if (length < 2 || length === 1) return [];
  let towers = Math.floor(length / 16);
  let rest = length - towers * 2;
  while (rest % 3 !== 0 && rest > 0) {
    towers++;
    rest -= 2;
  }
  const walls = rest / 3;
  const out: ('wall' | 'tower')[] = [];
  const every = walls / (towers + 1);
  let placedTowers = 0;
  for (let i = 0; i < walls; i++) {
    out.push('wall');
    if (placedTowers < towers && i + 1 >= Math.round(every * (placedTowers + 1))) {
      out.push('tower');
      placedTowers++;
    }
  }
  while (placedTowers++ < towers) out.push('tower');
  return out;
}

/**
 * A wall line from (col, row) along x (pieces 3 x 2) or along y (the same pieces mirrored: 2 x 3, drawn with their own
 * y-direction art). `broken`: every n-th wall piece is breached (0 = none).
 */
function wallLine(along: 'x' | 'y', col: number, row: number, length: number, kind: { tower: string; broken: number }): void {
  let c = col;
  let r = row;
  let n = 0;
  for (const piece of fitWallRun(length)) {
    if (piece === 'tower') {
      build(kind.tower, c, r);
      if (along === 'x') c += 2;
      else r += 2;
      continue;
    }
    n++;
    build(kind.broken > 0 && n % kind.broken === 0 ? 'dk2_wall_broken' : 'dk2_wall', c, r, along === 'y');
    if (along === 'x') c += 3;
    else r += 3;
  }
}

// outer ring: corner towers, four sides; the lower-left side has the main gatehouse
const OUTER = { tower: 'dk2_tower', broken: 3 };
for (const [c, r] of [
  [5, 5],
  [89, 5],
  [5, 89],
  [89, 89],
]) {
  build('dk2_tower', c, r);
}
wallLine('x', 7, 5, 82, OUTER); // upper-right side
wallLine('y', 5, 7, 82, OUTER); // upper-left side
wallLine('y', 89, 7, 82, OUTER); // lower-right side
wallLine('x', 7, 89, 37, OUTER); // lower-left side, west of the gate
build('dk2_gate', DAWNKEEP_GATEHOUSE.col, DAWNKEEP_GATEHOUSE.row);
wallLine('x', 51, 89, 38, OUTER); // lower-left side, east of the gate

// the castle ring: intact walls, roofed towers; its gatehouse (rows 18-24) on the side facing the plaza road
const CASTLE = { tower: 'dk2_castle_tower', broken: 0 };
for (const [c, r] of [
  [10, 10],
  [31, 10],
  [10, 31],
  [31, 31],
]) {
  build('dk2_castle_tower', c, r);
}
wallLine('x', 12, 10, 19, CASTLE);
wallLine('y', 10, 12, 19, CASTLE);
wallLine('x', 12, 31, 19, CASTLE);
wallLine('y', 31, 12, 6, CASTLE);
build('dk2_castle_gate', DAWNKEEP_CASTLE_GATEHOUSE.col, DAWNKEEP_CASTLE_GATEHOUSE.row);
wallLine('y', 31, 25, 6, CASTLE);

// ---------------------------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------------------------

export interface PlacedBuilding {
  type: string;
  col: number;
  row: number;
  /** Placed mirrored: its door is on its +y face (towards the street that runs along cols). */
  mirror: boolean;
}
const castleBuildings: PlacedBuilding[] = [];
const townBuildings: PlacedBuilding[] = [];
const building = (list: PlacedBuilding[], type: string, col: number, row: number, mirror = false): void => {
  build(type, col, row, mirror);
  list.push({ type, col, row, mirror });
};

/**
 * The citadel (courtyard cols / rows 12-30): the keep facing the gate along the approach road (rows 20-22), two
 * barracks north of the road with their doors towards it, a third barracks, the forge and a storehouse south of it.
 */
building(castleBuildings, 'dk2_keep', 13, 18);
building(castleBuildings, 'dk2_barracks', 21, 13, true);
building(castleBuildings, 'dk2_barracks', 26, 13, true);
building(castleBuildings, 'dk2_barracks', 13, 25);
building(castleBuildings, 'dk2_smithy', 20, 25);
building(castleBuildings, 'dk2_storehouse', 26, 26);

/** The church: nave along rows 14-21, the bell tower and its door at the south end, facing the courtyard's entrance. */
export const DAWNKEEP_CHURCH: TileCoord = { col: 68, row: 14 };
build('dk2_church', DAWNKEEP_CHURCH.col, DAWNKEEP_CHURCH.row);

/**
 * A town block: the ground between four streets (min corner, size in tiles). Its east edge fronts a street running
 * along rows: buildings stand there as drawn (door on +x). Its south edge fronts a street running along cols:
 * buildings stand there mirrored (door on +y). The back corner is a yard: trees, fences, clutter, wreckage.
 */
export interface TownBlock {
  col: number;
  row: number;
  w: number;
  h: number;
  /** The block got off lightly: its first house on each street still stands. */
  intact?: boolean;
}
const block = (col: number, row: number, w: number, h: number, intact = false): TownBlock => ({ col, row, w, h, intact });

/** Streets: cols 19-20, 33-35, 46-48 (avenue / north road), 60-61, 74-75, 87-88; rows 33-34, 47-48, 60-61, 74-75, 87-88 (west), 20-22 / 35-36 (north), 28-29 / 41-43 (east). */
export const TOWN_BLOCKS: readonly TownBlock[] = [
  // west quarter
  block(7, 35, 12, 12),
  block(21, 35, 12, 12, true),
  block(7, 49, 12, 11),
  block(21, 49, 12, 11),
  block(7, 62, 12, 12, true),
  block(21, 62, 12, 12),
  block(7, 76, 12, 11),
  block(21, 76, 12, 11, true),
  // south quarter (the gate square, cols 36-59 below row 75, stays open)
  block(36, 62, 10, 12),
  block(49, 62, 11, 12, true),
  block(62, 62, 12, 12, true),
  block(76, 62, 11, 12, true),
  block(62, 76, 12, 11),
  block(76, 76, 11, 11),
  // east quarter
  block(62, 30, 12, 11),
  block(76, 30, 11, 11, true),
  block(62, 44, 12, 16, true),
  block(76, 44, 11, 16),
  // north quarter
  block(36, 7, 10, 13),
  block(49, 7, 11, 13, true),
  block(36, 23, 10, 12),
  block(49, 22, 11, 13),
];

/** Houses still standing, and what the disaster left of the others. */
export const INTACT_HOUSES = ['dk2_house_timber', 'dk2_house_stone', 'dk2_townhouse', 'dk2_inn', 'dk2_storehouse', 'dk2_smithy', 'dk2_house_gable'] as const;
export const RUINED_HOUSES = ['dk2_ruin_burned', 'dk2_ruin_cottage', 'dk2_ruin_stone'] as const;
/** One direction only (no art for the other): never placed mirrored. */
const ONE_WAY: ReadonlySet<string> = new Set(['dk2_house_gable']);

/** The house for slot `slot` of block `index`: each slot is a ruin half the time, except an `intact` block's first houses (about a third of the town ends up in ruins). */
function houseFor(b: TownBlock, index: number, slot: number, mirror: boolean): string {
  const ruined = !(b.intact && slot === 0) && hash(index, slot, mirror ? 5 : 2) % 100 < 50;
  const pool = (ruined ? RUINED_HOUSES : INTACT_HOUSES).filter((t) => !(mirror && ONE_WAY.has(t)));
  return pick(pool, index, slot, mirror ? 9 : 4);
}

TOWN_BLOCKS.forEach((b, index) => {
  // east edge (the street along rows): houses from the top down, one free tile between neighbours
  let y = 0;
  let eastWidth = 0;
  for (let slot = 0; slot < 3; slot++) {
    const type = houseFor(b, index, slot, false);
    const s = lot(type);
    if (y + s.h > b.h) break;
    const col = b.col + b.w - s.w;
    if (isFree(col, b.row + y, s.w, s.h, false)) {
      building(townBuildings, type, col, b.row + y);
      eastWidth = Math.max(eastWidth, s.w);
    }
    y += s.h + 1;
  }
  // south edge (the street along cols): houses from the left, mirrored - their doors face the street
  let x = 0;
  for (let slot = 0; slot < 3; slot++) {
    const type = houseFor(b, index, slot, true);
    const s = lot(type, true);
    if (x + s.w > b.w - eastWidth - 1) break;
    const row = b.row + b.h - s.h;
    if (isFree(b.col + x, row, s.w, s.h, false)) building(townBuildings, type, b.col + x, row, true);
    x += s.w + 1;
  }
});

/** Buildings by condition (checks / the summary). */
export const DAWNKEEP_BUILDINGS = {
  castle: castleBuildings.length,
  town: townBuildings.length,
  townRuined: townBuildings.filter((b) => (RUINED_HOUSES as readonly string[]).includes(b.type)).length,
  /** Placed mirrored (door on +y, the dedicated other-direction art). */
  mirrored: [...castleBuildings, ...townBuildings].filter((b) => b.mirror).length,
};
export const DAWNKEEP_TOWN_BUILDINGS: readonly PlacedBuilding[] = townBuildings;
export const DAWNKEEP_CASTLE_BUILDINGS: readonly PlacedBuilding[] = castleBuildings;

// ---------------------------------------------------------------------------------------------
// Props: placed only where they fit (never on a road, never on a building or another prop)
// ---------------------------------------------------------------------------------------------

// castle: statues and banners along the approach, lanterns at the keep, a well, braziers, stores
for (const [i, [c, r]] of [
  [22, 19],
  [27, 19],
  [22, 23],
  [27, 23],
].entries()) {
  prop(STATUES[i % STATUES.length], c, r, i % 2 === 1);
}
for (const [c, r] of [
  [29, 19],
  [29, 23],
  [19, 19],
  [19, 23],
]) {
  prop('dk2_banner_a', c, r);
}
prop('dk2_well_a', 16, 14);
prop('dk2_brazier_a', 19, 17);
prop('dk2_brazier_a', 19, 24);
prop('dk2_brazier_b', 30, 19);
prop('dk2_brazier_b', 30, 23);
prop('dk2_clutter_a', 13, 13);
prop('dk2_clutter_c', 14, 16);
prop('dk2_clutter_e', 29, 29);
prop('dk2_cart_c', 17, 29);
prop('dk2_lantern_b', 25, 19);
prop('dk2_lantern_b', 25, 23);
// the castle road: banners on both sides
for (const c of [35, 39, 43]) {
  prop('dk2_banner_b', c, 19);
  prop('dk2_banner_b', c, 23);
}

// plaza: the fountain in the middle, market stalls down both sides, lanterns, statues at the north entry
prop('dk2_fountain', 46, 47);
for (const [i, r] of [41, 45, 49, 53].entries()) {
  prop(STALLS[i % STALLS.length], 39, r);
  prop(STALLS[(i + 2) % STALLS.length], 55, r, true);
}
for (const [c, r] of [
  [37, 38],
  [58, 38],
  [37, 58],
  [58, 58],
  [44, 46],
  [50, 46],
  [44, 50],
  [50, 50],
]) {
  prop(pick(LANTERNS, c, r), c, r);
}
prop('dk2_statue_a', 44, 38);
prop('dk2_statue_b', 50, 38, true);
prop('dk2_banner_a', 45, 58);
prop('dk2_banner_a', 49, 58);
prop('dk2_cart_b', 42, 56);
prop('dk2_cart_a', 52, 39, true);
prop('dk2_clutter_b', 42, 43);
prop('dk2_clutter_d', 42, 47);
prop('dk2_clutter_f', 53, 47);
prop('dk2_clutter_g', 53, 51);
prop('dk2_clutter_h', 41, 51);
prop('dk2_brazier_a', 45, 53);
prop('dk2_brazier_a', 49, 53);

// the gate: banners and braziers inside, barricades left from the defence, wreckage along the avenue
prop('dk2_banner_a', 45, 87);
prop('dk2_banner_a', 49, 87);
prop('dk2_brazier_b', 44, 85);
prop('dk2_brazier_b', 50, 85);
prop(BARRICADES[0], 40, 86);
prop(BARRICADES[1], 52, 86, true);
prop(BARRICADES[2], 42, 82);
prop(BARRICADES[3], 51, 79, true);
prop(CARTS[3], 43, 77);
prop(RUBBLE[0], 50, 66);
prop('dk2_lantern_a', 45, 80);
prop('dk2_lantern_a', 49, 83);
prop('dk2_clutter_a', 51, 84);
prop('dk2_clutter_c', 41, 79);

// the church quarter: statues and lanterns before the door, braziers, a fenced graveyard to the east
prop('dk2_statue_c', 66, 23);
prop('dk2_statue_a', 73, 23, true);
prop('dk2_lantern_c', 67, 25);
prop('dk2_lantern_c', 72, 25);
prop('dk2_brazier_a', 65, 13);
prop('dk2_brazier_a', 75, 13);
prop('dk2_banner_b', 65, 25);
prop('dk2_banner_b', 75, 25);
prop(RUBBLE[1], 73, 15);
prop('dk2_oak_a', 66, 17);
prop('dk2_dead_tree_b', 74, 19);
// the graveyard: a fence along its west (col 77) and south (row 25) sides, a gap in each as a way in
for (let r = 9; r <= 23; r += 2) if (r !== 15) prop(pick(FENCES, r), 77, r, true);
for (let c = 78; c <= 86; c += 2) if (c !== 82) prop(pick(FENCES, c), c, 25);
for (let r = 10; r <= 23; r += 2) for (let c = 79; c <= 87; c += 2) prop(pick(GRAVES, c, r), c + ((r / 2) % 2), r, hash(c, r) % 2 === 0);
prop('dk2_dead_tree_a', 78, 9);
prop('dk2_oak_c', 86, 23);
prop('dk2_statue_b', 82, 16);

// the yards: every block's back corner - a tree or two, a fence along its back, clutter and wreckage
TOWN_BLOCKS.forEach((b, i) => {
  const yardW = b.w - 6;
  const yardH = b.h - 6;
  for (let x = 0; x + 1 < yardW; x += 2) if (hash(i, x, 1) % 3 !== 0) prop(pick(FENCES, i, x), b.col + x, b.row);
  for (let y = 1; y + 1 < yardH; y += 2) if (hash(i, y, 2) % 3 !== 0) prop(pick(FENCES, i, y, 7), b.col, b.row + y, true);
  prop(pick(TREES, i, 1), b.col + 2, b.row + 2, hash(i, 3) % 2 === 0);
  prop(pick(TREES, i, 2), b.col + Math.max(1, yardW - 2), b.row + Math.max(1, yardH - 1), hash(i, 4) % 2 === 0);
  prop(pick(CLUTTER, i, 3), b.col + 4, b.row + 1);
  prop(pick(hash(i, 9) % 2 ? RUBBLE : CARTS, i, 4), b.col + 1, b.row + 4, hash(i, 5) % 2 === 0);
  prop(pick(CLUTTER, i, 5), b.col + yardW, b.row + yardH + 1);
  prop(pick(ROCKS, i, 6), b.col + 3, b.row + Math.max(2, yardH));
});

// street corners: lanterns where the ground beside a crossing is free
for (const c of [18, 21, 32, 36, 45, 49, 59, 62, 73, 76, 86]) {
  for (const r of [32, 35, 46, 49, 59, 62, 73, 76, 86]) {
    if (hash(c, r) % 3 === 0) prop(pick(LANTERNS, c, r, 1), c, r);
  }
}

// outside the walls: trees and rocks; the gate apron is closed off at both ends
for (let r = 91; r < N; r++) {
  prop(r % 2 ? pick(ROCKS, r) : pick(DEAD_TREES, r), 39, r, r % 3 === 0);
  prop(r % 2 ? pick(DEAD_TREES, r, 1) : pick(ROCKS, r, 1), 55, r, r % 3 === 1);
}
for (let i = 0; i < N; i += 3) {
  const tree = (k: number): string => (hash(i, k) % 4 === 0 ? pick(ROCKS, i, k) : pick(TREES, i, k));
  prop(tree(1), i, 1 + (hash(i, 11) % 2), hash(i, 21) % 2 === 0);
  prop(tree(2), 1 + (hash(i, 12) % 2), i, hash(i, 22) % 2 === 0);
  prop(tree(3), 93 - (hash(i, 13) % 2), i, hash(i, 23) % 2 === 0);
  if (i < 36 || i > 58) prop(tree(4), i, 93 - (hash(i, 14) % 2), hash(i, 24) % 2 === 0);
}

// ---------------------------------------------------------------------------------------------
// Ground details and zones
// ---------------------------------------------------------------------------------------------

const RUIN_DETAIL: DecorScatter['types'] = ['debris', 'pebbles', 'crack', 'tile_shards', 'moss', 'weeds', 'debris'];
const scatter: DecorScatter[] = [
  // the citadel is kept clean
  { area: rect(12, 12, 19, 19), density: 0.025, types: ['moss', 'crack'] },
  // the town: rubble and weeds everywhere off the roads, most of all in the residential quarters
  { area: rect(7, 33, 82, 56), density: 0.13, types: RUIN_DETAIL },
  { area: rect(33, 7, 56, 26), density: 0.1, types: RUIN_DETAIL },
  { area: rect(7, 7, 3, 26), density: 0.1, types: RUIN_DETAIL },
  // outside the walls
  { area: rect(0, 0, N, 5), density: 0.06, types: ['moss', 'weeds', 'pebbles'] },
  { area: rect(0, 91, N, 5), density: 0.06, types: ['moss', 'weeds', 'pebbles'] },
];

export const DAWNKEEP: MapDefinition = {
  id: 'dawnkeep',
  name: 'Dawnkeep',
  cols: N,
  rows: N,
  seed: 4242,
  paths: ROADS,
  vents: [],
  objects,
  structures: [],
  walls: [],
  scatter,
  blocked: [...DAWNKEEP_EXIT_BLOCKED, ...DAWNKEEP_EAST_BLOCKED],
  zones: [
    { id: 'gate', name: 'Main gate (arrival from Ashen)', area: rect(36, 76, 23, 20), probe: DAWNKEEP_ARRIVAL },
    { id: 'plaza', name: 'Wide plaza', area: rect(36, 37, 24, 23), probe: { col: 47, row: 52 } },
    { id: 'castle', name: 'Castle (citadel)', area: rect(10, 10, 23, 23), probe: { col: 25, row: 21 } },
    { id: 'church', name: 'Church and bell tower', area: rect(62, 8, 27, 20), probe: { col: 70, row: 23 } },
    { id: 'residential_west', name: 'Residential quarter (west)', area: rect(7, 33, 29, 56), probe: { col: 19, row: 55 } },
    { id: 'residential_south', name: 'Residential quarter (south, both sides of the avenue)', area: rect(36, 60, 53, 29), probe: { col: 66, row: 74 } },
    { id: 'residential_east', name: 'Residential quarter (east)', area: rect(62, 28, 27, 32), probe: { col: 75, row: 48 } },
    { id: 'residential_north', name: 'Residential quarter (north)', area: rect(36, 7, 26, 30), probe: { col: 55, row: 20 } },
  ],
  spawn: DAWNKEEP_ARRIVAL,
};
