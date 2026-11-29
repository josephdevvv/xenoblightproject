import type { MapObjectPlacement } from '../MapData';
import { displaySize, ENVIRONMENT_ASSET_LIMITS, type EnvironmentAssetDef, type EnvironmentCategory } from '../objects/EnvironmentAssets';
import type { LocalBox } from '../objects/MapObjectCatalog';
import { assetIdFromFile, importDefinition } from '../objects/EnvironmentImport';
import { compactPlacement } from '../objects/MapObjectData';
import { MASK_OPEN, MASK_SOLID } from '../objects/ObjectGeometry';

/**
 * The map object editor's state changes, kept pure so they are unit-tested: what the brush places, and every edit of
 * an environment asset's definition (footprint, collision mask, anchors, display size, depth). The Phaser / DOM half
 * (MapObjectEditor) only shows this state and forwards clicks.
 */

/** What the next click places. */
export interface EditorBrush {
  type: string;
  mirror: boolean;
  variant: string | undefined;
  offsetX: number;
  offsetY: number;
  scale: number;
}

export const DEFAULT_BRUSH: Omit<EditorBrush, 'type'> = { mirror: false, variant: undefined, offsetX: 0, offsetY: 0, scale: 1 };

/** The brush at a tile, as map data (defaults left out - see MapObjectData.compactPlacement). */
export function brushPlacement(brush: EditorBrush, col: number, row: number): MapObjectPlacement {
  return compactPlacement({ type: brush.type, col, row, mirror: brush.mirror, variant: brush.variant, offsetX: brush.offsetX, offsetY: brush.offsetY, scale: brush.scale });
}

/** The footprint of a brush as placed: a mirrored object's is transposed. */
export function placedFootprint(footprint: { w: number; h: number }, transposed: boolean): { w: number; h: number } {
  return transposed ? { w: footprint.h, h: footprint.w } : footprint;
}

// ---------------------------------------------------------------------------------------------
// Definition edits (all return a new definition; the caller validates and registers it)
// ---------------------------------------------------------------------------------------------

/** The asset's collision as a tile mask (h rows of w characters), whatever form the definition holds it in. */
export function collisionMask(def: EnvironmentAssetDef): string[] {
  const { w, h } = def.footprint;
  const c = def.collision ?? 'footprint';
  if (typeof c === 'object' && c.mask) return c.mask.map((row) => row.padEnd(w, MASK_OPEN).slice(0, w));
  // boxes only, or nothing: no whole tile is solid
  const fill = c === 'footprint' ? MASK_SOLID : MASK_OPEN;
  return Array.from({ length: h }, () => fill.repeat(w));
}

/** Writes a mask back in its simplest form: all solid = `footprint`, nothing solid and no boxes = `none`. */
export function withCollisionMask(def: EnvironmentAssetDef, mask: string[]): EnvironmentAssetDef {
  const boxes = typeof def.collision === 'object' ? def.collision.boxes : undefined;
  const flat = mask.join('');
  const out = { ...def };
  if (boxes?.length) out.collision = { mask, boxes };
  else if (!flat.includes(MASK_OPEN)) delete out.collision;
  else if (!flat.includes(MASK_SOLID)) out.collision = 'none';
  else out.collision = { mask };
  return out;
}

/** Toggles one tile of the collision mask (x = col offset, y = row offset, original orientation). */
export function toggleMaskTile(def: EnvironmentAssetDef, x: number, y: number): EnvironmentAssetDef {
  const mask = collisionMask(def);
  if (y < 0 || y >= mask.length || x < 0 || x >= mask[y].length) return def;
  const row = mask[y];
  mask[y] = row.slice(0, x) + (row[x] === MASK_SOLID ? MASK_OPEN : MASK_SOLID) + row.slice(x + 1);
  return withCollisionMask(def, mask);
}

