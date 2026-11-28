import type { ObjectTextureId } from '../../assets/TextureKeys';
import type { AssetRequest } from '../../systems/AssetLoadingManager';
import { DEFAULT_VARIANT, environmentAsset, environmentAssetIds, environmentSpec, environmentTextureKey, environmentVariant, type EnvironmentAssetDef, type EnvironmentVariantDef } from './EnvironmentAssets';
import { MAP_OBJECTS, type MapObjectSpec } from './MapObjectCatalog';
import { orientSpec } from './ObjectGeometry';

/**
 * One lookup for every kind of map object: the built-in props (MAP_OBJECTS, ids in TextureKeys.objects) and the
 * data-driven environment assets (EnvironmentAssets). Resolves a placement's `type` + `variant` + `mirror` into the
 * gameplay data of exactly that instance, already oriented. Pure - MapLayout, the editor and the tests share it.
 */

/** What a placement asks for (see MapObjectPlacement). */
export interface ObjectOrientation {
  type: string;
  variant?: string;
  mirror?: boolean;
}

export interface ResolvedObject {
  /** Gameplay data in the placed orientation (footprint, mask, boxes, anchor and depth box already transposed). */
  spec: MapObjectSpec;
  /** The geometry is the original one transposed. */
  transposed: boolean;
  /** The sprite is drawn with Flip X. */
  flip: boolean;
  /** Environment assets: the definition and the variant whose texture is drawn. */
  asset?: EnvironmentAssetDef;
  variant?: string;
  art?: EnvironmentVariantDef;
}

export const isBuiltInObject = (type: string): type is ObjectTextureId => Object.prototype.hasOwnProperty.call(MAP_OBJECTS, type);

/** Every object id a map may place. */
export function objectIds(): string[] {
  return [...Object.keys(MAP_OBJECTS), ...environmentAssetIds()];
}

/** Gameplay data of a type in its ORIGINAL orientation, or undefined for an unknown id. */
export function objectSpec(type: string): MapObjectSpec | undefined {
  if (isBuiltInObject(type)) return MAP_OBJECTS[type];
  const asset = environmentAsset(type);
  return asset ? environmentSpec(asset) : undefined;
}

/** Can this type be placed mirrored (built-in props always can: Flip X)? */
export function canMirror(type: string): boolean {
  return isBuiltInObject(type) || (environmentAsset(type)?.mirror ?? 'flip') !== 'none';
}

/** The placed instance's gameplay data, or the reason the placement is invalid. */
export function resolveObject(p: ObjectOrientation): ResolvedObject | { error: string } {
  const mirror = p.mirror === true;
  if (isBuiltInObject(p.type)) {
    if (p.variant && p.variant !== DEFAULT_VARIANT) return { error: `object ${p.type} has no variant "${p.variant}"` };
    return { spec: orientSpec(MAP_OBJECTS[p.type], mirror), transposed: mirror, flip: mirror };
  }
  const asset = environmentAsset(p.type);
  if (!asset) return { error: `unknown object type "${p.type}"` };
  const chosen = environmentVariant(asset, p.variant);
  if (!chosen) return { error: `object ${p.type} has no variant "${p.variant}"` };
  const mode = asset.mirror ?? 'flip';
  if (mirror && mode === 'none') return { error: `object ${p.type} cannot be mirrored` };

  // mode `variant`: a mirrored placement draws the partner's dedicated texture, unflipped
  let name = p.variant && p.variant !== DEFAULT_VARIANT ? p.variant : DEFAULT_VARIANT;
  let art = chosen;
  let flip = mirror;
  if (mirror && mode === 'variant') {
    name = chosen.mirroredBy!;
    art = environmentVariant(asset, name)!;
    flip = false;
  }
  // the geometry follows what is seen: the drawn art's own direction, turned once more by a flip
  const transposed = Boolean(art.transposed) !== flip;
  return { spec: orientSpec(environmentSpec(asset), transposed), transposed, flip, asset, variant: name, art };
}

/**
 * Loader requests for the environment asset textures a list of placements draws (built-in props load with their own
 * map manifest entries). One request per texture file: mirrored placements share the original's.
 */
export function environmentArtAssets(placements: readonly ObjectOrientation[]): AssetRequest[] {
  const byKey = new Map<string, AssetRequest>();
  for (const p of placements) {
    const r = resolveObject(p);
    if ('error' in r || !r.asset || !r.art) continue;
    const key = environmentTextureKey(r.asset.id, r.variant);
    if (!byKey.has(key)) byKey.set(key, { key, type: 'image', url: r.art.texture.path });
  }
  return [...byKey.values()];
}
