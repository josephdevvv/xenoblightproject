import type { WeaponType } from '../items/ItemDefinition';
import type { PassiveIconRef } from '../passives/PassiveTree';
import type { SkillAim } from './SkillTargeting';

/**
 * The Vanguard's 8 active skills - DATA from the Vanguard design, Combined V3 (pages 3 and 6): damage in % of Melee
 * ATK and cooldown per skill level 1-5, SP cost, weapon, area. PROVISIONAL balance (a design draft): every number is
 * here and nowhere else.
 *
 *   Greatsword      Cleaving Strike (single), Crescent Slash (3x1 in front), Earthshatter (leap 3 tiles, 3x3)
 *   Sword & Shield  Shield Bash (single), Sword Tempest (3x1 in front), Shield Shockwave (3x3 around the caster)
 *   both            War Cry (+% Melee ATK), Iron Will (+% DEF / MDEF): 15 SP, 120 s, 30 s cooldown
 *
 * An attack skill works only with its weapon in hand. Skill level never changes area or range - only the final
 * passive nodes do (SkillMods `aoeUpgrade` / `castRange`). Animation timing (frames, frame time, impact frame) is NOT
 * here: it comes from the approved Sprite Forge metadata of the skill's clip (characters/combat/VanguardCombatArt).
 *
 * Learning: a Vanguard learns each skill at Lv.1 by using its skill tome (`scrollItemId`, bought from the Vanguard
 * Master; items/ConsumableUse.scrollProblem). Levels 2-5 come from Skill EXP on the chosen training skill
 * (skills/SkillExpTables, SkillProgression, SkillTraining); a test character gets its skills and levels in code
 * (dev/VanguardFixture).
 *
 * Icons: the supplied active-skill icons (Xenoblight_Vanguard_8_Active_Skill_Icons_64px), as 32 x 32 pixel art on one
 * sheet (tools/make-vanguard-skill-icons.mjs) - frame = the skill's place in VANGUARD_SKILLS.
 */
export type VanguardSkillId = 'cleaving_strike' | 'crescent_slash' | 'earthshatter' | 'shield_bash' | 'sword_tempest' | 'shield_shockwave' | 'war_cry' | 'iron_will';

export type VanguardBuffId = 'war_cry' | 'iron_will';

/**
 *   single  one monster, delivered like a basic attack (walk into reach, then the skill's own swing)
 *   front   a band in front of the caster: `across` tiles wide, `deep` tiles deep
 *   leap    the caster jumps to a tile within cast range (never through walls); `across` x `deep` around the landing
 *   around  `across` x `deep` centred on the caster
 */
export type SkillShape = 'single' | 'front' | 'leap' | 'around';

export interface SkillArea {
  across: number;
  deep: number;
}

interface VanguardSkillBase extends SkillAim {
  id: VanguardSkillId;
  classId: 'vanguard';
  /** The skill tome that teaches it (items/ItemCatalog tomeItemId: tome_<skill id>), sold by the Vanguard Master. */
  scrollItemId: `tome_${VanguardSkillId}`;
  /** Cooldown at skill level 1 (ms) - the per-level table is on the definition. */
  cooldownMs: number;
  /** SP at every level (passives can lower it). */
  spCost: number;
  icon: PassiveIconRef;
  maxLevel: 5;
}

export interface WeaponSkillDefinition extends VanguardSkillBase {
  kind: 'weapon';
  /** Usable only with this weapon type in hand. */
  weapon: WeaponType;
  /** The character clip it plays (Sprite Forge animation id). */
  clip: 'cleaving_strike' | 'crescent_slash' | 'earthshatter' | 'shield_bash' | 'sword_tempest' | 'shield_shockwave';
  shape: SkillShape;
  /** % of Melee ATK per hit at skill level 1..5. */
  damagePercent: readonly [number, number, number, number, number];
  /** Cooldown (ms) at skill level 1..5. */
  cooldownsMs: readonly [number, number, number, number, number];
  area: SkillArea;
  /** The area with the branch's final node (Grand Crescent / Grand Tempest / Cataclysm / Grand Shockwave). */
  upgradedArea?: SkillArea;
  /** "DMG +2 % when it hits >= N": the N of this skill's crowd passive. */
  crowdThreshold?: number;
}

export interface BuffSkillDefinition extends VanguardSkillBase {
  kind: 'buff';
  buffId: VanguardBuffId;
  /** % at skill level 1..5 (War Cry: Melee ATK; Iron Will: DEF and MDEF). */
  effectPercent: readonly [number, number, number, number, number];
  durationMs: number;
}

export type VanguardSkillDefinition = WeaponSkillDefinition | BuffSkillDefinition;

const icon = (frame: number): PassiveIconRef => ({ sheet: 'vanguard_skills', frame });
const seconds = (...s: [number, number, number, number, number]): [number, number, number, number, number] => s.map((v) => Math.round(v * 1000)) as [number, number, number, number, number];

