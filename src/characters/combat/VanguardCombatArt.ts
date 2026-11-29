import { VANGUARD_ASSETS, vanguardVariantOf } from '../../assets/VanguardCharacters';
import type { ActionDirection } from '../../core/Direction';
import type { Gender } from '../../data/AppearanceCatalog';

/**
 * The Vanguard's combat clips, read from the approved Sprite Forge export (vanguardAssets.generated.json - frame
 * counts, frame times, loop, impact / reaction frames exactly as approved; never assumed here). Male and female use the
 * same timing (the export refuses anything else), so gameplay never depends on the gender or the hairstyle.
 *
 *   Greatsword      stance, combat idle, basic attack, Cleaving Strike, Crescent Slash, Earthshatter, hit reaction
 *   Sword & Shield  stance, combat idle, basic attack, Shield Bash, Sword Tempest, Shield Shockwave, hit reaction
 *   Unarmed         stance, combat idle, basic attack (a punch), hit reaction - no Greatsword / Sword & Shield in hand
 *   + the shared cast clip of each weapon set (VANGUARD_CASTS, below)
 * Rows of every sheet: SE, SW, NE, NW (SW / NW are the approved exact mirrors).
 *
 * Unlike the Drifter clips (one global hit frame), each Vanguard attack lands on its OWN approved impact frame
 * (5; Earthshatter and Shield Shockwave 6).
 */
export type VanguardWeaponSet = 'greatsword' | 'sword_shield';
/** The clip set shown: the weapon set in hand, or the unarmed set with neither of the two. */
export type VanguardStanceSet = VanguardWeaponSet | 'unarmed';

export const VANGUARD_CLIP_IDS = [
  'greatsword_combat_stance', 'greatsword_combat_idle', 'greatsword_basic_attack', 'cleaving_strike', 'crescent_slash', 'earthshatter', 'greatsword_hit_reaction',
  'sword_shield_combat_stance', 'sword_shield_combat_idle', 'sword_shield_basic_attack', 'shield_bash', 'sword_tempest', 'shield_shockwave', 'sword_shield_hit_reaction',
  'unarmed_combat_stance', 'unarmed_combat_idle', 'unarmed_basic_attack', 'unarmed_hit_reaction',
] as const;
export type VanguardClip = (typeof VANGUARD_CLIP_IDS)[number];

/** The attack clips (a swing: basic attacks and the six attack skills). */
export const VANGUARD_ATTACK_CLIPS = ['greatsword_basic_attack', 'cleaving_strike', 'crescent_slash', 'earthshatter', 'sword_shield_basic_attack', 'shield_bash', 'sword_tempest', 'shield_shockwave', 'unarmed_basic_attack'] as const;
export type VanguardAttackClip = (typeof VANGUARD_ATTACK_CLIPS)[number];

export interface VanguardClipArt {
  id: VanguardClip;
  file: string;
  weapon: VanguardStanceSet;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  frameMs: number;
  loop: boolean;
  rows: readonly ActionDirection[];
  /** 1-based frame on which an attack lands. */
  impactFrame?: number;
  /** 1-based frame of the flinch in a hit reaction. */
  reactionFrame?: number;
}

export const VANGUARD_CLIPS: Readonly<Record<VanguardClip, VanguardClipArt>> = Object.fromEntries(
  VANGUARD_CLIP_IDS.map((id) => {
    const a = (VANGUARD_ASSETS.animations as Record<string, Omit<VanguardClipArt, 'id'> | undefined>)[id];
    if (!a) throw new Error(`Vanguard clip "${id}" is missing from the export`);
    return [id, { ...a, id }];
  }),
) as Record<VanguardClip, VanguardClipArt>;

/** The clips of each set that are not skills (the unarmed set: with neither weapon in hand). */
export const VANGUARD_WEAPON_CLIPS: Readonly<Record<VanguardStanceSet, { stance: VanguardClip; idle: VanguardClip; basic: VanguardAttackClip; hit: VanguardClip }>> = {
  greatsword: { stance: 'greatsword_combat_stance', idle: 'greatsword_combat_idle', basic: 'greatsword_basic_attack', hit: 'greatsword_hit_reaction' },
  sword_shield: { stance: 'sword_shield_combat_stance', idle: 'sword_shield_combat_idle', basic: 'sword_shield_basic_attack', hit: 'sword_shield_hit_reaction' },
  unarmed: { stance: 'unarmed_combat_stance', idle: 'unarmed_combat_idle', basic: 'unarmed_basic_attack', hit: 'unarmed_hit_reaction' },
};

/**
 * The shared CAST clips - one per weapon set, played by every self-buff / cast skill of that weapon (War Cry and Iron
 * Will now; a future casting skill reuses them unless it has a clip of its own):
 *   greatsword_cast    the approved War Cry stomp
 *   sword_shield_cast  the approved sword-to-shield tap
 * Frame count, frame time and the CAST FRAME (1-based: the frame the skill takes effect on) come from the Sprite
 * Forge metadata through the export. A clip exists only for the genders whose set is approved there (`genders`) -
 * a character without one casts without a clip, at once, exactly as before the clips existed.
 */
export const VANGUARD_CAST_CLIP_IDS = ['greatsword_cast', 'sword_shield_cast'] as const;
export type VanguardCastClip = (typeof VANGUARD_CAST_CLIP_IDS)[number];

