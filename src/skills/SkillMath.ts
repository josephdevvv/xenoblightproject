import type { WeaponType } from '../items/ItemDefinition';
import { SKILL_DEFINITIONS, type SkillDefinition, type SkillId } from './SkillDefinitions';
import { buffModKey, mod, skillModKey, type ModMap } from './SkillMods';
import type { SkillAim } from './SkillTargeting';
import type { BuffSkillDefinition, SkillArea, WeaponSkillDefinition } from './VanguardSkillData';

/**
 * What a skill really does for one character right now (pure, unit-tested): its own level table (skill level 1-5)
 * with the character's modifiers (SkillMods - class passives today) applied. One place for every such number, so the
 * Skill window, the hotbar, manual casts and Auto Combat can never disagree.
 *
 * Damage bonuses of one skill ADD UP and multiply its base once (design V3): 350 % x (1 + (5 + 10 + 15 + 20) / 100).
 * SP costs are not rounded (the design has not decided how - 18 SP at -25 % is 13.5 SP).
 */
export const SKILL_MAX_LEVEL = 5;

export function clampSkillLevel(level: number | undefined): number {
  return Number.isFinite(level) ? Math.min(SKILL_MAX_LEVEL, Math.max(1, Math.floor(level as number))) : 1;
}

const at = (table: readonly number[], level: number): number => table[clampSkillLevel(level) - 1]!;

/** Usable with this weapon type in hand (null = empty slot)? Skills without a weapon rule: always. */
export function skillWeaponOk(def: SkillDefinition, weapon: WeaponType | null): boolean {
  return def.kind !== 'weapon' || def.weapon === weapon;
}

/** SP the skill costs now. */
export function skillSpCost(def: SkillDefinition, mods?: ModMap): number {
  return Math.max(0, def.spCost * (1 + mod(mods, skillModKey(def.id, 'spCostPercent')) / 100));
}

/** Cooldown (ms) at this skill level. */
export function skillCooldownMs(def: SkillDefinition, level = 1, mods?: ModMap): number {
  const base = def.kind === 'weapon' ? at(def.cooldownsMs, level) : def.cooldownMs;
  return Math.max(0, base * (1 + mod(mods, skillModKey(def.id, 'cooldownPercent')) / 100));
}

/**
 * % of Melee ATK one hit deals: the level's base x (1 + the skill's damage bonuses), the crowd bonus included when
 * the cast hits at least the skill's threshold (`targetsHit`).
 */
export function weaponSkillDamagePercent(def: WeaponSkillDefinition, level: number, mods: ModMap | undefined, targetsHit = 1): number {
  const crowd = def.crowdThreshold !== undefined && targetsHit >= def.crowdThreshold ? mod(mods, skillModKey(def.id, 'crowdDamagePercent')) : 0;
  return at(def.damagePercent, level) * (1 + (mod(mods, skillModKey(def.id, 'damagePercent')) + crowd) / 100);
}

/** % of the target's DEF the skill ignores (0..100). */
export function skillIgnoreDefPercent(def: SkillDefinition, mods?: ModMap): number {
  return Math.min(100, Math.max(0, mod(mods, skillModKey(def.id, 'ignoreDefPercent'))));
}

/** The area it hits now: the base area, or the enlarged one once the branch's final node is taken. */
export function skillArea(def: WeaponSkillDefinition, mods?: ModMap): SkillArea {
  return def.upgradedArea && mod(mods, skillModKey(def.id, 'aoeUpgrade')) >= 1 ? def.upgradedArea : def.area;
}

/**
 * Furthest the aim may be from the caster (tiles), or undefined for a skill without a range of its own:
 *   leap   its cast range + Titan's Leap (3 -> 4); the area never grows with it
 *   front  as deep as its band reaches (0.5 + deep tiles: 1.5, or 2.5 with the enlarged band)
 */
export function skillCastRange(def: SkillDefinition, mods?: ModMap): number | undefined {
  if (def.kind !== 'weapon') return def.castRange;
  if (def.shape === 'leap') return (def.castRange ?? 0) + mod(mods, skillModKey(def.id, 'castRange'));
  if (def.shape === 'front') return 0.5 + skillArea(def, mods).deep;
  return def.castRange;
}

/** The skill's aim with its range as it is now (for SkillTargeting.resolveLockedCast). */
export function skillAim(def: SkillDefinition, mods?: ModMap): SkillAim {
  const castRange = skillCastRange(def, mods);
  return castRange === undefined ? { targeting: def.targeting } : { targeting: def.targeting, castRange };
}

/** The buff's value in % at this skill level: its level value x (1 + effect bonus %) - 25 % x 1.5 = 37.5 %. */
export function buffEffectPercent(def: BuffSkillDefinition, level: number, mods?: ModMap): number {
  return at(def.effectPercent, level) * (1 + mod(mods, buffModKey(def.buffId, 'effectPercent')) / 100);
}

/** How long the buff lasts (ms): 120 s + 12 s per duration rank. */
export function buffDurationMs(def: BuffSkillDefinition, mods?: ModMap): number {
  return Math.max(0, def.durationMs + mod(mods, buffModKey(def.buffId, 'durationMs')));
}

/** A skill's definition by id (undefined: not a skill). */
export function skillDefinitionOf(id: string): SkillDefinition | undefined {
  return (SKILL_DEFINITIONS as Record<string, SkillDefinition | undefined>)[id];
}

export type { SkillId };
