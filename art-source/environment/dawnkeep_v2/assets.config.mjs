// Dawnkeep v2 environment set: which generated image becomes which game asset, and how it stands on the tile grid.
//
// Buildings: `base` = [xb, yb, w, h] measured on the image with overlay.mjs - (xb, yb) is the bottom corner pixel of
// the walls' base, w x h its size in tiles. From it follow the ground anchor (the base's centre), the collision box
// (exactly the base, centred on a whole-tile lot) and the depth box. `sw` = the dedicated art for the mirrored
// direction (door on the left-facing wall), measured the same way.
// Props: `prop` = [lotW, lotH, collision, lift] - anchor = the art's bottom-centre, `lift` px above the lowest pixel;
// collision 'tiles' (every lot tile), a number (a centred square box of that many tiles) or [w, h] (a centred box).
export const DIR = 'assets/environment/dawnkeep_v2';

export const BUILDINGS = [
  { id: 'dk2_keep', raw: 'keep_a', category: 'landmark', lot: [6, 6], base: [255, 489, 5.63, 5.66], mirror: 'none' },
  { id: 'dk2_church', raw: 'church', category: 'landmark', lot: [4, 8], base: [178, 509, 3.6, 8], mirror: 'none',
    // the bell tower stands in front of the nave's left half: the corner beside it is open ground
    boxes: [{ x: 0.2, y: 0, w: 3.6, h: 6.25 }, { x: 0.2, y: 6.25, w: 2.25, h: 1.75 }] },
  { id: 'dk2_house_timber', raw: 'test_house_guide', sw: 'house_timber_b', category: 'building', lot: [4, 4], base: [144, 317, 3.44, 3.41], swBase: [144, 317, 3.41, 3.44] },
  { id: 'dk2_house_gable', raw: 'test_house_noguide', category: 'building', lot: [4, 4], base: [150, 321, 3.94, 3.72], mirror: 'none' },
  { id: 'dk2_house_stone', raw: 'house_stone_a', sw: 'house_stone_b', category: 'building', lot: [4, 5], base: [133, 320, 3.4, 4.2], swBase: [160, 323, 4.2, 3.4] },
  { id: 'dk2_inn', raw: 'inn_a', sw: 'inn_b', category: 'building', lot: [4, 4], base: [162, 333, 3.6, 3.9], swBase: [159, 333, 3.9, 3.6] },
  { id: 'dk2_smithy', raw: 'smithy_a', sw: 'smithy_b', category: 'building', lot: [4, 5], base: [150, 311, 3.95, 4.2], swBase: [141, 306, 4.2, 3.95] },
  { id: 'dk2_townhouse', raw: 'townhouse_a', sw: 'townhouse_b', category: 'building', lot: [3, 3], base: [120, 316, 2.8, 2.8], swBase: [126, 317, 2.8, 2.8] },
  { id: 'dk2_barracks', raw: 'barracks_a', sw: 'barracks_b', category: 'building', lot: [5, 4], base: [192, 316, 4.4, 3.35], swBase: [169, 315, 3.35, 4.4] },
  { id: 'dk2_storehouse', raw: 'storehouse_a', sw: 'storehouse_b', category: 'building', lot: [3, 3], base: [102, 240, 3, 3], swBase: [105, 240, 3, 3] },
  { id: 'dk2_ruin_burned', raw: 'ruin_burned_a', sw: 'ruin_burned_b', category: 'building', lot: [4, 4], base: [147, 313, 3.4, 3.4], swBase: [144, 313, 3.4, 3.4] },
  { id: 'dk2_ruin_cottage', raw: 'ruin_cottage_a', sw: 'ruin_cottage_b', category: 'building', lot: [4, 4], base: [143, 317, 3.6, 3.55], swBase: [143, 317, 3.55, 3.6] },
  { id: 'dk2_ruin_stone', raw: 'ruin_stone_a', category: 'building', lot: [4, 5], base: [141, 267, 3.41, 4.5], mirror: 'flip', fade: false },
  // fortifications: whole-tile collision (the wall ring blocks exactly the tiles it always did)
  { id: 'dk2_wall', raw: 'wall_x', sw: 'wall_y_3', category: 'wall', lot: [3, 2], anchor: [101, 168], swAnchor: [75, 168], solid: true },
  { id: 'dk2_wall_broken', raw: 'wall_broken_x', sw: 'wall_broken_y', category: 'wall', lot: [3, 2], anchor: [101, 168], swAnchor: [75, 168], solid: true },
  { id: 'dk2_tower', raw: 'tower', category: 'wall', lot: [2, 2], anchor: [70, 237], solid: true, mirror: 'none' },
  { id: 'dk2_castle_tower', raw: 'castle_tower', category: 'wall', lot: [2, 2], anchor: [69, 268], solid: true, mirror: 'none' },
  // gatehouses: two piers and an open passage between them (tiles stay open; the piers are boxes)
  { id: 'dk2_gate', raw: 'gate_main_x', category: 'landmark', lot: [7, 2], anchor: [159, 288], groundAnchor: { x: 3.13, y: 1 }, mirror: 'none',
    // (the art is 6.56 tiles long on a 7-tile lot: set 0.15 tile to the left so its arch is centred on col 47, the avenue)
    boxes: [{ x: -0.15, y: 0.33, w: 2.65, h: 1.34 }, { x: 4.5, y: 0.33, w: 1.91, h: 1.34 }], depthBox: { x: -0.15, y: 0.33, w: 6.56, h: 1.34 } },
  // the citadel's gate runs along y: its own art (not a flip of the town gate), so its lighting is right
  { id: 'dk2_castle_gate', raw: 'gate_castle_y_4', category: 'landmark', lot: [2, 7], anchor: [159, 291], groundAnchor: { x: 1, y: 3.71 }, mirror: 'none',
    boxes: [{ x: 0.25, y: 0.52, w: 1.5, h: 1.97 }, { x: 0.25, y: 4.52, w: 1.5, h: 2.38 }], depthBox: { x: 0.25, y: 0.52, w: 1.5, h: 6.38 } },
  { id: 'dk2_fountain', raw: 'fountain', category: 'landmark', lot: [3, 3], anchor: [104, 187], solid: true, mirror: 'flip', fade: false },
];

