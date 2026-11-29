import data from './vanguardAssets.generated.json';
import type { Gender } from '../data/AppearanceCatalog';

/**
 * The approved Vanguard (Class 1) character art exported from Xenoblight Sprite Forge by tools/export-vanguard.mjs
 * (vanguardAssets.generated.json - never edited by hand): every approved male / female hairstyle in all 5 colours
 * plus Bald, each with
 *   static  4 x 2 sheet, 64 x 64 frames, order S SE E NE / N NW W SW
 *   walk    6 x 8 sheet, rows S SE E NE N NW W SW, 6 frames, 125 ms
 *   combat  14 sheets (7 Greatsword, 7 Sword & Shield), rows SE SW NE NW
 * Sheets are assembled 1:1 from the approved per-direction assets (latest revision, SHA-256 checked).
 */
export interface VanguardVariant {
  key: string;
  gender: Gender;
  hairstyleId: string;
  hairColorId: string;
  /** The Sprite Forge hairstyle id (the game's "mohawk" is the forge's "spike"). */
  forgeHairstyle: string;
  spriteId: string;
  /** Bald has no hair colour: the same art under every catalog colour. */
  aliasSpriteIds: readonly string[];
  standing: string;
  walk: string;
  combatPath: string;
}

export const VANGUARD_ASSETS = data;
export const VANGUARD_OUTFIT_ID = 'vanguard';
export const VANGUARD_VARIANTS: readonly VanguardVariant[] = data.variants as VanguardVariant[];

/** Sprite entries (standing + walk) for every Vanguard sprite id, aliases included. */
export const VANGUARD_SPRITE_ENTRIES: Readonly<Record<string, { standing: string; walk?: string }>> = Object.fromEntries(
  VANGUARD_VARIANTS.flatMap((v) => [v.spriteId, ...v.aliasSpriteIds].map((id) => [id, { standing: v.standing, walk: v.walk }] as const)),
);

const BY_SPRITE = new Map<string, VanguardVariant>(VANGUARD_VARIANTS.flatMap((v) => [v.spriteId, ...v.aliasSpriteIds].map((id) => [id, v] as const)));

/** The Vanguard variant shown by a sprite id (null: not a Vanguard sprite). */
export function vanguardVariantOf(spriteId: string): VanguardVariant | null {
  return BY_SPRITE.get(spriteId) ?? null;
}
