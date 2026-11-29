import type { TileCoord } from '../../core/types';
import type { MapDefinition, MapObjectPlacement, MapRect } from '../MapData';
import { ashen as A, type AshenWallHeight } from '../objects/AshenSet';

/**
 * Ashen Crossroads - the first playable map, expanded into a ruined medieval city.
 *
 * Projection reminder (IsoProjection): +col runs down-right on screen, +row runs down-left, so the
 * screen's UPPER-RIGHT is the -row direction. The original 30 x 30 map was extended 90 rows in that
 * direction (3x its length): 30 cols x 120 rows. The original layout is kept tile for tile and simply
 * moved down by ORIGINAL_ROW_OFFSET rows, so its spawn, props, house and roads are unchanged.
 *
 *   rows   0 - 20   Zone 5  Deep ruin landmark: the city wall with its closed gate (rows 0-2), the ruined
 *                           chapel and bell tower, the graveyard
 *   rows  21 - 41   Zone 4  Collapsed housing district (west)  |  pilgrim avenue to the chapel (east)
 *   rows  42 - 61   Zone 3  Central ruin plaza with the toppled monument
 *   rows  62 - 89   Zone 2  Broken medieval street behind the destroyed city gate
 *   rows  90 - 119  Zone 1  Starting edge = the original Ashen Crossroads (spawn 14, 118)
 *
 * Everything placed here comes from the Ashen environment set (objects/AshenSet: `A.tree`, `A.rubble`, `A.house`,
 * `A.wall` ...), the object library every map of the Ashen category shares. Houses are objects of that set: the
 * walk-in ones (`A.house`) have a floor to stand on and a breach to enter by, the sealed ones (`A.ruin`) are solid.
 * Ruined wall lines (`A.wall`) stand on tile edges. The chapel is the set's walk-in landmark. Only the far city wall
 * and gate are still their hand-made sprites.
 */
export const ORIGINAL_ROW_OFFSET = 90;
const COLS = 30;
const ROWS = 120;

// ---------------------------------------------------------------------------------------------
// Zone 1 - the original map, in its original coordinates (shifted below)
// ---------------------------------------------------------------------------------------------

const ORIGINAL = {
  paths: [
    { col: 11, row: 11, w: 7, h: 7 }, // central plaza
    { col: 14, row: 2, w: 1, h: 9 }, // north road (now continues into the city)
    { col: 14, row: 18, w: 1, h: 12 }, // south road (runs to the map edge / spawn)
    { col: 2, row: 14, w: 9, h: 1 }, // west road
    { col: 18, row: 14, w: 10, h: 1 }, // east road
    { col: 5, row: 5, w: 9, h: 1 }, // north-west branch
    { col: 5, row: 6, w: 1, h: 8 },
    { col: 20, row: 15, w: 1, h: 6 }, // south-east branch
    { col: 15, row: 21, w: 6, h: 1 },
    { col: 22, row: 9, w: 1, h: 5 }, // track from the east road to the ruined house door
  ] as MapRect[],
  vents: [
    { col: 8, row: 19 },
    { col: 24, row: 23 },
    { col: 6, row: 24 },
  ] as TileCoord[],
  objects: [
    // plaza
    A.pillar(11, 11),
    A.pillar(17, 11),
    A.pillar(11, 17),
    A.pillar(17, 17),
    A.shrine(14, 14),
    A.brazier(12, 12),
    A.brazier(16, 16),
    // dead trees
    A.tree(3, 3),
    A.tree(6, 2),
    A.tree(2, 8),
    A.tree(8, 8),
    A.tree(24, 3),
    A.tree(27, 2),
    A.tree(26, 7),
    A.tree(26, 11),
    A.tree(3, 24),
    A.tree(2, 20),
    A.tree(7, 27),
    A.tree(10, 24),
    A.tree(24, 25),
    A.tree(27, 21),
    A.tree(21, 27),
    // rocks
    A.rock(9, 10),
    A.rock(9, 21),
    A.rock(22, 19),
    A.rock(7, 12),
    A.rock(24, 16),
    A.rock(17, 4),
    A.rock(12, 25),
    A.rock(25, 9),
    A.rock(3, 11),
    // ruins
    A.pillar(25, 13),
    A.pillar(4, 16),
    A.pillar(18, 24),
  ] as MapObjectPlacement[],
  // 3x3 footprint (192 x 96 px) centred on tile (22, 7)
  houses: [A.house('small', 21, 6)] as MapObjectPlacement[], // its doorway (22, 9) opens onto the track
  spawn: { col: 14, row: 28 },
};