/** A new footprint: the mask keeps what it had where the two overlap, new tiles are solid. */
export function resizeFootprint(def: EnvironmentAssetDef, w: number, h: number): EnvironmentAssetDef {
  const max = ENVIRONMENT_ASSET_LIMITS.maxFootprint;
  const nw = Math.max(1, Math.min(max, Math.round(w)));
  const nh = Math.max(1, Math.min(max, Math.round(h)));
  const old = collisionMask(def);
  const mask = Array.from({ length: nh }, (_, y) => Array.from({ length: nw }, (_, x) => old[y]?.[x] ?? MASK_SOLID).join(''));
  return withCollisionMask({ ...def, footprint: { w: nw, h: nh } }, mask);
}

/** Display size as a scale of the source image (both axes): 1 = pixel for pixel. */
export function withDisplayScale(def: EnvironmentAssetDef, scale: number): EnvironmentAssetDef {
  const out = { ...def };
  if (!(scale > 0) || scale === 1) delete out.display;
  else out.display = { width: Math.round(def.texture.width * scale), height: Math.round(def.texture.height * scale) };
  return out;
}

export function displayScale(def: EnvironmentAssetDef): number {
  return displaySize(def).width / def.texture.width;
}

export function withDepthBox(def: EnvironmentAssetDef, box: LocalBox | null): EnvironmentAssetDef {
  const depth = { ...def.depth };
  if (box) depth.box = box;
  else delete depth.box;
  const out = { ...def };
  if (Object.keys(depth).length) out.depth = depth;
  else delete out.depth;
  return out;
}

/**
 * A first definition for a new image (a PixelLab / Environment Forge export dropped into the editor, or the import
 * tool's default): a square footprint as wide as the image's base, every tile solid, the ground anchor on the
 * footprint's centre - half a footprint's height above the image's bottom edge.
 */
export function draftFromImage(id: string, path: string, width: number, height: number, category: EnvironmentCategory = 'prop'): EnvironmentAssetDef {
  // the import tool's own defaults, so a draft made here and one made by the tool agree
  const { def } = importDefinition({ fileName: path.split('/').pop() ?? path, width, height }, { id, category });
  return { ...def, texture: { path, width, height } };
}

/** A file name as an asset id: lower_snake_case, starting with a letter (the import tool's rule). */
export const assetIdFromFileName = assetIdFromFile;

// ---------------------------------------------------------------------------------------------
// Asset preview (the square picture beside the asset list)
// ---------------------------------------------------------------------------------------------

/** Clear space kept around the picture inside the preview square, px. */
export const PREVIEW_PADDING = 8;

/**
 * Where a w x h picture is drawn in a `size` x `size` square: whole, centred, its aspect ratio kept. A picture smaller
 * than the square is enlarged by a whole number of times (every pixel stays a clean square); a larger one is fitted.
 */
export function previewFit(w: number, h: number, size: number, padding = PREVIEW_PADDING): { x: number; y: number; width: number; height: number; scale: number } {
  const room = size - padding * 2;
  let scale = Math.min(room / w, room / h);
  if (scale >= 1) scale = Math.floor(scale);
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  return { x: Math.floor((size - width) / 2), y: Math.floor((size - height) / 2), width, height, scale };
}

/**
 * The part of an asset's image that is its picture, source px - null when that is the whole image. An image may be a
 * sheet: the picture plus pieces of it kept beside it (layers placed with `at`, e.g. the front walls of a walk-in
 * ruin); the picture is then what the layers cut from where they are drawn cover together.
 */
export function previewPicture(def: EnvironmentAssetDef): { x: number; y: number; w: number; h: number } | null {
  const layers = def.layers ?? [];
  if (!layers.some((l) => l.at)) return null;
  const own = layers.filter((l) => l.crop && !l.at).map((l) => l.crop!);
  if (!own.length) return null;
  const x0 = Math.min(...own.map((c) => c.x));
  const y0 = Math.min(...own.map((c) => c.y));
  return { x: x0, y: y0, w: Math.max(...own.map((c) => c.x + c.w)) - x0, h: Math.max(...own.map((c) => c.y + c.h)) - y0 };
}
