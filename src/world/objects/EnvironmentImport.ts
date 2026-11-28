import { ENVIRONMENT_ASSET_LIMITS, environmentAssetProblems, type EnvironmentAssetCatalog, type EnvironmentAssetDef, type EnvironmentCategory } from './EnvironmentAssets';

/**
 * Environment asset import (pure half of tools/import-environment-asset.mjs): an image's measurements + the options
 * given on the command line + an optional sidecar definition -> one validated catalog entry.
 *
 * The sidecar is the hand-over format for generated art (a PixelLab / Environment Forge export): a JSON file next to
 * the PNG holding any part of an EnvironmentAssetDef. What it states wins; what it leaves out is measured or defaulted:
 *
 *   footprint     a square as wide as the art's base (opaque width / 64, at least 1 tile)
 *   anchor        the centre of the opaque pixels, half a footprint above their bottom edge - the footprint's centre
 *                 when the art fills its base diamond
 *   display       the source size (1:1; never shrunk)
 *   collision     the whole footprint
 *   mirror        flip
 *
 * The source dimensions always come from the file itself; a sidecar that states others is refused.
 */
export interface ImportImage {
  /** File name of the PNG (kept as the texture's file name). */
  fileName: string;
  width: number;
  height: number;
  /** Bounds of the non-transparent pixels (right / bottom exclusive), when the file could be measured. */
  opaque?: { left: number; top: number; right: number; bottom: number };
}

export interface ImportOptions {
  id?: string;
  category?: EnvironmentCategory;
  footprint?: { w: number; h: number };
  anchor?: { x: number; y: number };
  display?: { width: number; height: number };
  mirror?: EnvironmentAssetDef['mirror'];
  collision?: EnvironmentAssetDef['collision'];
  /** Folder under public/ the texture is copied to (default assets/environment/forge). */
  directory?: string;
  /** Any part of a definition (the generator's export); wins over measured defaults, loses to explicit options. */
  sidecar?: Partial<EnvironmentAssetDef>;
}

export const DEFAULT_IMPORT_DIRECTORY = 'assets/environment/forge';

export function assetIdFromFile(fileName: string): string {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return /^[a-z]/.test(base) ? base : `asset_${base || 'new'}`;
}

export interface ImportResult {
  def: EnvironmentAssetDef;
  /** Why it cannot be imported (empty = valid). */
  problems: string[];
  /** What was measured or defaulted (shown to whoever runs the import). */
  notes: string[];
}

export function importDefinition(image: ImportImage, options: ImportOptions = {}): ImportResult {
  const side = options.sidecar ?? {};
  const notes: string[] = [];
  const problems: string[] = [];
  const { width, height } = image;
  const opaque = image.opaque ?? { left: 0, top: 0, right: width, bottom: height };
  if (!image.opaque) notes.push('opaque bounds not measured (unsupported PNG type): the whole image is used');

  if (side.texture && (side.texture.width !== width || side.texture.height !== height)) {
    problems.push(`sidecar says ${side.texture.width} x ${side.texture.height} but the file is ${width} x ${height}`);
  }

  let footprint = options.footprint ?? side.footprint;
  if (!footprint) {
    const tiles = Math.max(1, Math.min(ENVIRONMENT_ASSET_LIMITS.maxFootprint, Math.round((opaque.right - opaque.left) / 64)));
    footprint = { w: tiles, h: tiles };
    notes.push(`footprint defaulted to ${tiles} x ${tiles} from the art's width - set --footprint for anything else`);
  }
  let anchor = options.anchor ?? side.anchor;
  if (!anchor) {
    anchor = { x: Math.round((opaque.left + opaque.right) / 2 - (footprint.w - footprint.h) * 16), y: Math.round(opaque.bottom - (footprint.w + footprint.h) * 8) };
    notes.push(`anchor defaulted to (${anchor.x}, ${anchor.y}): the footprint's centre under the art's base - check it in the editor`);
  }
  const directory = (options.directory ?? DEFAULT_IMPORT_DIRECTORY).replace(/^\/+|\/+$/g, '');
  const def: EnvironmentAssetDef = {
    ...side,
    id: options.id ?? side.id ?? assetIdFromFile(image.fileName),
    category: options.category ?? side.category ?? 'prop',
    texture: { path: side.texture?.path ?? `${directory}/${image.fileName}`, width, height },
    anchor,
    footprint,
  };
  const display = options.display ?? side.display;
  if (display) def.display = display;
  const mirror = options.mirror ?? side.mirror;
  if (mirror && mirror !== 'flip') def.mirror = mirror;
  else delete def.mirror;
  const collision = options.collision ?? side.collision;
  if (collision && collision !== 'footprint') def.collision = collision;
  else delete def.collision;

  problems.push(...environmentAssetProblems(def));
  return { def, problems, notes };
}

/** The catalog with a definition added or replaced, entries sorted by id (stable diffs). */
export function upsertCatalog(catalog: EnvironmentAssetCatalog, def: EnvironmentAssetDef): EnvironmentAssetCatalog {
  const assets = [...catalog.assets.filter((a) => a.id !== def.id), def].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { version: 1, assets };
}

/** Texture files a definition needs under public/ (its own and its variants'). */
export function definitionTextures(def: EnvironmentAssetDef): { variant: string; path: string; width: number; height: number }[] {
  return [{ variant: 'default', ...def.texture }, ...Object.entries(def.variants ?? {}).map(([variant, v]) => ({ variant, ...v.texture }))];
}

export { environmentAssetProblems };
