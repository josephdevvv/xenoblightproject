import { MAP_OBJECTS, type LocalBox, type MapObjectSpec } from './MapObjectCatalog';
import { specProblems } from './ObjectGeometry';
import catalog from './environmentAssets.json';

/**
 * Data-driven environment assets (the Environment Forge import pipeline). One JSON definition per asset in
 * environmentAssets.json - written by tools/import-environment-asset.mjs from a PNG (+ an optional sidecar) - is all a
 * new building, tree or prop needs: no engine change, no entry in TextureKeys / MAP_OBJECTS / the art tables.
 *
 *   source image   32 x 32 up to 512 x 512 px, any aspect ratio, drawn with nearest-neighbour filtering
 *   display size   world px, independent of the source size (default: 1:1 - an asset is never shrunk into a slot)
 *   footprint      whole tiles of the 64 x 32 grid, independent of both sizes above
 *   collision      the whole footprint, nothing, a tile mask and / or fractional boxes
 *   ground anchor  the source pixel that stands on the ground point (`groundAnchor`, default: the footprint's centre)
 *   mirroring      `flip` (the same texture, Flip X), `variant` (a dedicated directional texture) or `none`
 *   depth          the box it sorts and fades by, a bias, optional foreground / background layers
 *
 * Pure (no Phaser): the same definitions drive collision, pathfinding, rendering, the editor and the tests.
 */
export const ENVIRONMENT_ASSET_LIMITS = { minSize: 32, maxSize: 512, maxFootprint: 24 } as const;

export const ENVIRONMENT_CATEGORIES = ['building', 'landmark', 'wall', 'tree', 'rock', 'prop', 'decoration'] as const;
export type EnvironmentCategory = (typeof ENVIRONMENT_CATEGORIES)[number];

/** `flip`: the same texture drawn with Flip X; `variant`: a dedicated texture (`mirroredBy`); `none`: one direction only. */
export type MirrorMode = 'flip' | 'variant' | 'none';

export interface EnvironmentTexture {
  /** Path under public/ (e.g. assets/environment/forge/oak_tree.png). */
  path: string;
  /** Source dimensions in pixels. */
  width: number;
  height: number;
}

/**
 * One slice of an object's image with its own place in the depth order - for objects a character can be both in front
 * of and behind (an archway, a tree canopy over a trunk, an L-shaped building).
 *
 *   sorted    (default) sorts against characters by `box` (default: the object's depth box)
 *   ground    always under every character (a shadow, a floor, a painted lot)
 *   overhead  always over every character (a canopy, a roof edge, a bridge)
 */
export interface EnvironmentLayerDef {
  id: string;
  plane?: 'sorted' | 'ground' | 'overhead';
  /** The part of the source image this layer shows, in source pixels (default: the whole image). */
  crop?: { x: number; y: number; w: number; h: number };
  /**
   * Where the crop's top-left corner belongs in the object's picture, in source pixels (default: where it is cut
   * from). For an image that is a sheet: the object's picture plus extra pieces of it stored beside it - e.g. the front
   * walls of a walk-in ruin, drawn a second time in front of whoever stands inside. `anchor` is always a pixel of the
   * picture, so such a piece lands exactly on the pixels it repeats.
   */
  at?: { x: number; y: number };
  /** Its own depth box in tile offsets (sorted layers only). */
  box?: LocalBox;
  /** Fades when it hides the player (default: the asset's `depth.fade`). */
  fade?: boolean;
}

/** The art of one direction of an asset. */
export interface EnvironmentVariantDef {
  texture: EnvironmentTexture;
  /** Size it is drawn at, world px (default: the source size). */
  display?: { width: number; height: number };
  /** Ground anchor in SOURCE pixels: the pixel that stands on the asset's ground point. */
  anchor: { x: number; y: number };
  /** Visual offset from the ground point, world px (default 0, 0). Mirrored placements negate x. */
  offset?: { x: number; y: number };
  /**
   * This art shows the object in the mirrored direction: its footprint, collision, ground anchor and depth are the
   * asset's own, transposed. (A dedicated "other side" texture for an asymmetric object.)
   */
  transposed?: boolean;
  /** Mirror mode `variant`: the variant drawn (unflipped) when this one is placed mirrored. */
  mirroredBy?: string;
  layers?: EnvironmentLayerDef[];
}

