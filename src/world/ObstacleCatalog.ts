import { OBJECT_ART } from '../assets/mockup/MockupEnvironmentFactory';
import { TextureKeys, type ObjectTextureId } from '../assets/TextureKeys';
import type { MapObjectPlacement } from './MapData';
import { HANDMADE_OBJECT_ART } from './objects/HandmadeArt';
import { MAP_OBJECTS, type MapObjectSpec } from './objects/MapObjectCatalog';
import { isBuiltInObject, type ResolvedObject } from './objects/ObjectRegistry';
import { environmentArt, resolveVisual, type ObjectArt, type ObjectVisual } from './objects/ObjectVisual';

export type ObstacleType = ObjectTextureId;

/** Art + gameplay data of one prop type (gameplay half comes from MapObjectCatalog). */
export interface ObstacleDefinition {
  textureKey: string;
  /** Sprite origin so that the prop's ground contact point sits on its footprint centre. */
  originX: number;
  originY: number;
  blocksMovement: boolean;
  spec: MapObjectSpec;
  /** Emits smoke particles from this offset (px, relative to the footprint centre). */
  smokeOffsetY?: number;
  /** Drawn mirrored (the city wall along the other axis). */
  flipX?: boolean;
  /** Render scale of the sprite (default 1). The origin is a fraction, so the anchor stays on the footprint centre. */
  scale?: number;
  /** Faint accent glow behind the prop. */
  glow?: { offsetY: number; scale: number; alpha: number };
}

const EXTRAS: Partial<Record<ObjectTextureId, Pick<ObstacleDefinition, 'smokeOffsetY' | 'glow'>>> = {
  brazier: { smokeOffsetY: -22, glow: { offsetY: -20, scale: 0.9, alpha: 0.35 } },
  shrine: { glow: { offsetY: -36, scale: 2.2, alpha: 0.22 } },
  monument: { glow: { offsetY: -64, scale: 2.4, alpha: 0.14 } },
  altar: { glow: { offsetY: -18, scale: 1.4, alpha: 0.2 } },
};

/** The image of a built-in prop: hand-made art (loaded with the map) wins over the procedural mockup painted at boot. */
function builtInArt(id: ObjectTextureId): ObjectArt {
  const handmade = HANDMADE_OBJECT_ART[id];
  const art = handmade ?? OBJECT_ART[id];
  return {
    key: handmade ? handmade.key : TextureKeys.objects[id],
    width: art.width,
    height: art.height,
    anchorX: art.anchorX,
    anchorY: art.anchorY,
    flipX: handmade?.flipX,
    scaleX: handmade?.scale,
    scaleY: handmade?.scale,
  };
}

export const OBSTACLES: Readonly<Record<ObstacleType, ObstacleDefinition>> = Object.fromEntries(
  (Object.keys(TextureKeys.objects) as ObjectTextureId[]).map((id) => {
    const art = builtInArt(id);
    const spec = MAP_OBJECTS[id];
    return [
      id,
      {
        textureKey: art.key,
        originX: art.anchorX / art.width,
        originY: art.anchorY / art.height,
        blocksMovement: spec.category === 'blocking',
        flipX: art.flipX,
        scale: art.scaleX,
        spec,
        ...EXTRAS[id],
      },
    ];
  }),
) as Record<ObstacleType, ObstacleDefinition>;

/**
 * Art + gameplay data of one PLACED object: its type's definition with this instance's orientation, variant, visual
 * offset and scale applied. Built-in props and data-driven environment assets come out in the same shape.
 */
export function placedObstacle(placement: MapObjectPlacement, resolved: ResolvedObject): { definition: ObstacleDefinition; visual: ObjectVisual } {
  const art = isBuiltInObject(placement.type) ? builtInArt(placement.type) : environmentArt(placement.type, resolved.variant, resolved.art!);
  const visual = resolveVisual(art, { flip: resolved.flip, scale: placement.scale, offsetX: placement.offsetX, offsetY: placement.offsetY });
  const main = visual.layers[0];
  return {
    visual,
    definition: {
      textureKey: visual.key,
      originX: main.originX,
      originY: main.originY,
      blocksMovement: resolved.spec.category === 'blocking',
      spec: resolved.spec,
      flipX: visual.flipX || undefined,
      scale: visual.scaleX,
      ...(isBuiltInObject(placement.type) ? EXTRAS[placement.type] : {}),
    },
  };
}
