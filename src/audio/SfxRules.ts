import assets from './sfxAssets.generated.json';

/**
 * Sound effects - pure rules (no Phaser, no Web Audio; unit-tested): the catalog, how loud and how many, how a sound
 * is lined up with an animation frame, how distance quiets it, and the DATA that says which sound belongs to which
 * event. The player (Sfx.ts) only carries a play out.
 *
 * Adding a monster, a weapon, a skill or a class is one more entry in the maps below - no rule changes.
 */
export interface SfxAsset {
  file: string;
  /** Generated (OGG) sounds: an AAC copy for browsers that cannot decode OGG Vorbis. */
  fallbackFile?: string;
  /** The supplied file it was copied from (art-source/audio/sfx/source), or the master it was encoded from. */
  source: string;
  bytes: number;
  sha256: string;
  durationMs: number;
  /** Where it becomes audible: playback starts here (the lead-in silence is skipped). */
  onsetMs: number;
  /** Where it is loudest. */
  peakMs: number;
  /** Where it stops being audible (many files end in silence): a voice ends here. */
  endMs: number;
  /** Highest sample, 0-1. */
  peak: number;
}

export const SFX_IDS = [
  'monster_voidmite_attack', 'monster_voidmite_hit', 'monster_voidmite_death',
  'monster_avian_attack', 'monster_avian_hit', 'monster_avian_death',
  'monster_wolf_attack', 'monster_wolf_hit', 'monster_wolf_death',
  'monster_boar_attack', 'monster_boar_hit', 'monster_boar_death',
  'attack_unarmed', 'attack_dagger', 'attack_greatsword', 'attack_sword_shield',
  'hit_male', 'hit_female',
  'skill_power_thrust', 'heal',
  'skill_cleaving_strike', 'skill_crescent_slash', 'skill_earthshatter', 'skill_shield_bash', 'skill_sword_tempest',
  'skill_shield_shockwave_slam', 'skill_shield_shockwave_lightning',
  'cast_stomp', 'shield_tap', 'party_buff',
  // Ashen Forest 1 (generated with ElevenLabs: art-source/audio/sfx/generated)
  'monster_mutant_deer_attack', 'monster_mutant_deer_hit', 'monster_mutant_deer_death',
  'monster_undead_farmer_attack', 'monster_undead_farmer_hit', 'monster_undead_farmer_death',
  'monster_mutated_soldier_attack', 'monster_mutated_soldier_hit', 'monster_mutated_soldier_death',
  'monster_giant_land_jellyfish_attack', 'monster_giant_land_jellyfish_hit', 'monster_giant_land_jellyfish_death',
  'monster_mutant_crocodile_attack', 'monster_mutant_crocodile_hit', 'monster_mutant_crocodile_death',
] as const;
export type SfxId = (typeof SFX_IDS)[number];

export const SFX_ASSETS = assets.sounds as Readonly<Record<SfxId, SfxAsset>>;

export function isSfxId(id: unknown): id is SfxId {
  return typeof id === 'string' && (SFX_IDS as readonly string[]).includes(id);
}

// ------------------------------------------------------------------------------------------------- loudness

/**
 * The supplied files are at very different levels (peaks from 0.13 to 1.0). Each sound gets a gain that brings its
 * peak to about SFX_TARGET_PEAK - quiet ones are raised (at most x2.5), loud ones lowered - so no single effect
 * buries the others and none is driven into clipping. Nothing is re-encoded: this is a playback gain.
 */
export const SFX_TARGET_PEAK = 0.55;
export const SFX_MAX_BOOST = 2.5;

export function sfxBaseGain(id: SfxId): number {
  const peak = SFX_ASSETS[id].peak;
  const gain = peak > 0 ? SFX_TARGET_PEAK / peak : 1;
  return Math.round(Math.min(SFX_MAX_BOOST, gain) * 100) / 100;
}

// ------------------------------------------------------------------------------------------------- polyphony

export interface SfxLimit {
  /** Most voices of this sound at once. */
  maxVoices: number;
  /** A second play sooner than this after the last one is dropped (one event heard through several handlers, an AoE hitting many, an animation loop). */
  minGapMs: number;
}

const DEFAULT_LIMIT: SfxLimit = { maxVoices: 3, minGapMs: 60 };