export const VANGUARD_SKILL_DEFINITIONS: Readonly<Record<VanguardSkillId, VanguardSkillDefinition>> = {
  cleaving_strike: {
    id: 'cleaving_strike', classId: 'vanguard', scrollItemId: 'tome_cleaving_strike', kind: 'weapon', weapon: 'greatsword', clip: 'cleaving_strike', shape: 'single', targeting: 'enemy',
    spCost: 8, damagePercent: [210, 280, 350, 425, 500], cooldownsMs: seconds(3, 2.75, 2.5, 2.25, 2), cooldownMs: 3000, area: { across: 1, deep: 1 }, icon: icon(0), maxLevel: 5,
  },
  crescent_slash: {
    id: 'crescent_slash', classId: 'vanguard', scrollItemId: 'tome_crescent_slash', kind: 'weapon', weapon: 'greatsword', clip: 'crescent_slash', shape: 'front', targeting: 'direction', castRange: 1.5,
    spCost: 12, damagePercent: [150, 200, 250, 300, 350], cooldownsMs: seconds(3.5, 3.25, 3, 2.75, 2.5), cooldownMs: 3500, area: { across: 3, deep: 1 }, upgradedArea: { across: 3, deep: 2 }, crowdThreshold: 2, icon: icon(1), maxLevel: 5,
  },
  earthshatter: {
    id: 'earthshatter', classId: 'vanguard', scrollItemId: 'tome_earthshatter', kind: 'weapon', weapon: 'greatsword', clip: 'earthshatter', shape: 'leap', targeting: 'ground', castRange: 3,
    spCost: 18, damagePercent: [200, 260, 320, 385, 450], cooldownsMs: seconds(5, 4.6, 4.2, 3.8, 3.5), cooldownMs: 5000, area: { across: 3, deep: 3 }, upgradedArea: { across: 5, deep: 5 }, crowdThreshold: 3, icon: icon(2), maxLevel: 5,
  },
  shield_bash: {
    id: 'shield_bash', classId: 'vanguard', scrollItemId: 'tome_shield_bash', kind: 'weapon', weapon: 'sword_shield', clip: 'shield_bash', shape: 'single', targeting: 'enemy',
    spCost: 7, damagePercent: [190, 235, 280, 330, 380], cooldownsMs: seconds(3, 2.75, 2.5, 2.25, 2), cooldownMs: 3000, area: { across: 1, deep: 1 }, icon: icon(3), maxLevel: 5,
  },
  sword_tempest: {
    id: 'sword_tempest', classId: 'vanguard', scrollItemId: 'tome_sword_tempest', kind: 'weapon', weapon: 'sword_shield', clip: 'sword_tempest', shape: 'front', targeting: 'direction', castRange: 1.5,
    spCost: 10, damagePercent: [130, 165, 200, 235, 270], cooldownsMs: seconds(3, 2.75, 2.5, 2.25, 2), cooldownMs: 3000, area: { across: 3, deep: 1 }, upgradedArea: { across: 3, deep: 2 }, crowdThreshold: 2, icon: icon(4), maxLevel: 5,
  },
  shield_shockwave: {
    id: 'shield_shockwave', classId: 'vanguard', scrollItemId: 'tome_shield_shockwave', kind: 'weapon', weapon: 'sword_shield', clip: 'shield_shockwave', shape: 'around', targeting: 'self_area',
    spCost: 14, damagePercent: [150, 190, 230, 270, 310], cooldownsMs: seconds(4.5, 4.1, 3.7, 3.3, 3), cooldownMs: 4500, area: { across: 3, deep: 3 }, upgradedArea: { across: 5, deep: 5 }, crowdThreshold: 3, icon: icon(5), maxLevel: 5,
  },
  war_cry: {
    id: 'war_cry', classId: 'vanguard', scrollItemId: 'tome_war_cry', kind: 'buff', buffId: 'war_cry', targeting: 'self', spCost: 15, cooldownMs: 30_000, durationMs: 120_000, effectPercent: [5, 10, 15, 20, 25], icon: icon(6), maxLevel: 5,
  },
  iron_will: {
    id: 'iron_will', classId: 'vanguard', scrollItemId: 'tome_iron_will', kind: 'buff', buffId: 'iron_will', targeting: 'self', spCost: 15, cooldownMs: 30_000, durationMs: 120_000, effectPercent: [10, 15, 20, 25, 30], icon: icon(7), maxLevel: 5,
  },
};

/** The Vanguard's Skill window, in this order (Greatsword, Sword & Shield, shared buffs). */
export const VANGUARD_SKILLS: readonly VanguardSkillId[] = ['cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave', 'war_cry', 'iron_will'];
