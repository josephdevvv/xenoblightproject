import type { TileCoord } from '../../core/types';
import type { MapDefinition, MapObjectPlacement, MapRect } from '../MapData';
import { ashen as A, type AshenWallHeight } from '../objects/AshenSet';
import { environmentAsset } from '../objects/EnvironmentAssets';

/**
 * Ashen Forest 1 - the dead forest outside Dawnkeep's east gate (100 x 100 tiles, Ashen category).
 *
 * +col runs down-right on screen, +row down-left. One road crosses the map along the columns (rows 49-51):
 *
 *   west end  (cols 1-2)    Dawnkeep's city wall with its east gate; in front of it the portal back to Dawnkeep
 *   east end  (cols 92-99)  the way on to Ashen Forest 2 - kept clear, no portal yet
 *
 *   Zone 1  north-west  the old farmstead: a ruined stone house, its well and broken walls
 *   Zone 2  south-west  the burnt grove: a ring of standing stones, an arch, burnt trees
 *   Zone 3  centre      the wayside clearing: a shrine where the lanes meet the road
 *   Zone 4  north-east  the woodcutter's cottage and its fenced yard
 *   Zone 5  south-east  the fallen hall: a caved-in ruin among walls and toppled columns
 *
 * A lane leaves the road for each of the four outer zones (cols 29-30 west, 69-70 east) and a short cross lane runs
 * into each; the clearing lies on the road itself. Everything is from the Ashen set (objects/AshenSet); the city wall
 * and gate are Dawnkeep's. No churches, three ruined houses. Its monsters (81, one species per zone) are in
 * monsters/MonsterSpawns.ts.
 */
const COLS = 100;
const ROWS = 100;
const ROAD_ROW = 50;

/** Where the warp from Dawnkeep puts the player: on the road, a few steps from the city gate. */
export const ASHEN_FOREST1_ARRIVAL: TileCoord = { col: 7, row: ROAD_ROW };
/** The city gate at the west end (Dawnkeep's east gate seen from outside): its lot and its passage. */
export const ASHEN_FOREST1_GATEHOUSE = { col: 1, row: 47, w: 2, h: 7 } as const;
/** In front of the gate: the portal back to Dawnkeep (walkable) between two blocked tiles - the rule of every gate portal. */
export const ASHEN_FOREST1_PORTAL: TileCoord = { col: 3, row: ROAD_ROW };
export const ASHEN_FOREST1_PORTAL_BLOCKED: readonly TileCoord[] = [
  { col: 3, row: ROAD_ROW - 1 },
  { col: 3, row: ROAD_ROW + 1 },
];
/** The east end of the road: the way on to Ashen Forest 2. Kept clear for its exit; nothing stands here yet. */
export const ASHEN_FOREST2_EXIT_AREA = { col: 92, row: 46, w: 8, h: 9 } as const;

const rect = (col: number, row: number, w: number, h: number, surface?: MapRect['surface']): MapRect => ({ col, row, w, h, surface });
const L: AshenWallHeight = 'low';
const M: AshenWallHeight = 'mid';
const T: AshenWallHeight = 'tall';
const _: AshenWallHeight = null;

const PATHS: MapRect[] = [
  rect(3, 49, 97, 3, 'cobble_broken'), // the forest road, gate to the east edge
  rect(8, 49, 10, 3), // intact stretches
  rect(60, 49, 8, 3),
  rect(44, 44, 12, 12, 'plaza'), // the wayside clearing
  rect(29, 18, 2, 31, 'cobble_broken'), // lane north to zone 1
  rect(29, 52, 2, 30, 'cobble_broken'), // lane south to zone 2
  rect(69, 18, 2, 31, 'cobble_broken'), // lane north to zone 4
  rect(69, 52, 2, 30, 'cobble_broken'), // lane south to zone 5
  rect(15, 30, 14, 2, 'cobble_broken'), // cross lanes into the zones
  rect(15, 77, 14, 2, 'cobble_broken'),
  rect(71, 31, 16, 2, 'cobble_broken'),
  rect(71, 75, 16, 2, 'cobble_broken'),
];

/** Dawnkeep's wall along the west edge (cols 1-2), with the east gate where the road meets it. */
const CITY_WALL: MapObjectPlacement[] = [
  { type: 'dk2_tower', col: 1, row: 0 },
  ...Array.from({ length: 15 }, (_v, i): MapObjectPlacement => ({ type: i % 4 === 2 ? 'dk2_wall_broken' : 'dk2_wall', col: 1, row: 2 + i * 3, mirror: true })),
  { type: 'dk2_castle_gate', col: ASHEN_FOREST1_GATEHOUSE.col, row: ASHEN_FOREST1_GATEHOUSE.row },
  ...Array.from({ length: 14 }, (_v, i): MapObjectPlacement => ({ type: i % 4 === 1 ? 'dk2_wall_broken' : 'dk2_wall', col: 1, row: 54 + i * 3, mirror: true })),
  { type: 'dk2_tower', col: 1, row: 96 },
  { type: 'dk2_tower', col: 1, row: 98 },
];