/** Limits that differ from the default. */
const LIMITS: Partial<Record<SfxId, SfxLimit>> = {
  // the player's own voice: one at a time, never a stutter of grunts
  hit_male: { maxVoices: 1, minGapMs: 350 },
  hit_female: { maxVoices: 1, minGapMs: 350 },
  // one swing, one sound
  attack_unarmed: { maxVoices: 2, minGapMs: 120 },
  attack_dagger: { maxVoices: 2, minGapMs: 120 },
  attack_greatsword: { maxVoices: 2, minGapMs: 120 },
  attack_sword_shield: { maxVoices: 2, minGapMs: 120 },
  heal: { maxVoices: 1, minGapMs: 300 },
  party_buff: { maxVoices: 1, minGapMs: 300 },
  cast_stomp: { maxVoices: 1, minGapMs: 200 },
  // (two guards may tap at the same moment: two voices, but one guard never doubles a tap)
  shield_tap: { maxVoices: 3, minGapMs: 40 },
  // a long sound: never a pile of them
  monster_boar_death: { maxVoices: 2, minGapMs: 150 },
  monster_mutant_deer_death: { maxVoices: 2, minGapMs: 150 },
  monster_undead_farmer_death: { maxVoices: 2, minGapMs: 150 },
  monster_mutated_soldier_death: { maxVoices: 2, minGapMs: 150 },
  monster_giant_land_jellyfish_death: { maxVoices: 2, minGapMs: 150 },
  monster_mutant_crocodile_death: { maxVoices: 2, minGapMs: 150 },
};

export function sfxLimit(id: SfxId): SfxLimit {
  return LIMITS[id] ?? DEFAULT_LIMIT;
}

/** Most voices of all sounds together (a big fight stays a fight, not noise). */
export const SFX_MAX_TOTAL_VOICES = 16;

/**
 * Decides whether a play may start now. Voices are remembered until they end (`endsAt`); a sound that is at its
 * voice limit, was played a moment ago, or would exceed the total is dropped - never queued, never cut off.
 */
export class SfxVoices {
  private voices: { id: SfxId; endsAt: number }[] = [];
  private readonly lastAt = new Map<string, number>();

  /** `key`: who makes the sound (a monster, an NPC) - the gap is per source, so two monsters may hit at once. */
  tryStart(id: SfxId, nowMs: number, durationMs: number, key = ''): boolean {
    this.voices = this.voices.filter((v) => v.endsAt > nowMs);
    const limit = sfxLimit(id);
    const last = this.lastAt.get(`${id}|${key}`);
    if (last !== undefined && nowMs - last < limit.minGapMs) return false;
    if (this.voices.length >= SFX_MAX_TOTAL_VOICES) return false;
    if (this.voices.filter((v) => v.id === id).length >= limit.maxVoices) return false;
    this.voices.push({ id, endsAt: nowMs + durationMs });
    this.lastAt.set(`${id}|${key}`, nowMs);
    return true;
  }

  /** Voices sounding at `nowMs`. */
  active(nowMs: number): number {
    return this.voices.filter((v) => v.endsAt > nowMs).length;
  }

  clear(): void {
    this.voices = [];
    this.lastAt.clear();
  }
}

// ------------------------------------------------------------------------------------------------- distance

/**
 * Sounds made by someone else (a monster, an NPC) get quieter with their distance from the player, in tiles: full
 * within `near`, fading to nothing at `far` (about the edge of the screen and a little beyond) - a fight off screen
 * is faint, a far one silent. The player's own sounds are never attenuated.
 */
export const SFX_DISTANCE = { near: 3, far: 13 } as const;

export function distanceGain(tiles: number): number {
  if (!(tiles > SFX_DISTANCE.near)) return 1;
  if (tiles >= SFX_DISTANCE.far) return 0;
  const t = (SFX_DISTANCE.far - tiles) / (SFX_DISTANCE.far - SFX_DISTANCE.near);
  return Math.round(t * t * 1000) / 1000; // squared: it drops off quickly at first, like loudness is heard
}

// ------------------------------------------------------------------------------------------------- lining up with a frame

/**
 *   onset  the sound starts on the event (a cry, a spell, a VFX lighting up)
 *   peak   the sound's loudest moment - the impact - lands on the event's frame; its lead-in (a swoosh) comes before
 */
