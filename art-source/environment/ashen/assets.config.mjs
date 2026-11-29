// Ashen environment set: which generated image becomes which game asset, and how it stands on the tile grid.
export const DIR = 'assets/environment/ashen';

// Walk-in ruins (houses.mjs). base = [xb, yb, w, h] measured with grid.mjs; offset = where the base's minimum corner
// lies on the lot (chosen so every doorway is centred on a tile: the pathfinder walks tile centres); front = the two
// front walls as segments [from, to] in base tiles with their height in px - a gap between segments is a doorway.
// solid = further solid spots inside (fallen beams in the back corner: nobody stands behind them).
export const HOUSES = [
  {
    // stone house: one breach in the front-right wall
    id: 'ashen_house_stone', raw: 'house_stone_b', lot: [4, 4], base: [144, 250, 3.91, 3.88], offset: [0.045, 0.29], thickness: 0.28, backThickness: 0.3,
    front: [
      { wall: 'sw', from: 0, to: 1.4, h: 26 }, { wall: 'sw', from: 1.4, to: 2.9, h: 16 }, { wall: 'sw', from: 2.9, to: 3.91, h: 26 },
      { wall: 'se', from: 0, to: 1.9, h: [34, 24] },
      { wall: 'se', from: 2.52, to: 3.0, h: 40 }, { wall: 'se', from: 3.0, to: 3.88, h: 26 },
    ],
    solid: [{ x: 0.3, y: 0.3, w: 1.4, h: 1.0 }],
  },
  {
    // half-timbered house: a breach in each front wall
    id: 'ashen_house_timber', raw: 'house_timber_b', lot: [4, 4], base: [144, 250, 3.91, 3.88], offset: [0.145, 0.225], thickness: 0.28, backThickness: 0.3,
    front: [
      { wall: 'sw', from: 0, to: 1.99, h: 26 }, { wall: 'sw', from: 2.72, to: 3.91, h: 26 },
      { wall: 'se', from: 0, to: 1.75, h: [34, 26] }, { wall: 'se', from: 1.75, to: 1.99, h: 44 },
      { wall: 'se', from: 2.56, to: 3.0, h: 36 }, { wall: 'se', from: 3.0, to: 3.88, h: 26 },
    ],
    solid: [{ x: 0.3, y: 0.3, w: 1.4, h: 1.0 }],
  },
  {
    // stone hall with a fireplace: a breach in each front wall
    id: 'ashen_house_hall', raw: 'house_hall_b', lot: [4, 4], base: [144, 250, 3.91, 3.88], offset: [0.38, 0.28], thickness: 0.28, backThickness: 0.3,
    front: [
      { wall: 'sw', from: 0, to: 1.76, h: 26 }, { wall: 'sw', from: 2.48, to: 3.91, h: 26 },
      { wall: 'se', from: 0, to: 1.7, h: [34, 26] }, { wall: 'se', from: 1.7, to: 1.93, h: 44 },
      { wall: 'se', from: 2.51, to: 3.0, h: 36 }, { wall: 'se', from: 3.0, to: 3.88, h: 26 },
    ],
    solid: [{ x: 0.3, y: 0.3, w: 1.4, h: 1.0 }, { x: 2.3, y: 0.3, w: 1.0, h: 0.5 }],
  },
  {
    // small cottage: one wide breach in the front-left wall
    id: 'ashen_house_small', raw: 'house_small_b', lot: [3, 3], base: [114, 214, 3.06, 2.91], offset: [-0.04, 0.045], thickness: 0.28, backThickness: 0.3,
    front: [
      { wall: 'sw', from: 0, to: 1.0, h: [30, 20] }, { wall: 'sw', from: 2.08, to: 3.06, h: 22 },
      { wall: 'se', from: 0, to: 2.91, h: [30, 20] },
    ],
    solid: [{ x: 0.3, y: 0.3, w: 1.1, h: 0.8 }],
  },
  {
    // the ruined chapel (landmark): the collapsed portal in its short front wall is the way in, a breach in the long
    // front-right wall a second one. The tall piece of that wall beside the altar stays part of the picture: the floor
    // behind it is closed off (the altar and its corner), so nobody ever stands behind it.
    id: 'ashen_chapel', raw: 'chapel_b', category: 'landmark', lot: [5, 9], base: [183, 387, 4.94, 7.97], offset: [-0.24, 0.315], thickness: 0.3, backThickness: 0.35,
    front: [
      { wall: 'sw', from: 0, to: 0.9, h: 62 }, { wall: 'sw', from: 1.2, to: 2.15, h: 36 }, { wall: 'sw', from: 3.33, to: 4.94, h: 32 },
      { wall: 'se', from: 2.47, to: 3.56, h: [70, 30] }, { wall: 'se', from: 4.81, to: 7.97, h: 28 },
    ],
    solid: [{ x: 1.3, y: 0.3, w: 2.0, h: 0.9 }, { x: 3.3, y: 0.3, w: 1.34, h: 2.2 }, { x: 4.64, y: 0, w: 0.3, h: 2.47 }],
  },
];