export interface EnvironmentAssetDef extends EnvironmentVariantDef {
  id: string;
  category: EnvironmentCategory;
  /** Mirror compatibility (default `flip`). */
  mirror?: MirrorMode;
  /** Tile footprint (reserved ground), in the ORIGINAL orientation. */
  footprint: { w: number; h: number };
  /** Default `footprint`: every tile solid. `none`: walk-through. Or a tile mask and / or fractional boxes. */
  collision?: 'footprint' | 'none' | { mask?: string[]; boxes?: LocalBox[] };
  /** Where `anchor` stands on the ground, tile offsets from the footprint's minimum corner (default: its centre). */
  groundAnchor?: { x: number; y: number };
  depth?: {
    /** The box it sorts and fades by, tile offsets (default: the solid part of the footprint). */
    box?: LocalBox;
    /** Added to its depth, world px. */
    bias?: number;
    /** Tall enough to hide a character: fades while it does (default: taller than 96 px on screen). */
    fade?: boolean;
  };
  /** Dedicated directional variants by id (the definition itself is the variant `default`). */
  variants?: Record<string, EnvironmentVariantDef>;
}

export const DEFAULT_VARIANT = 'default';

/** A sprite taller than this (world px) fades when it hides the player, unless `depth.fade` says otherwise. */
const AUTO_FADE_HEIGHT = 96;

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isXY = (v: unknown): v is { x: number; y: number } => isObject(v) && isNumber(v.x) && isNumber(v.y);
const isBox = (v: unknown): v is LocalBox => isObject(v) && isNumber(v.x) && isNumber(v.y) && isNumber(v.w) && isNumber(v.h) && v.w > 0 && v.h > 0;