/** The places: the three ruined houses and the standalone ruins of each zone. */
const PLACES: MapObjectPlacement[] = [
  // by the gate: a signpost and the last braziers of the watch
  A.sign(8, 47),
  A.brazier(5, 47),
  A.brazier(5, 53),

  // Zone 1 - the old farmstead (north-west)
  A.house('stone', 23, 24), // walk-in: its breach (doorway tile 27, 26) faces the lane
  A.well(27, 22),
  ...A.wall('y', 20, 20, [T, T, T, L, L, L, L, _, M, M]),
  ...A.wall('x', 21, 20, [M, M, _, L, L, L]),
  A.cart(33, 26, 'y'),
  A.supplies(27, 28),
  A.supplies(22, 29),
  A.fence(32, 33, 'x'),
  A.fence(33, 33, 'x'),
  A.fence(35, 33, 'x'),
  A.grave(15, 36),
  A.grave(17, 36),
  A.grave(16, 38),
  A.rubble(34, 22),
  A.sign(31, 47),

  // Zone 2 - the burnt grove (south-west): standing stones round a broken statue, an arch on the lane to them
  A.pillar(23, 69),
  A.pillar(27, 68),
  A.pillar(22, 73),
  A.pillar(27, 74),
  A.statue(25, 71),
  A.arch(24, 65, 'x'),
  A.column(20, 70, 'y'),
  A.mound(18, 81),
  ...A.wall('x', 33, 84, [L, L, L, _, T, T, T]),
  A.rubble(34, 70),
  A.beams(36, 74),
  A.sign(31, 53),

  // Zone 3 - the wayside clearing (centre): the shrine and its braziers, the stones at its corners
  A.shrine(50, 46),
  A.brazier(48, 47),
  A.brazier(52, 47),
  A.pillar(45, 45),
  A.pillar(54, 45),
  A.pillar(45, 54),
  A.pillar(54, 54),
  A.statue(50, 54),
  A.well(46, 53),
  A.sign(56, 48),

  // Zone 4 - the woodcutter's cottage (north-east)
  A.house('small', 72, 26), // walk-in: its doorway (73, 29) opens towards the cross lane
  A.fence(76, 26, 'y'),
  A.fence(76, 27, 'y'),
  A.fence(76, 29, 'y'),
  A.cart(78, 28, 'x'),
  A.supplies(71, 29),
  A.beams(75, 30),
  A.beams(80, 24),
  ...A.wall('y', 84, 22, [M, M, _, L, L, L, T, T, T]),
  A.rubble(66, 24),
  A.sign(71, 47),

  // Zone 5 - the fallen hall (south-east): caved in and sealed, among its walls and toppled columns
  A.ruin('hall', 74, 67),
  ...A.wall('x', 72, 65, [T, T, T, L, L, L, L, _, M, M]),
  ...A.wall('y', 82, 66, [M, M, _, T, T, T]),
  A.column(79, 72, 'x'),
  A.column(73, 72, 'y'),
  A.mound(84, 78),
  A.mound(66, 80),
  A.pillar(79, 68),
  A.statue(85, 72),
  A.grave(88, 82),
  A.grave(86, 84),
  A.sign(71, 53),

  // the east end: two gate piers mark the way on to Ashen Forest 2 (its exit is not placed yet)
  A.pier(93, 47),
  A.pier(93, 53),
];

/** The tiles an object reserves (a mirrored one: transposed). */
function lot(p: MapObjectPlacement): { w: number; h: number } {
  const f = environmentAsset(p.type)?.footprint ?? { w: 1, h: 1 };
  return p.mirror ? { w: f.h, h: f.w } : f;
}

/** Ground the forest never grows on: the roads and lanes with a tile of verge, the gate, the clearing and the way on. */
function keptClear(col: number, row: number): boolean {
  if (col < 3) return true; // the city wall and what lies behind it
  if (PATHS.some((p) => col >= p.col - 1 && col < p.col + p.w + 1 && row >= p.row - 1 && row < p.row + p.h + 1)) return true;
  if (col < 10 && row >= 46 && row <= 54) return true; // in front of the gate
  const e = ASHEN_FOREST2_EXIT_AREA;
  return col >= e.col && row >= e.row && row < e.row + e.h;
}