// Sealed ruins: nothing walkable inside. base as above; the collision box is exactly the base, centred on the lot.
export const BUILDINGS = [
  { id: 'ashen_ruin_collapsed', raw: 'collapsed_house_b', category: 'building', lot: [4, 4], base: [111, 201, 3.47, 3.5] },
  { id: 'ashen_ruin_hall', raw: 'collapsed_hall_a', category: 'building', lot: [4, 4], base: [129, 225, 3.94, 3.84] },
  // landmarks: whole-tile collision (they stand where the old ones stood)
  { id: 'ashen_monument', raw: 'monument_b', category: 'landmark', lot: [3, 3], base: [112, 222, 3.4, 3.4], solid: true, fade: false },
  { id: 'ashen_bell_tower', raw: 'bell_tower', category: 'landmark', lot: [2, 2], base: [80, 250, 1.8, 1.8], solid: true },
];

// Ruined walls. The art runs along +y (from the lower left to the upper right of the picture); a placement with
// `mirror` runs along +x. A wall stands ON A TILE EDGE - the minimum-x edge of its lot - like the wall runs it
// replaces: its thin collision box straddles that edge and the lot's tiles stay walkable. `len` = lot length in tiles.
export const WALLS = [
  { id: 'ashen_wall_low_a', raw: 'wall_low_0', len: 4 },
  { id: 'ashen_wall_low_b', raw: 'wall_low_1', len: 4 },
  { id: 'ashen_wall_low_c', raw: 'wall_low_3', len: 4 },
  { id: 'ashen_wall_low_d', raw: 'wall_low_2', len: 3 },
  { id: 'ashen_wall_mid_a', raw: 'wall_mid_1', len: 2 },
  { id: 'ashen_wall_mid_b', raw: 'wall_mid_2', len: 2 },
  { id: 'ashen_wall_mid_c', raw: 'wall_mid_3', len: 2 },
  // a one-tile stub (its rubble reaches a little past the tile; only the tile's edge collides)
  { id: 'ashen_wall_stub', raw: 'wall_mid_0', len: 1 },
  ...[0, 1, 2, 3].map((n, i) => ({ id: `ashen_wall_tall_${'abcd'[i]}`, raw: `wall_tall_${n}`, len: 3, tall: true })),
  // walk-through arches on a three-tile lot: the two piers collide, the middle tile is the way through
  ...[1, 0, 2].map((n, i) => ({ id: `ashen_arch_${'abc'[i]}`, raw: `arch_${n}`, len: 3, arch: true, tall: true })),
];

const many = (id, raw, picks, rest) => picks.map((index, i) => ({ id: `${id}_${'abcdefghijkl'[i]}`, raw: `${raw}_${index}`, ...rest }));