const down = <T extends { row: number }>(item: T): T => ({ ...item, row: item.row + ORIGINAL_ROW_OFFSET });

/** Original tile coordinates -> expanded map coordinates (also used by the monster spawn table). */
export function fromOriginal(p: TileCoord): TileCoord {
  return { col: p.col, row: p.row + ORIGINAL_ROW_OFFSET };
}

// ---------------------------------------------------------------------------------------------
// Helpers for the new zones
// ---------------------------------------------------------------------------------------------

const rect = (col: number, row: number, w: number, h: number, surface?: MapRect['surface']): MapRect => ({ col, row, w, h, surface });
const obj = (type: MapObjectPlacement['type'], col: number, row: number): MapObjectPlacement => ({ type, col, row });
/** One tile of a ruined wall line (objects/AshenSet.ashenWallRun): low, mid or tall; `_` is a gap to walk through. */
const L: AshenWallHeight = 'low';
const M: AshenWallHeight = 'mid';
const T: AshenWallHeight = 'tall';
const _: AshenWallHeight = null;

// ---------------------------------------------------------------------------------------------
// Zone 2 - broken medieval street (rows 62 - 89)
// ---------------------------------------------------------------------------------------------

const ZONE2 = {
  paths: [
    rect(13, 88, 3, 4, 'cobble_broken'), // joins the original north road (col 14) to the gate
    rect(13, 60, 3, 28, 'cobble_broken'), // main street, three tiles wide
    rect(13, 79, 3, 4), // intact stretches
    rect(13, 67, 3, 3),
    rect(5, 63, 8, 2, 'cobble_broken'), // west cross street
    rect(5, 65, 2, 23, 'cobble_broken'), // west alley (side route) to the west wall gap
    rect(16, 70, 8, 2, 'cobble_broken'), // east cross street
    rect(22, 72, 2, 16, 'cobble_broken'), // east alley (side route) to the east wall gap
  ],
  houses: [
    A.ruin('collapsed', 9, 83), // caved in: sealed
    A.house('stone', 7, 75), // Roland's house: he stands inside at (8, 77); its breach (doorway tile 11, 77) faces the street
    A.house('small', 9, 67), // cottage, doorway towards the cross street side
    A.house('small', 17, 79), // cottage, doorway towards the ground below it
    A.ruin('hall', 17, 72), // sealed
    // a house fallen to heaps (wolves live around it: a whole ruin would crowd them)
    A.mound(18, 64),
    A.mound(19, 66),
    A.rubble(20, 64),
    A.beams(18, 66),
    A.house('hall', 25, 78), // east of the alley
  ],
  // the walled yard off the west alley (tiles 0-4, 72-76): low broken walls with two openings, rubble inside
  yard: [...A.wall('x', 0, 72, [M, T, M, L, M]), ...A.wall('y', 0, 73, [L, _, T, M]), ...A.wall('x', 0, 77, [L, L, _, L, L]), ...A.wall('y', 5, 72, [L, M, L, L, L]), A.rubble(3, 73), A.supplies(1, 75)],
  walls: [
    // Destroyed city wall with the main gate (cols 13-15) and two side gaps (cols 5-6, col 22)
    ...A.wall('x', 1, 88, [T, M, T, M, _, _, L, M, T, T, M]),
    ...A.wall('x', 17, 88, [M, T, T, M, L, _, M, T, T, M, L, T]),
    // roadside garden walls
    ...A.wall('y', 7, 80, [L, M, _, L]),
    ...A.wall('x', 26, 84, [L, _, M]),
  ],
  objects: [
    A.pier(12, 88),
    A.pier(16, 88),
    A.rubble(11, 87),
    A.rubble(17, 87),
    A.mound(18, 85),
    A.cart(16, 84, 'x'),
    A.supplies(12, 81),
    A.supplies(12, 75),
    A.supplies(16, 77),
    A.beams(12, 72),
    A.supplies(16, 68),
    A.rubble(12, 65),
    A.column(16, 62, 'x'),
    A.fence(4, 66, 'y'),
    A.fence(4, 67, 'y'),
    A.fence(4, 69, 'y'),
    A.tree(2, 64),
    A.tree(1, 81),
    A.rubble(3, 84),
    A.beams(1, 78),
    A.cart(7, 72, 'x'),
    A.tree(27, 66),
    A.mound(25, 70),
    A.fence(25, 76, 'x'),
    A.fence(27, 76, 'x'),
    A.supplies(24, 82),
    A.tree(28, 86),
    A.supplies(21, 77),
  ],
};

