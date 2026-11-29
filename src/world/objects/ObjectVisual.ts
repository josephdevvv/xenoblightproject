import { displaySize, environmentTextureKey, type EnvironmentVariantDef } from './EnvironmentAssets';
import type { LocalBox } from './MapObjectCatalog';
import { mirrorBox } from './ObjectGeometry';

/**
 * How one placed object is drawn (pure: the numbers only - IsometricMap turns them into Phaser images).
 *
 * The source image, the size it is drawn at and the tiles it occupies are three independent things:
 *   - `width` / `height`   source pixels (any size, any aspect ratio)
 *   - `scaleX` / `scaleY`  display size / source size (default 1: a large image is never shrunk to fit a slot)
 *   - the footprint        lives in the gameplay spec (MapObjectSpec), never derived from the image
 * The ground anchor (a source pixel) is the sprite's origin, so scaling and mirroring both happen about the point the
 * object stands on.
 */
export interface ObjectArt {
  key: string;
  /** Source dimensions the anchor and crops are measured in. */
  width: number;
  height: number;
  /** Ground anchor in the image AS DRAWN (art with a baked `flipX` gives it already mirrored - the legacy wall ids). */
  anchorX: number;
  anchorY: number;
  /** The art itself is drawn mirrored (legacy ids that are another object's texture flipped). */
  flipX?: boolean;
  scaleX?: number;
  scaleY?: number;
  /** Visual offset from the ground point, world px. */
  offsetX?: number;
  offsetY?: number;
  layers?: readonly ArtLayer[];
}

export type LayerPlane = 'sorted' | 'ground' | 'overhead';

export interface ArtLayer {
  id: string;
  plane?: LayerPlane;
  /** Part of the source image, source px (default: all of it). */
  crop?: { x: number; y: number; w: number; h: number };
  /** Where the crop's top-left corner belongs in the object's picture, source px (default: where it is cut from). */
  at?: { x: number; y: number };
  /** Its own depth box, tile offsets in the art's unflipped orientation. */
  box?: LocalBox;
  fade?: boolean;
}

/** What a placement adds on top of its art. */
export interface VisualPlacement {
  /** Drawn with Flip X (ResolvedObject.flip). */
  flip?: boolean;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
}

export interface VisualLayer {
  id: string;
  plane: LayerPlane;
  /** Sub-frame of the texture (source px), absent = the whole image. */
  crop?: { x: number; y: number; w: number; h: number };
  /** Sprite origin (fraction of the layer's own frame; may lie outside 0..1 for a slice that does not hold the anchor). */
  originX: number;
  originY: number;
  /** Depth box in tile offsets, already oriented. */
  box?: LocalBox;
  fade?: boolean;
}

export interface ObjectVisual {
  key: string;
  flipX: boolean;
  scaleX: number;
  scaleY: number;
  /** Offset of the sprite from the object's ground point, world px. */
  offsetX: number;
  offsetY: number;
  /** At least one (the whole image when the art has no layers). */
  layers: VisualLayer[];
}

/**
 * Art + placement -> the sprite's flip, origin, scale and offset.
 *
 * Phaser mirrors an image inside its own rectangle, so the source anchor pixel `a` of a `w`-wide frame ends up at
 * `w - a`: a flipped sprite's origin is the mirrored anchor, which keeps the same ground pixel on the same ground
 * point. The asset's own visual offset is mirrored with it; the instance's offset is what the author saw and is kept.
 */
export function resolveVisual(art: ObjectArt, p: VisualPlacement = {}): ObjectVisual {
  const flip = p.flip === true;
  const drawnFlipped = Boolean(art.flipX) !== flip;
  // the anchor in SOURCE pixels (art.anchorX is given as drawn)
  const sourceX = art.flipX ? art.width - art.anchorX : art.anchorX;
  const scale = p.scale ?? 1;
  const layers: VisualLayer[] = (art.layers?.length ? art.layers : [{ id: 'main' } as ArtLayer]).map((l) => {
    const c = l.crop ?? { x: 0, y: 0, w: art.width, h: art.height };
    // a slice kept elsewhere in the image (a sheet: the picture + extra pieces of it) is drawn where it belongs
    const at = l.at ?? c;
    const inFrame = sourceX - at.x;
    return {
      id: l.id,
      plane: l.plane ?? 'sorted',
      ...(l.crop ? { crop: l.crop } : {}),
      originX: (drawnFlipped ? c.w - inFrame : inFrame) / c.w,
      originY: (art.anchorY - at.y) / c.h,
      ...(l.box ? { box: flip ? mirrorBox(l.box) : l.box } : {}),
      ...(l.fade !== undefined ? { fade: l.fade } : {}),
    };
  });
  return {
    key: art.key,
    flipX: drawnFlipped,
    scaleX: (art.scaleX ?? 1) * scale,
    scaleY: (art.scaleY ?? 1) * scale,
    offsetX: (flip ? -1 : 1) * (art.offsetX ?? 0) + (p.offsetX ?? 0),
    offsetY: (art.offsetY ?? 0) + (p.offsetY ?? 0),
    layers,
  };
}

/** The image of an environment asset's variant: display size and source size are independent (scale = their ratio). */
export function environmentArt(id: string, variant: string | undefined, art: EnvironmentVariantDef): ObjectArt {
  const display = displaySize(art);
  return {
    key: environmentTextureKey(id, variant),
    width: art.texture.width,
    height: art.texture.height,
    anchorX: art.anchor.x,
    anchorY: art.anchor.y,
    scaleX: display.width / art.texture.width,
    scaleY: display.height / art.texture.height,
    offsetX: art.offset?.x,
    offsetY: art.offset?.y,
    layers: art.layers,
  };
}

/** Screen rectangle (relative to the sprite position) a layer covers - for previews and tests. */
export function layerScreenRect(v: ObjectVisual, layer: VisualLayer, sourceWidth: number, sourceHeight: number): { x: number; y: number; width: number; height: number } {
  const w = (layer.crop?.w ?? sourceWidth) * v.scaleX;
  const h = (layer.crop?.h ?? sourceHeight) * v.scaleY;
  return { x: -layer.originX * w, y: -layer.originY * h, width: w, height: h };
}
