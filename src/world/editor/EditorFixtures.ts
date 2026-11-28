import type { EnvironmentAssetDef } from '../objects/EnvironmentAssets';

/**
 * PLACEHOLDER environment assets for the map object editor and the tests - never part of the game's catalog and never
 * shipped art. They exist so every feature of the object system can be exercised without real art: a 32 x 32 prop, a
 * non-square tree with a foreground canopy layer, an asymmetric L-shaped house with a tile collision mask, a 512 x 512
 * keep, and a signpost with a dedicated texture for its mirrored direction.
 *
 * Each is an isometric box (or two) painted pixel by pixel - hard edges, no anti-aliasing - with a door on its +x face,
 * so a mirrored instance is plain to see. Pure: `paintFixture` fills an RGBA buffer; the editor turns it into a texture.
 */
export const FIXTURE_PATH = 'dev/fixtures/';

interface Prism {
  /** Tile rectangle inside the footprint. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Height above the ground, px (the base may float: `z0`). */
  height: number;
  z0?: number;
  /** Roof colour; the faces are darker shades of it. */
  color: number;
  /** A door on the +x face (the asymmetric mark). */
  door?: boolean;
}

interface FixturePaint {
  prisms: Prism[];
}

const PAINT: Record<string, FixturePaint> = {
  fixture_crate_32: { prisms: [{ x0: 0.3, y0: 0.3, x1: 0.7, y1: 0.7, height: 14, color: 0xb08a4a, door: true }] },
  fixture_tree_96x160: {
    prisms: [
      { x0: 0.38, y0: 0.38, x1: 0.62, y1: 0.62, height: 70, color: 0x6b4a2e },
      { x0: -0.2, y0: -0.2, x1: 1.2, y1: 1.2, height: 44, z0: 60, color: 0x3f7a3a },
    ],
  },
  // an L: a long wing along x at the back (rows 0-1) and a short wing down the +y side (cols 0-1)
  fixture_house_l_256: {
    prisms: [
      { x0: 0, y0: 0, x1: 4, y1: 2, height: 70, color: 0xa85a4a, door: true },
      { x0: 0, y0: 2, x1: 2, y1: 3, height: 46, color: 0x8a6a5a },
    ],
  },
  fixture_keep_512: {
    prisms: [
      { x0: 0, y0: 0, x1: 6, y1: 6, height: 190, color: 0x8c8c96, door: true },
      { x0: 1.5, y0: 1.5, x1: 4.5, y1: 4.5, height: 110, z0: 190, color: 0xa6a6b2 },
    ],
  },
  fixture_signpost: { prisms: [{ x0: 0.42, y0: 0.42, x1: 0.58, y1: 0.58, height: 40, color: 0x7a5a3a }, { x0: 0.42, y0: 0.3, x1: 1.5, y1: 0.7, height: 12, z0: 28, color: 0xd8c070 }] },
  // the dedicated "other direction" art: its board runs along +y instead (drawn, not flipped) and is red
  'fixture_signpost@sw': { prisms: [{ x0: 0.42, y0: 0.42, x1: 0.58, y1: 0.58, height: 40, color: 0x7a5a3a }, { x0: 0.3, y0: 0.42, x1: 0.7, y1: 1.5, height: 12, z0: 28, color: 0xd06050 }] },
};

export const EDITOR_FIXTURES: readonly EnvironmentAssetDef[] = [
  {
    id: 'fixture_crate_32',
    category: 'prop',
    texture: { path: `${FIXTURE_PATH}fixture_crate_32.png`, width: 32, height: 32 },
    anchor: { x: 16, y: 22 },
    footprint: { w: 1, h: 1 },
  },
  {
    id: 'fixture_tree_96x160',
    category: 'tree',
    texture: { path: `${FIXTURE_PATH}fixture_tree_96x160.png`, width: 96, height: 160 },
    anchor: { x: 48, y: 136 },
    footprint: { w: 1, h: 1 },
    // only the trunk collides; the canopy hangs over everyone
    collision: { boxes: [{ x: 0.3, y: 0.3, w: 0.4, h: 0.4 }] },
    depth: { fade: false },
    layers: [
      { id: 'trunk', crop: { x: 0, y: 99, w: 96, h: 61 } },
      { id: 'canopy', plane: 'overhead', crop: { x: 0, y: 0, w: 96, h: 99 } },
    ],
  },
  {
    id: 'fixture_house_l_256',
    category: 'building',
    texture: { path: `${FIXTURE_PATH}fixture_house_l_256.png`, width: 256, height: 224 },
    anchor: { x: 144, y: 136 },
    footprint: { w: 4, h: 3 },
    collision: { mask: ['####', '####', '##..'] },
    depth: { fade: true },
  },
  {
    id: 'fixture_keep_512',
    category: 'landmark',
    texture: { path: `${FIXTURE_PATH}fixture_keep_512.png`, width: 512, height: 512 },
    anchor: { x: 256, y: 404 },
    footprint: { w: 6, h: 6 },
    depth: { fade: true },
  },
  {
    id: 'fixture_signpost',
    category: 'prop',
    mirror: 'variant',
    texture: { path: `${FIXTURE_PATH}fixture_signpost.png`, width: 96, height: 96 },
    anchor: { x: 48, y: 70 },
    footprint: { w: 2, h: 1 },
    groundAnchor: { x: 0.5, y: 0.5 },
    collision: { mask: ['#.'] },
    mirroredBy: 'sw',
    variants: {
      sw: { texture: { path: `${FIXTURE_PATH}fixture_signpost_sw.png`, width: 96, height: 96 }, anchor: { x: 48, y: 70 }, transposed: true, mirroredBy: 'default' },
    },
  },
];