// ---------------------------------------------------------------------------------------------
// Zone 3 - central ruin plaza (rows 42 - 61)
// ---------------------------------------------------------------------------------------------

const ZONE3 = {
  paths: [
    rect(7, 45, 16, 13, 'plaza'),
    rect(9, 43, 12, 2, 'plaza'),
    rect(9, 58, 12, 2, 'plaza'),
    rect(5, 47, 2, 9, 'plaza'),
    rect(23, 47, 2, 9, 'plaza'),
    rect(8, 40, 3, 3, 'cobble_broken'), // north-west exit -> housing district
    rect(20, 40, 3, 3, 'cobble_broken'), // north-east exit -> pilgrim avenue
  ],
  walls: [
    // south edge, open where the street arrives
    ...A.wall('x', 6, 60, [M, T, _, L, M, T, T]),
    ...A.wall('x', 16, 60, [T, T, M, L, _, M, T, L]),
    // west and east sides (broken)
    ...A.wall('y', 4, 45, [M, T, T, M, _, _, L, M, T, T, M, L, T]),
    ...A.wall('y', 26, 45, [L, M, _, _, T, M, L, _, M, L, T, _, L]),
    // north edge with the two exits
    ...A.wall('x', 4, 42, [T, T, M, T]),
    ...A.wall('x', 11, 42, [M, T, T, T, M, L, M, T, T]),
    ...A.wall('x', 23, 42, [T, M, T, T]),
  ],
  objects: [
    A.monument(13, 50),
    A.statue(14, 46),
    A.pillar(9, 46),
    A.pillar(20, 46),
    A.statue(9, 56),
    A.pillar(20, 56),
    A.brazier(11, 49),
    A.brazier(18, 54),
    A.column(17, 57, 'x'),
    A.pillar(7, 51),
    A.pillar(22, 51),
    A.rubble(5, 46),
    A.rubble(24, 56),
    A.rubble(6, 58),
    A.supplies(23, 45),
    A.tree(2, 52),
    A.tree(27, 44),
    A.tree(28, 58),
    A.mound(1, 57),
    A.beams(27, 50),
  ],
};

// ---------------------------------------------------------------------------------------------
// Zone 4 - collapsed housing district (west, rows 21 - 41) + pilgrim avenue (east)
// ---------------------------------------------------------------------------------------------

const ZONE4 = {
  paths: [
    rect(8, 21, 3, 19, 'cobble_broken'), // district lane
    rect(1, 29, 20, 2, 'cobble_broken'), // cross lane, joins the avenue
    rect(8, 33, 3, 3), // intact stretch
    rect(21, 21, 3, 22, 'cobble_broken'), // pilgrim avenue
    rect(21, 32, 3, 4),
  ],
  houses: [
    A.ruin('collapsed', 3, 31), // sealed
    A.house('hall', 2, 35), // breaches towards the lane and the ground below it
    A.house('timber', 12, 22),
    A.house('small', 12, 32),
    A.house('stone', 15, 31), // breach towards the avenue
    A.ruin('hall', 12, 37), // sealed
    A.ruin('collapsed', 25, 23), // sealed
    A.house('small', 16, 25), // doorway towards the cross lane
  ],
  // the walled yard at the top of the district (tiles 1-5, 22-26)
  yard: [...A.wall('x', 1, 22, [M, T, M, L, M]), ...A.wall('y', 1, 23, [L, _, T, M]), ...A.wall('x', 1, 27, [L, L, _, L, L]), ...A.wall('y', 6, 22, [L, M, L, L, L]), A.rubble(4, 23), A.supplies(2, 25)],
  walls: [
    // the broken arcade across the avenue - three open arches
    A.arch(21, 27, 'x'),
    // garden walls in the district
    ...A.wall('x', 1, 28, [L, M, _, L]),
    ...A.wall('y', 11, 36, [L, _, M]),
  ],
  objects: [
    A.supplies(7, 23),
    A.supplies(7, 27),
    A.beams(7, 33),
    A.furniture(0, 33),
    A.tree(1, 31),
    A.rubble(7, 39),
    A.cart(2, 40, 'x'),
    A.supplies(11, 27),
    A.rubble(11, 31),
    A.supplies(16, 28),
    A.mound(18, 38),
    A.fence(13, 41, 'x'),
    // avenue: statues and pillars lining the road
    A.statue(20, 23),
    A.statue(24, 23),
    A.pillar(24, 30),
    A.pillar(20, 36),
    A.pillar(24, 36),
    A.statue(20, 40),
    A.pillar(24, 40),
    A.column(16, 36, 'x'),
    // graveyard east of the avenue
    A.fence(25, 30, 'y'),
    A.fence(25, 31, 'y'),
    A.fence(25, 33, 'y'),
    A.grave(26, 30),
    A.grave(28, 30),
    A.grave(27, 32),
    A.grave(26, 34),
    A.grave(28, 34),
    A.grave(27, 36),
    A.grave(26, 38),
    A.grave(28, 38),
    A.tree(28, 27),
    A.tree(27, 40),
  ],
};