const many = (id, raw, picks, rest) => picks.map((index, i) => ({ id: `${id}_${'abcdefgh'[i]}`, raw: `${raw}_${index}`, ...rest }));

export const PROPS = [
  ...many('dk2_dead_tree', 'dead_tree', [0, 1, 2, 3], { category: 'tree', prop: [1, 1, 0.5, 9] }),
  ...many('dk2_fir', 'fir_tree', [0, 1, 2, 3], { category: 'tree', prop: [1, 1, 0.5, 8] }),
  ...many('dk2_oak', 'oak_tree', [0, 1, 2, 3], { category: 'tree', prop: [1, 1, 0.5, 9] }),
  ...many('dk2_rock', 'rocks', [0, 2, 3, 6, 10, 12], { category: 'rock', prop: [1, 1, 'tiles', 10] }),
  ...many('dk2_fence', 'fence', [0, 3, 9, 15], { category: 'prop', prop: [2, 1, 'tiles', 15] }),
  ...many('dk2_well', 'well', [0, 2], { category: 'prop', prop: [1, 1, 'tiles', 18] }),
  ...many('dk2_stall', 'market_stall', [0, 1, 2, 3], { category: 'prop', prop: [2, 2, [2, 1.5], 27] }),
  ...many('dk2_lantern', 'street_lantern', [0, 1, 3], { category: 'decoration', prop: [1, 1, 0.3, 5], fade: false }),
  ...many('dk2_brazier', 'brazier', [0, 13], { category: 'decoration', prop: [1, 1, 0.5, 7] }),
  ...many('dk2_banner', 'banner', [1, 0], { category: 'decoration', prop: [1, 1, 0.3, 5], fade: false }),
  ...many('dk2_statue', 'knight_statue', [0, 1, 2], { category: 'prop', prop: [1, 1, 'tiles', 14] }),
  ...many('dk2_clutter', 'clutter', [0, 1, 2, 3, 5, 6, 10, 15], { category: 'prop', prop: [1, 1, 'tiles', 10] }),
  ...many('dk2_cart', 'cart', [0, 1, 2, 3], { category: 'prop', prop: [2, 2, [1.7, 1.5], 24] }),
  ...many('dk2_barricade', 'barricade', [0, 1, 2, 3], { category: 'prop', prop: [2, 1, 'tiles', 22] }),
  ...many('dk2_rubble', 'rubble', [0, 1, 2, 3], { category: 'prop', prop: [2, 2, [1.4, 1.4], 22] }),
  ...many('dk2_grave', 'gravestone', [0, 1, 3, 5, 6, 8, 13, 17], { category: 'decoration', prop: [1, 1, 0.4, 5] }),
];