function variantProblems(raw: unknown, where: string, out: string[]): void {
  if (!isObject(raw)) {
    out.push(`${where}: not an object`);
    return;
  }
  const { minSize, maxSize } = ENVIRONMENT_ASSET_LIMITS;
  const t = raw.texture;
  if (!isObject(t) || typeof t.path !== 'string' || !t.path) out.push(`${where}: texture.path is missing`);
  else if (/^([a-z]+:)?\/\//i.test(t.path) || t.path.includes('..')) out.push(`${where}: texture.path must be a path under public/`);
  const sized = isObject(t) && Number.isInteger(t.width) && Number.isInteger(t.height);
  if (!sized) out.push(`${where}: texture.width / texture.height (source pixels) are missing`);
  else {
    const { width, height } = t as unknown as EnvironmentTexture;
    if (width < minSize || height < minSize || width > maxSize || height > maxSize) {
      out.push(`${where}: source image ${width} x ${height} is outside ${minSize} x ${minSize} .. ${maxSize} x ${maxSize}`);
    }
    if (!isXY(raw.anchor)) out.push(`${where}: anchor (source pixels) is missing`);
    // the ground anchor may sit just outside the image (art that floats), not far away
    else if (raw.anchor.x < -width || raw.anchor.x > width * 2 || raw.anchor.y < -height || raw.anchor.y > height * 2) out.push(`${where}: anchor is far outside the image`);
    for (const [i, l] of (Array.isArray(raw.layers) ? raw.layers : []).entries()) {
      const c = isObject(l) ? l.crop : undefined;
      if (c !== undefined && (!isBox(c) || c.x < 0 || c.y < 0 || c.x + c.w > width || c.y + c.h > height)) out.push(`${where}: layer ${i} crop lies outside the image`);
    }
  }
  if (raw.display !== undefined) {
    const d = raw.display;
    if (!isObject(d) || !isNumber(d.width) || !isNumber(d.height) || d.width <= 0 || d.height <= 0) out.push(`${where}: display needs a positive width and height`);
  }
  if (raw.offset !== undefined && !isXY(raw.offset)) out.push(`${where}: offset needs x and y`);
  if (raw.layers !== undefined) {
    if (!Array.isArray(raw.layers)) out.push(`${where}: layers must be a list`);
    else {
      const ids = new Set<string>();
      raw.layers.forEach((l, i) => {
        if (!isObject(l) || typeof l.id !== 'string' || !l.id) return void out.push(`${where}: layer ${i} needs an id`);
        if (ids.has(l.id)) out.push(`${where}: layer id "${l.id}" is used twice`);
        ids.add(l.id);
        if (l.plane !== undefined && !['sorted', 'ground', 'overhead'].includes(l.plane as string)) out.push(`${where}: layer "${l.id}" has an unknown plane`);
        if (l.box !== undefined && !isBox(l.box)) out.push(`${where}: layer "${l.id}" box needs x, y and a positive w, h`);
        if (l.at !== undefined && !isXY(l.at)) out.push(`${where}: layer "${l.id}" at needs x and y`);
        if (l.at !== undefined && l.crop === undefined) out.push(`${where}: layer "${l.id}" has "at" without a crop`);
      });
    }
  }
}

/** Everything wrong with a raw definition (empty = valid). */
export function environmentAssetProblems(raw: unknown): string[] {
  const out: string[] = [];
  if (!isObject(raw)) return ['not an object'];
  const id = raw.id;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(id)) out.push('id must be lower_snake_case');
  else if (id in MAP_OBJECTS) out.push(`id "${id}" is already a built-in object`);
  if (!ENVIRONMENT_CATEGORIES.includes(raw.category as EnvironmentCategory)) out.push(`category must be one of ${ENVIRONMENT_CATEGORIES.join(', ')}`);
  const mirror = raw.mirror ?? 'flip';
  if (!['flip', 'variant', 'none'].includes(mirror as string)) out.push('mirror must be flip, variant or none');
  variantProblems(raw, 'asset', out);

  const fp = raw.footprint;
  const max = ENVIRONMENT_ASSET_LIMITS.maxFootprint;
  const fpOk = isObject(fp) && Number.isInteger(fp.w) && Number.isInteger(fp.h) && (fp.w as number) >= 1 && (fp.h as number) >= 1 && (fp.w as number) <= max && (fp.h as number) <= max;
  if (!fpOk) out.push(`footprint needs whole w and h between 1 and ${max} tiles`);

  const c = raw.collision;
  if (c !== undefined && c !== 'footprint' && c !== 'none') {
    if (!isObject(c)) out.push('collision must be "footprint", "none" or { mask, boxes }');
    else {
      if (c.mask !== undefined && !(Array.isArray(c.mask) && c.mask.every((r) => typeof r === 'string'))) out.push('collision.mask must be a list of strings');
      if (c.boxes !== undefined && !(Array.isArray(c.boxes) && c.boxes.every(isBox))) out.push('collision.boxes need x, y and a positive w, h');
      if (c.mask === undefined && c.boxes === undefined) out.push('collision needs a mask or boxes');
    }
  }
  if (raw.groundAnchor !== undefined && !isXY(raw.groundAnchor)) out.push('groundAnchor needs x and y (tiles)');
  if (raw.depth !== undefined) {
    const d = raw.depth;
    if (!isObject(d)) out.push('depth must be an object');
    else {
      if (d.box !== undefined && !isBox(d.box)) out.push('depth.box needs x, y and a positive w, h');
      if (d.bias !== undefined && !isNumber(d.bias)) out.push('depth.bias must be a number');
      if (d.fade !== undefined && typeof d.fade !== 'boolean') out.push('depth.fade must be true or false');
    }
  }

  const variants = raw.variants;
  const names = new Set<string>([DEFAULT_VARIANT]);
  if (variants !== undefined) {
    if (!isObject(variants)) out.push('variants must be an object of id -> variant');
    else {
      for (const [name, v] of Object.entries(variants)) {
        if (!/^[a-z][a-z0-9_]*$/.test(name) || name === DEFAULT_VARIANT) out.push(`variant id "${name}" must be lower_snake_case and not "${DEFAULT_VARIANT}"`);
        names.add(name);
        variantProblems(v, `variant "${name}"`, out);
      }
    }
  }
  // mirror mode `variant`: every variant names its partner, and the two show opposite directions
  const all: [string, unknown][] = [[DEFAULT_VARIANT, raw], ...(isObject(variants) ? Object.entries(variants) : [])];
  for (const [name, v] of all) {
    if (!isObject(v)) continue;
    const partner = v.mirroredBy;
    if (partner !== undefined && (typeof partner !== 'string' || !names.has(partner))) out.push(`variant "${name}": mirroredBy "${String(partner)}" is not a variant of this asset`);
    if (mirror === 'variant') {
      if (typeof partner !== 'string') out.push(`variant "${name}": mirror mode "variant" needs mirroredBy`);
      else {
        const p = all.find(([n]) => n === partner)?.[1];
        if (isObject(p) && Boolean(p.transposed) === Boolean(v.transposed)) out.push(`variant "${name}" and its mirror "${partner}" must show opposite directions (transposed)`);
      }
    }
  }

  if (out.length === 0) out.push(...specProblems(environmentSpec(raw as unknown as EnvironmentAssetDef)));
  return out;
}