// ---------------------------------------------------------------------------------------------
// Zone 5 - deep ruin landmark: the city wall and gate, the ruined chapel (rows 0 - 20)
// ---------------------------------------------------------------------------------------------

/**
 * The far end of the map is the outer wall of the old city: the last two rows are a continuous stone
 * wall of towers and curtain-wall segments with a gatehouse in the middle. The gate is CLOSED (it is
 * the future way into the city), so the whole wall line blocks movement. A straight approach road
 * runs from the chapel courtyard to the gate, lined with statues and braziers; the ruined chapel and
 * its bell tower stand west of the road, the collapsed sacristy and the graveyard east of it.
 */
const ZONE5 = {
  paths: [
    rect(2, 16, 24, 5, 'plaza'), // chapel courtyard
    rect(13, 3, 4, 13, 'cobble_broken'), // approach road to the city gate
    rect(13, 7, 4, 3), // intact stretch
  ],
  houses: [
    // the ruined chapel (lot tiles 4-8, 7-15): its collapsed portal (doorway tile 6, 16) opens onto the courtyard, a
    // breach in its long wall (9, 11) onto the approach road; the altar stands at the far end
    A.house('chapel', 4, 7),
    A.ruin('collapsed', 18, 6), // the collapsed sacristy: sealed
  ],
  walls: [
    // low graveyard wall with openings
    ...A.wall('y', 22, 5, [L, M, _, L, T, _, L, M, _, L]),
  ],
  objects: [
    // the city wall (rows 0-1) and the closed gatehouse (cols 12-17, rows 0-2)
    obj('city_tower', 0, 0),
    obj('city_wall', 2, 0),
    obj('city_tower', 5, 0),
    obj('city_wall_broken', 7, 0),
    obj('city_tower', 10, 0),
    obj('city_gate', 12, 0),
    obj('city_tower', 18, 0),
    obj('city_wall', 20, 0),
    obj('city_tower', 23, 0),
    obj('city_wall_broken', 25, 0),
    obj('city_tower', 28, 0),
    // rubble fallen from the wall
    A.rubble(1, 2),
    A.rubble(4, 2),
    A.rubble(9, 2),
    A.mound(20, 2),
    A.rubble(26, 2),
    A.beams(28, 3),
    A.column(18, 5, 'x'),
    // the approach: braziers at the gate, statues along the road
    A.brazier(12, 3),
    A.brazier(17, 3),
    A.statue(12, 6),
    A.statue(17, 6),
    A.pillar(12, 10),
    A.statue(17, 10),
    A.bellTower(10, 7), // beside the chapel's altar end, clear of its side breach
    // behind the chapel: its old graveyard
    A.grave(5, 5),
    A.grave(7, 5),
    A.burntTree(3, 5),
    A.rubble(9, 6),
    A.tree(1, 6),
    A.grave(1, 9),
    A.rubble(0, 12),
    A.tree(1, 14),
    // graveyard
    A.grave(23, 6),
    A.grave(25, 6),
    A.grave(27, 6),
    A.grave(24, 8),
    A.grave(26, 8),
    A.grave(23, 10),
    A.statue(25, 10),
    A.grave(27, 10),
    A.grave(24, 12),
    A.grave(26, 13),
    A.tree(28, 12),
    A.tree(23, 14),
    // courtyard
    A.statue(10, 18),
    A.statue(19, 18),
    A.column(24, 19, 'x'),
    A.rubble(3, 19),
    A.tree(27, 17),
  ],
};