export type SfxAlign = 'onset' | 'peak';

export interface SfxCue {
  /** ms from now until the sound must start. */
  delayMs: number;
  /** Where in the file playback starts (ms). */
  offsetMs: number;
}

/**
 * When and from where to play a sound whose event (an impact frame, a cast frame) is `untilEventMs` away. With
 * `peak`, the lead-in before the peak is played before the event; when there is not enough time for all of it, the
 * start of the lead-in is skipped so the peak still lands on the frame. The animation's timing is never touched.
 */
export function sfxCue(id: SfxId, align: SfxAlign, untilEventMs: number): SfxCue {
  const a = SFX_ASSETS[id];
  const wait = Math.max(0, untilEventMs);
  if (align === 'onset') return { delayMs: wait, offsetMs: a.onsetMs };
  const lead = Math.max(0, a.peakMs - a.onsetMs);
  if (lead <= wait) return { delayMs: wait - lead, offsetMs: a.onsetMs };
  return { delayMs: 0, offsetMs: a.peakMs - wait };
}

// ------------------------------------------------------------------------------------------------- which sound for which event (data)

export type MonsterSound = 'attack' | 'hit' | 'death';

/** Monster id -> its three sounds (attack: when its attack animation starts; hit: when it is damaged; death: once, when it dies). */
export const MONSTER_SFX: Readonly<Record<string, Readonly<Record<MonsterSound, SfxId>>>> = {
  voidmite: { attack: 'monster_voidmite_attack', hit: 'monster_voidmite_hit', death: 'monster_voidmite_death' },
  dark_avian: { attack: 'monster_avian_attack', hit: 'monster_avian_hit', death: 'monster_avian_death' },
  mutant_wolf: { attack: 'monster_wolf_attack', hit: 'monster_wolf_hit', death: 'monster_wolf_death' },
  mutant_boar: { attack: 'monster_boar_attack', hit: 'monster_boar_hit', death: 'monster_boar_death' },
  // Ashen Forest 1
  mutant_deer: { attack: 'monster_mutant_deer_attack', hit: 'monster_mutant_deer_hit', death: 'monster_mutant_deer_death' },
  undead_farmer: { attack: 'monster_undead_farmer_attack', hit: 'monster_undead_farmer_hit', death: 'monster_undead_farmer_death' },
  mutated_soldier: { attack: 'monster_mutated_soldier_attack', hit: 'monster_mutated_soldier_hit', death: 'monster_mutated_soldier_death' },
  giant_land_jellyfish: { attack: 'monster_giant_land_jellyfish_attack', hit: 'monster_giant_land_jellyfish_hit', death: 'monster_giant_land_jellyfish_death' },
  mutant_crocodile: { attack: 'monster_mutant_crocodile_attack', hit: 'monster_mutant_crocodile_hit', death: 'monster_mutant_crocodile_death' },
};

export function monsterSfx(monsterId: string, sound: MonsterSound): SfxId | null {
  return Object.prototype.hasOwnProperty.call(MONSTER_SFX, monsterId) ? MONSTER_SFX[monsterId]![sound] : null;
}

/**
 * How a monster's attack sound meets its attack animation (sfxCue):
 *   onset  it starts with the animation - the four first monsters' supplied sounds (unchanged)
 *   peak   its loudest moment - the hit - lands on the attack's impact frame; its lead-in (a growl, a wind-up) plays
 *          before it. The Ashen Forest 1 sounds were made for their approved animations this way.
 */
export const MONSTER_ATTACK_SFX_ALIGN: Readonly<Record<string, SfxAlign>> = {
  mutant_deer: 'peak',
  undead_farmer: 'peak',
  mutated_soldier: 'peak',
  giant_land_jellyfish: 'peak',
  mutant_crocodile: 'peak',
};

export function monsterAttackAlign(monsterId: string): SfxAlign {
  return Object.prototype.hasOwnProperty.call(MONSTER_ATTACK_SFX_ALIGN, monsterId) ? MONSTER_ATTACK_SFX_ALIGN[monsterId]! : 'onset';
}