// ---------------------------------------------------------------------------------------------
// Definition -> gameplay data
// ---------------------------------------------------------------------------------------------

/** The art of a variant (`default` or absent = the definition itself), or undefined for an unknown id. */
export function environmentVariant(def: EnvironmentAssetDef, variant?: string): EnvironmentVariantDef | undefined {
  return !variant || variant === DEFAULT_VARIANT ? def : def.variants?.[variant];
}

export function environmentVariantIds(def: EnvironmentAssetDef): string[] {
  return [DEFAULT_VARIANT, ...Object.keys(def.variants ?? {})];
}

/** Size a variant is drawn at, world px. */
export function displaySize(v: EnvironmentVariantDef): { width: number; height: number } {
  return v.display ?? { width: v.texture.width, height: v.texture.height };
}

/** Gameplay data of an asset in its ORIGINAL orientation (the same shape built-in objects use). */
export function environmentSpec(def: EnvironmentAssetDef): MapObjectSpec {
  const c = def.collision ?? 'footprint';
  const spec: MapObjectSpec = {
    category: c === 'none' ? 'decorative' : 'blocking',
    w: def.footprint.w,
    h: def.footprint.h,
    tall: def.depth?.fade ?? displaySize(def).height > AUTO_FADE_HEIGHT,
  };
  if (typeof c === 'object') {
    if (c.mask) spec.mask = c.mask;
    if (c.boxes?.length) spec.boxes = c.boxes;
  }
  if (def.groundAnchor) spec.anchor = def.groundAnchor;
  if (def.depth?.box || def.depth?.bias) spec.depth = { ...(def.depth.box ? { box: def.depth.box } : {}), ...(def.depth.bias ? { bias: def.depth.bias } : {}) };
  return spec;
}

/** Texture key of a variant's image. One key per file: mirrored placements reuse it (Flip X). */
export function environmentTextureKey(id: string, variant?: string): string {
  return !variant || variant === DEFAULT_VARIANT ? `env_${id}` : `env_${id}@${variant}`;
}

// ---------------------------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------------------------

const registry = new Map<string, EnvironmentAssetDef>();

/** Registers (or replaces) a definition after validating it. Throws with every problem listed. */
export function registerEnvironmentAsset(raw: unknown): EnvironmentAssetDef {
  const problems = environmentAssetProblems(raw);
  if (problems.length) throw new Error(`Environment asset "${isObject(raw) ? String(raw.id) : '?'}" is invalid: ${problems.join('; ')}.`);
  const def = raw as EnvironmentAssetDef;
  registry.set(def.id, def);
  return def;
}

export function unregisterEnvironmentAsset(id: string): void {
  registry.delete(id);
}

export function environmentAsset(id: string): EnvironmentAssetDef | undefined {
  return registry.get(id);
}

export function environmentAssetIds(): string[] {
  return [...registry.keys()];
}

/** The catalog file's shape. */
export interface EnvironmentAssetCatalog {
  version: 1;
  assets: EnvironmentAssetDef[];
}

// A broken catalog entry is reported and left out (a map that places it then fails to load with "unknown object
// type", like any other bad map data) - it never stops the game from starting.
for (const asset of (catalog as unknown as EnvironmentAssetCatalog).assets) {
  try {
    registerEnvironmentAsset(asset);
  } catch (error) {
    console.error(`[environment] ${(error as Error).message}`);
  }
}