// ---------------------------------------------------------------------------------------------
// Details of the Ashen set laid over the old layout: signposts where roads meet, dry wells, burnt trees, and flat
// ashland clutter (bones, pottery, ash, weeds, roof tiles - it never blocks) around the ruins
// ---------------------------------------------------------------------------------------------

const DETAILS: MapObjectPlacement[] = [
  // Zone 1 - the crossroads
  A.sign(15, 108),
  A.sign(15, 100),
  A.well(19, 110),
  ...[[10, 96], [23, 100], [6, 108], [18, 113], [9, 116], [26, 105], [4, 112]].map(([c, r]) => A.decor(c, r)),
  // Zone 2 - the street
  A.sign(16, 86),
  A.well(9, 71),
  A.burntTree(2, 70),
  A.burntTree(28, 74),
  ...[[11, 79], [16, 82], [21, 69], [3, 80], [27, 83], [12, 66], [24, 68]].map(([c, r]) => A.decor(c, r)),
  // Zone 3 - the plaza
  ...[[10, 48], [19, 52], [12, 57], [21, 48]].map(([c, r]) => A.decor(c, r)),
  // Zone 4 - the district and the avenue
  A.sign(20, 31),
  A.burntTree(6, 40),
  ...[[7, 25], [11, 35], [19, 36], [26, 27], [18, 23]].map(([c, r]) => A.decor(c, r)),
  // Zone 5 - the chapel courtyard
  A.sign(17, 14),
  ...[[11, 17], [21, 19], [18, 12]].map(([c, r]) => A.decor(c, r)),
];

/** Tiles in front of the closed city gate (used by tests and review tooling). */
export const CITY_GATE = { col: 12, row: 0, w: 6, h: 3, front: { col: 15, row: 3 } } as const;

// ---------------------------------------------------------------------------------------------
// Assembled map
// ---------------------------------------------------------------------------------------------

export const ASHEN_CROSSROADS: MapDefinition = {
  id: 'ashen_crossroads',
  name: 'Ashen Crossroads',
  cols: COLS,
  rows: ROWS,
  seed: 1337,
  paths: [...ZONE5.paths, ...ZONE4.paths, ...ZONE3.paths, ...ZONE2.paths, ...ORIGINAL.paths.map(down)],
  vents: ORIGINAL.vents.map(down),
  structures: [],
  objects: [
    ...ZONE5.objects,
    ...ZONE5.houses,
    ...ZONE5.walls,
    ...ZONE4.objects,
    ...ZONE4.houses,
    ...ZONE4.yard,
    ...ZONE4.walls,
    ...ZONE3.objects,
    ...ZONE3.walls,
    ...ZONE2.objects,
    ...ZONE2.houses,
    ...ZONE2.yard,
    ...ZONE2.walls,
    ...ORIGINAL.objects.map(down),
    ...ORIGINAL.houses.map(down),
    ...DETAILS,
  ],
  scatter: [
    // the new city: rubble, moss and weeds everywhere off the main roads
    { area: rect(0, 0, COLS, ORIGINAL_ROW_OFFSET), density: 0.09, types: ['moss', 'weeds', 'pebbles', 'debris', 'crack', 'tile_shards', 'moss'] },
    // a light touch on the original area so the two halves blend
    { area: rect(0, ORIGINAL_ROW_OFFSET, COLS, 6), density: 0.05, types: ['pebbles', 'crack', 'moss'] },
  ],
  zones: [
    { id: 'zone5_chapel', name: 'Zone 5 - City gate and ruined chapel', area: rect(0, 0, COLS, 21), probe: { col: 6, row: 10 } },
    { id: 'zone4_housing', name: 'Zone 4 - Collapsed housing district', area: rect(0, 21, 19, 21), probe: { col: 9, row: 30 } },
    { id: 'zone4_avenue', name: 'Pilgrim avenue (approach to Zone 5)', area: rect(19, 21, 11, 21), probe: { col: 22, row: 30 } },
    { id: 'zone3_plaza', name: 'Zone 3 - Central ruin plaza', area: rect(0, 42, COLS, 20), probe: { col: 10, row: 52 } },
    { id: 'zone2_street', name: 'Zone 2 - Broken medieval street', area: rect(0, 62, COLS, 28), probe: { col: 14, row: 75 } },
    { id: 'zone1_start', name: 'Zone 1 - Starting edge (original map)', area: rect(0, 90, COLS, 30), probe: { col: 14, row: 118 } },
  ],
  spawn: fromOriginal(ORIGINAL.spawn),
};