export interface VanguardCastArt {
  id: VanguardCastClip;
  file: string;
  /** The Sprite Forge animation it was exported from. */
  forgeAnimation: string;
  weapon: VanguardWeaponSet;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  frameMs: number;
  loop: boolean;
  rows: readonly ActionDirection[];
  /** 1-based frame on which the cast takes effect (the buff starts, its aura appears). */
  castFrame: number;
  /** Genders with an approved set. */
  genders: readonly Gender[];
}

const EXPORTED_CASTS = ((VANGUARD_ASSETS as { casts?: Record<string, Omit<VanguardCastArt, 'id'>> }).casts ?? {}) as Record<string, Omit<VanguardCastArt, 'id'> | undefined>;

/** The cast clips the export holds (a clip not approved for any gender yet is simply absent). */
export const VANGUARD_CASTS: Readonly<Partial<Record<VanguardCastClip, VanguardCastArt>>> = Object.fromEntries(
  VANGUARD_CAST_CLIP_IDS.flatMap((id) => {
    const a = EXPORTED_CASTS[id];
    return a ? [[id, { ...a, id }]] : [];
  }),
);

/** Approved cast sets the Sprite Forge does not have yet (reported by the export; nothing is shown for them). */
export const VANGUARD_MISSING_CASTS: readonly { clip: string; forgeAnimation: string; weapon: string; gender: string; reason: string }[] =
  (VANGUARD_ASSETS as { missingCasts?: { clip: string; forgeAnimation: string; weapon: string; gender: string; reason: string }[] }).missingCasts ?? [];

const CAST_OF_WEAPON: Readonly<Record<VanguardWeaponSet, VanguardCastClip>> = { greatsword: 'greatsword_cast', sword_shield: 'sword_shield_cast' };

/**
 * The shared cast clip for the weapon in hand and the character's gender - null with no Vanguard weapon in hand, or
 * when that gender has no approved set (then the cast has no clip). Hairstyle and hair colour only choose the sheet
 * (every look of an approved gender has one); they never change the timing.
 */
export function vanguardCastFor(weapon: string | null | undefined, gender: Gender): VanguardCastArt | null {
  if (!isVanguardWeapon(weapon)) return null;
  const art = VANGUARD_CASTS[CAST_OF_WEAPON[weapon]];
  return art && art.genders.includes(gender) ? art : null;
}

/** The shared cast clip id of a weapon set, whether or not its art exists for a gender (its sound is the weapon's). */
export function vanguardCastClipOf(weapon: string | null | undefined): VanguardCastClip | null {
  return isVanguardWeapon(weapon) ? CAST_OF_WEAPON[weapon] : null;
}

export function isVanguardCastClip(clip: string | null | undefined): clip is VanguardCastClip {
  return typeof clip === 'string' && (VANGUARD_CAST_CLIP_IDS as readonly string[]).includes(clip);
}

/** A cast clip from its first frame to the end of its last (ms): how long the animation lock holds. */
export function vanguardCastMs(art: VanguardCastArt): number {
  return art.frames * art.frameMs;
}

/** ms from the start of a cast clip to the start of its approved cast frame. */
export function vanguardCastFrameMs(art: VanguardCastArt): number {
  return (art.castFrame - 1) * art.frameMs;
}

/** The cast clips this combat set has sheets for (its gender's approved ones). */
export function vanguardCastsOf(set: Pick<VanguardCombatSet, 'gender'>): VanguardCastArt[] {
  return VANGUARD_CAST_CLIP_IDS.flatMap((id) => {
    const art = VANGUARD_CASTS[id];
    return art && art.genders.includes(set.gender) ? [art] : [];
  });
}

export function isVanguardClip(clip: string | null | undefined): clip is VanguardClip {
  return typeof clip === 'string' && (VANGUARD_CLIP_IDS as readonly string[]).includes(clip);
}

export function isVanguardAttackClip(clip: string | null | undefined): clip is VanguardAttackClip {
  return typeof clip === 'string' && (VANGUARD_ATTACK_CLIPS as readonly string[]).includes(clip);
}

export function isVanguardWeapon(weapon: string | null | undefined): weapon is VanguardWeaponSet {
  return weapon === 'greatsword' || weapon === 'sword_shield';
}

/** A clip from its first frame to the end of its last (ms). */
export function vanguardClipMs(clip: VanguardClip): number {
  const c = VANGUARD_CLIPS[clip];
  return c.frames * c.frameMs;
}

/** ms from the start of an attack clip to the start of its approved impact frame. */
export function vanguardImpactMs(clip: VanguardClip): number {
  const c = VANGUARD_CLIPS[clip];
  return ((c.impactFrame ?? 1) - 1) * c.frameMs;
}

export interface VanguardCombatSet {
  /** Texture key prefix. */
  key: string;
  spriteId: string;
  gender: Gender;
  /** Folder of the combat sheets (weapon sets, unarmed set, casts), relative to /public. */
  basePath: string;
}

/** The combat set of a Vanguard sprite (null: the sprite is not a Vanguard's). */
export function vanguardCombatSetFor(spriteId: string): VanguardCombatSet | null {
  const v = vanguardVariantOf(spriteId);
  return v ? { key: v.key, spriteId: v.spriteId, gender: v.gender, basePath: v.combatPath } : null;
}

export const vanguardSheetKey = (set: VanguardCombatSet, clip: VanguardClip | VanguardCastClip): string => `player.${set.key}.${clip}`;
export const vanguardAnimKey = (set: VanguardCombatSet, clip: VanguardClip | VanguardCastClip, facing: ActionDirection): string => `player.${set.key}.${clip}.${facing}`;