// Props: prop = [lotW, lotH, collision, lift] - anchor = the art's bottom-centre, `lift` px above its lowest pixel;
// collision 'tiles' (every lot tile), 'none', a number (a centred square box of that many tiles) or [w, h].
export const PROPS = [
  ...many('ashen_dead_tree', 'dead_tree', [0, 1, 2, 3], { category: 'tree', prop: [1, 1, 'tiles', 8] }),
  ...many('ashen_burnt_tree', 'burnt_tree', [0, 1, 2, 3], { category: 'tree', prop: [1, 1, 'tiles', 9] }),
  ...many('ashen_rock', 'rock', [0, 1, 3, 5, 9, 13], { category: 'rock', prop: [1, 1, 'tiles', 9] }),
  ...many('ashen_rubble', 'rubble', [0, 2, 5, 10, 13], { category: 'prop', prop: [1, 1, 'tiles', 9] }),
  ...many('ashen_beams', 'rubble', [1, 6, 14, 15], { category: 'prop', prop: [1, 1, 'tiles', 9] }),
  ...many('ashen_rubble_mound', 'rubble_mound', [0, 1, 2, 3], { category: 'prop', prop: [2, 2, 'tiles', 22] }),
  ...many('ashen_supplies', 'supplies', [15, 10, 7, 12, 4, 8, 0, 5], { category: 'prop', prop: [1, 1, 'tiles', 9] }),
  ...many('ashen_furniture', 'furniture', [0, 12, 3, 2, 6, 5, 4, 1], { category: 'prop', prop: [1, 1, 'tiles', 9] }),
  ...many('ashen_cart', 'cart', [0, 1, 2, 3], { category: 'prop', prop: [1, 2, 'tiles', 18] }),
  ...many('ashen_fence', 'fence', [0, 2, 4, 8, 3, 11], { category: 'prop', prop: [1, 1, 'tiles', 10] }),
  ...many('ashen_sign', 'sign', [0, 1, 3, 7, 9, 13], { category: 'decoration', prop: [1, 1, 0.4, 4] }),
  ...many('ashen_grave', 'grave', [0, 1, 4, 5, 6, 8, 16, 17], { category: 'decoration', prop: [1, 1, 'tiles', 6] }),
  ...many('ashen_brazier', 'brazier', [1, 3, 6, 7], { category: 'decoration', prop: [1, 1, 'tiles', 8] }),
  ...many('ashen_pillar', 'pillar', [0, 1, 2, 3], { category: 'prop', prop: [1, 1, 'tiles', 10] }),
  ...many('ashen_statue', 'statue', [0, 1, 2, 3], { category: 'prop', prop: [1, 1, 'tiles', 10] }),
  ...many('ashen_fallen_column', 'fallen_column', [0, 1, 2, 3], { category: 'prop', prop: [1, 2, 'tiles', 18] }),
  ...many('ashen_shrine', 'shrine_b', [0, 1, 2, 3], { category: 'landmark', prop: [1, 1, 'tiles', 9] }),
  ...many('ashen_well', 'well', [0, 1, 2, 3], { category: 'prop', prop: [1, 1, 'tiles', 14] }),
  ...many('ashen_gate_pier', 'gate_pier', [0, 1, 2, 3], { category: 'wall', prop: [1, 1, 'tiles', 10] }),
  ...many('ashen_tower_stump', 'gate_tower', [1, 3], { category: 'wall', prop: [1, 1, 'tiles', 10] }),
  // ashland decor: flat, never blocks
  ...many('ashen_decor', 'clutter', [0, 15, 24, 1, 11, 2, 17, 3, 13, 18, 4, 14], { category: 'decoration', prop: [1, 1, 'none', 14], fade: false }),
];

/** The enterable houses, for the map helpers and the tests. */
export const ENTERABLE = HOUSES.map((h) => h.id);