/** From the first frame of an attack animation to its impact frame (1-based), at the animation's frame rate - ms. */
export function monsterImpactDelayMs(impactFrame: number, frameRate: number): number {
  return frameRate > 0 ? Math.max(0, ((impactFrame - 1) * 1000) / frameRate) : 0;
}

/** Basic attack clip -> its sound; the impact of the sound on the clip's hit frame. (A Retaliation counter plays the Sword & Shield clip, so it has that sound.) */
export const BASIC_ATTACK_SFX: Readonly<Record<string, SfxId>> = {
  unarmed_punch: 'attack_unarmed',
  // the Vanguard's unarmed swing: the same punch sound
  unarmed_basic_attack: 'attack_unarmed',
  dagger_thrust: 'attack_dagger',
  greatsword_basic_attack: 'attack_greatsword',
  sword_shield_basic_attack: 'attack_sword_shield',
};

/** Attack skills that replace a swing (the Drifter's): attack id (combat/PlayerAttacks) -> the sound it plays instead of the basic one. */
export const ATTACK_SKILL_SFX: Readonly<Record<string, SfxId>> = {
  // Power Thrust
  drifter_lv1: 'skill_power_thrust',
};

/**
 * Weapon skills (the Vanguard's): skill id -> its sounds.
 *   impact  on the clip's approved impact frame (the blade lands, the shield slams)
 *   vfx     when the skill's effect layer starts (Shield Shockwave's red lightning) - its own event, not the clip's
 */
export const WEAPON_SKILL_SFX: Readonly<Record<string, { impact?: SfxId; vfx?: SfxId }>> = {
  cleaving_strike: { impact: 'skill_cleaving_strike' },
  crescent_slash: { impact: 'skill_crescent_slash' },
  earthshatter: { impact: 'skill_earthshatter' },
  shield_bash: { impact: 'skill_shield_bash' },
  sword_tempest: { impact: 'skill_sword_tempest' },
  shield_shockwave: { impact: 'skill_shield_shockwave_slam', vfx: 'skill_shield_shockwave_lightning' },
};

/** Shared cast clip -> its sound, on the clip's cast frame (the stomp lands / the sword touches the shield). Once per cast - never looped with the aura. */
export const CAST_SFX: Readonly<Record<string, SfxId>> = {
  greatsword_cast: 'cast_stomp',
  sword_shield_cast: 'shield_tap',
};

/** The player's hit reaction, by gender. */
export const HIT_REACTION_SFX: Readonly<Record<'male' | 'female', SfxId>> = { male: 'hit_male', female: 'hit_female' };

/** The shared heal sound: Self Heal and every future healing SKILL (never potions, never regeneration). */
export const HEAL_SFX: SfxId = 'heal';

/** Reserved for future PARTY buff skills. Nothing plays it yet - not the Vanguard's self-buffs. */
export const PARTY_BUFF_SFX: SfxId = 'party_buff';

/**
 * NPC animation sounds: NPC id -> sheet frames (0-based, as in the NPC's art metadata) that make a sound when the
 * idle animation reaches them. The two gate guards tap their shields twice per sequence: the frames on which the
 * weapon touches the shield (the white contact flash in the art).
 *
 * One sound per contact, the whole shield-tap file: it is a flam (as on a drum) - a short grace click (~8 ms) and the
 * main strike ~43 ms after it - played from the file's onset as the animation arrives on the contact frame. No extra
 * playback and no delay; the Vanguard's Sword & Shield cast plays the same file (CAST_SFX, unchanged).
 */
export interface NpcFrameSound {
  frame: number;
  sound: SfxId;
}

export const NPC_FRAME_SFX: Readonly<Record<string, readonly NpcFrameSound[]>> = {
  city_guard_jack: [
    { frame: 3, sound: 'shield_tap' },
    { frame: 8, sound: 'shield_tap' },
  ],
  city_guard_sonny: [
    { frame: 2, sound: 'shield_tap' },
    { frame: 7, sound: 'shield_tap' },
  ],
};

/** The sound an NPC's animation frame makes, or null. */
export function npcFrameSfx(npcId: string, frame: number): SfxId | null {
  const list = Object.prototype.hasOwnProperty.call(NPC_FRAME_SFX, npcId) ? NPC_FRAME_SFX[npcId]! : [];
  return list.find((s) => s.frame === frame)?.sound ?? null;
}
