import { hasLearned, skillExpOf, skillLevelOf, skillsState, type SkillsState } from './LearnedSkills';
import type { SkillId } from './SkillDefinitions';
import { skillExpTable, skillExpToNext, skillMaxLevel } from './SkillExpTables';

/**
 * Skill EXP and Skill Levels - pure rules (no Phaser), unit-tested. SkillService applies them to a character.
 *
 *  - A learned skill of a class with an EXP table (SkillExpTables) starts at Skill Lv.1 and levels up by itself each
 *    time its EXP reaches the requirement; extra EXP carries over (several levels at once if it is enough).
 *  - At the max level (Lv.5) no more EXP is kept.
 *  - One learned skill is the training skill: only it receives Skill EXP (skills/SkillTraining decides when). Every
 *    skill keeps its own level and EXP when the training skill changes.
 *  - The level is what casting reads (SkillService.level): a new level applies to the very next cast.
 */

export interface SkillProgressView {
  level: number;
  maxLevel: number;
  /** EXP toward the next level (0 at the max level). */
  exp: number;
  /** EXP the next level needs; null at the max level. */
  toNext: number | null;
  maxed: boolean;
}

export function skillProgress(s: SkillsState | undefined, id: SkillId): SkillProgressView {
  const level = skillLevelOf(s, id);
  const maxLevel = skillMaxLevel(id);
  const toNext = level < maxLevel ? skillExpToNext(id, level) : null;
  return { level, maxLevel, exp: toNext === null ? 0 : skillExpOf(s, id), toNext, maxed: toNext === null };
}

/** The skill can be trained: learned, with an EXP table. */
export function canTrain(s: SkillsState | undefined, id: string): id is SkillId {
  return !!s && hasLearned(s, id) && skillExpTable(id) !== null;
}

/** The training skill (null = none, or no longer trainable). */
export function trainingSkill(s: SkillsState | undefined): SkillId | null {
  const id = s?.training;
  return id && canTrain(s, id) ? id : null;
}

/** Makes `id` the training skill (null: none). null result = not allowed (nothing changes). */
export function withTraining(s: SkillsState, id: SkillId | null): SkillsState | null {
  if (id !== null && !canTrain(s, id)) return null;
  return skillsState(s.learned, { ...(s.levels ?? {}) }, { ...(s.exp ?? {}) }, id ?? undefined);
}

export interface SkillExpResult {
  state: SkillsState;
  /** EXP actually added (0 at the max level). */
  gained: number;
  /** Levels reached by it (0, 1 or more). */
  levelsGained: number;
  level: number;
}

/**
 * Adds Skill EXP to a learned, trainable skill: levels up while the requirement is met, carrying the rest over; at the
 * max level the EXP stops (nothing is kept). null = the skill cannot take EXP (not learned / no table / not a whole
 * positive amount) - nothing changes.
 */
export function addSkillExp(s: SkillsState, id: SkillId, amount: number): SkillExpResult | null {
  if (!canTrain(s, id) || !Number.isFinite(amount) || amount <= 0) return null;
  const start = skillLevelOf(s, id);
  const max = skillMaxLevel(id);
  if (start >= max) return { state: s, gained: 0, levelsGained: 0, level: start };
  let level = start;
  let exp = skillExpOf(s, id) + Math.floor(amount);
  let gained = Math.floor(amount);
  for (let need = skillExpToNext(id, level); need !== null && exp >= need; need = skillExpToNext(id, level)) {
    exp -= need;
    level++;
  }
  if (level >= max) {
    gained -= exp; // what was left past the last level is not kept
    exp = 0;
  }
  const levels = { ...(s.levels ?? {}) };
  if (level > 1) levels[id] = level;
  const exps = { ...(s.exp ?? {}) };
  if (exp > 0) exps[id] = exp;
  else delete exps[id];
  return { state: skillsState(s.learned, levels, exps, s.training), gained, levelsGained: level - start, level };
}