/** Trees per tile by where it is: thick along the map's edges, a wood inside the zones, thinner between them. */
function treeDensity(col: number, row: number): number {
  if (row < 5 || row >= ROWS - 5 || col >= COLS - 4) return 0.34;
  const inZone = (col >= 10 && col <= 42) || (col >= 58 && col <= 90) ? (row >= 8 && row <= 44) || (row >= 56 && row <= 92) : false;
  return inZone ? 0.13 : 0.085;
}

/** The forest itself: trees, with rocks, rubble and flat ashland clutter between them - the same wood every time. */
function forest(taken: Set<number>): MapObjectPlacement[] {
  let seed = 0x5eed1e57;
  const random = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: MapObjectPlacement[] = [];
  const key = (c: number, r: number): number => r * COLS + c;
  // a tree never closes a gap: no tree beside another one on both sides of a tile keeps the wood walkable
  const tree = new Set<number>();
  for (let row = 0; row < ROWS; row++) {
    for (let col = 3; col < COLS; col++) {
      const roll = random();
      const kind = random();
      if (taken.has(key(col, row)) || keptClear(col, row)) continue;
      const burnt = col <= 42 && row >= 56; // the burnt grove and the wood around it
      if (roll < treeDensity(col, row)) {
        // never two trees diagonally touching with both shared neighbours also wood: leave every tree a way round
        const crowded = [key(col - 1, row), key(col, row - 1), key(col - 1, row - 1), key(col + 1, row - 1)].filter((k) => tree.has(k)).length >= 2;
        if (crowded) continue;
        out.push(burnt && kind < 0.7 ? A.burntTree(col, row) : A.tree(col, row));
        tree.add(key(col, row));
      } else if (roll < treeDensity(col, row) + 0.012) out.push(A.rock(col, row));
      else if (roll < treeDensity(col, row) + 0.017) out.push(kind < 0.5 ? A.rubble(col, row) : A.beams(col, row));
      else if (roll < treeDensity(col, row) + 0.045) out.push(A.decor(col, row));
      else continue;
      taken.add(key(col, row));
    }
  }
  return out;
}

function build(): MapObjectPlacement[] {
  const taken = new Set<number>();
  const placed = [...CITY_WALL, ...PLACES];
  for (const p of placed) {
    const { w, h } = lot(p);
    for (let r = p.row; r < p.row + h; r++) for (let c = p.col; c < p.col + w; c++) taken.add(r * COLS + c);
  }
  // (a walk-in house keeps a tile of open ground round it, so its doorway is never grown shut)
  for (const p of placed.filter((q) => q.type.startsWith('ashen_house_'))) {
    const { w, h } = lot(p);
    for (let r = p.row - 1; r <= p.row + h; r++) for (let c = p.col - 1; c <= p.col + w; c++) taken.add(r * COLS + c);
  }
  return [...placed, ...forest(taken)];
}

export const ASHEN_FOREST1: MapDefinition = {
  id: 'ashen_forest1',
  name: 'Ashen Forest 1',
  cols: COLS,
  rows: ROWS,
  seed: 2207,
  paths: PATHS,
  vents: [
    { col: 12, row: 60 },
    { col: 38, row: 88 },
    { col: 20, row: 86 },
  ],
  objects: build(),
  structures: [],
  blocked: [...ASHEN_FOREST1_PORTAL_BLOCKED],
  scatter: [{ area: rect(3, 0, COLS - 3, ROWS), density: 0.08, types: ['moss', 'weeds', 'pebbles', 'debris', 'crack', 'weeds'] }],
  zones: [
    { id: 'zone1_farmstead', name: 'Zone 1 - The old farmstead', area: rect(10, 8, 33, 37), probe: { col: 20, row: 30 } },
    { id: 'zone2_burnt_grove', name: 'Zone 2 - The burnt grove', area: rect(10, 56, 33, 37), probe: { col: 20, row: 77 } },
    { id: 'zone3_clearing', name: 'Zone 3 - The wayside clearing', area: rect(42, 42, 16, 16), probe: { col: 50, row: 50 } },
    { id: 'zone4_cottage', name: "Zone 4 - The woodcutter's cottage", area: rect(58, 8, 33, 37), probe: { col: 80, row: 31 } },
    { id: 'zone5_fallen_hall', name: 'Zone 5 - The fallen hall', area: rect(58, 56, 33, 37), probe: { col: 80, row: 75 } },
    { id: 'forest2_exit', name: 'The way on to Ashen Forest 2 (reserved)', area: rect(92, 46, 8, 9), probe: { col: 97, row: 50 } },
  ],
  spawn: ASHEN_FOREST1_ARRIVAL,
};