const shade = (color: number, k: number): number => {
  const r = Math.round(((color >> 16) & 255) * k);
  const g = Math.round(((color >> 8) & 255) * k);
  const b = Math.round((color & 255) * k);
  return (r << 16) | (g << 8) | b;
};

const OUTLINE = 0x1a1a22;
const DOOR = 0x2e2018;

/**
 * Paints a fixture's placeholder image into `rgba` (width * height * 4, transparent to start with). `key` is the asset
 * id, or `id@variant`. The asset's ground anchor is the footprint's ground point, so the art lines up with its tiles.
 */
export function paintFixture(key: string, def: EnvironmentAssetDef, rgba: Uint8ClampedArray): void {
  const paint = PAINT[key];
  const variant = key.includes('@') ? def.variants?.[key.split('@')[1]] : def;
  if (!paint || !variant) return;
  const { width, height } = variant.texture;
  const ga = def.groundAnchor ?? { x: def.footprint.w / 2, y: def.footprint.h / 2 };
  // a transposed variant is painted in its own (transposed) tile space
  const anchor = variant.transposed ? { x: ga.y, y: ga.x } : ga;
  const color = new Int32Array(width * height).fill(-1);
  // tile (x, y, z) -> pixel row
  const sy = (x: number, y: number, z: number): number => variant.anchor.y + (x - anchor.x + (y - anchor.y)) * 16 - z;

  // back to front: a box wholly on the far side of another (along x or y) is painted first, a higher one last
  const behind = (a: Prism, b: Prism): boolean => a.y1 <= b.y0 || a.x1 <= b.x0;
  const order = [...paint.prisms].sort((a, b) => (behind(a, b) ? -1 : behind(b, a) ? 1 : (a.z0 ?? 0) - (b.z0 ?? 0)));
  for (const p of order) {
    const z0 = p.z0 ?? 0;
    const top = z0 + p.height;
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const cx = px + 0.5;
        const cy = py + 0.5;
        // on the roof plane (z = top)?
        const a = (cx - variant.anchor.x) / 32; // (x - ax) - (y - ay)
        const b = (cy - variant.anchor.y + top) / 16; // (x - ax) + (y - ay)
        const rx = (a + b) / 2 + anchor.x;
        const ry = (b - a) / 2 + anchor.y;
        if (rx >= p.x0 && rx <= p.x1 && ry >= p.y0 && ry <= p.y1) {
          color[py * width + px] = p.color;
          continue;
        }
        // on the +y face (y = y1)?
        const fx = a + (p.y1 - anchor.y) + anchor.x;
        const fz = sy(fx, p.y1, 0) - cy;
        if (fx >= p.x0 && fx <= p.x1 && fz >= z0 && fz <= top) {
          color[py * width + px] = shade(p.color, 0.78);
          continue;
        }
        // on the +x face (x = x1)?
        const gy = p.x1 - anchor.x - a + anchor.y;
        const gz = sy(p.x1, gy, 0) - cy;
        if (gy >= p.y0 && gy <= p.y1 && gz >= z0 && gz <= top) {
          const span = p.y1 - p.y0;
          const inDoor = p.door && gy > p.y0 + span * 0.3 && gy < p.y0 + span * 0.3 + Math.min(0.6, span * 0.35) && gz - z0 < Math.min(44, p.height * 0.6);
          color[py * width + px] = inDoor ? DOOR : shade(p.color, 0.58);
        }
      }
    }
  }
  // a 1-px dark outline wherever paint meets nothing
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let c = color[py * width + px];
      if (c < 0) continue;
      const edge = px === 0 || py === 0 || px === width - 1 || py === height - 1 || color[py * width + px - 1] < 0 || color[py * width + px + 1] < 0 || color[(py - 1) * width + px] < 0 || color[(py + 1) * width + px] < 0;
      if (edge) c = OUTLINE;
      const i = (py * width + px) * 4;
      rgba[i] = (c >> 16) & 255;
      rgba[i + 1] = (c >> 8) & 255;
      rgba[i + 2] = c & 255;
      rgba[i + 3] = 255;
    }
  }
}

/** Texture keys the fixtures need painted: [key in PAINT, texture key suffix]. */
export function fixturePaintKeys(def: EnvironmentAssetDef): string[] {
  return [def.id, ...Object.keys(def.variants ?? {}).map((v) => `${def.id}@${v}`)];
}
