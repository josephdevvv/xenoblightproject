import { isSkillId, type SkillId } from './SkillDefinitions';
import { skillExpTable, skillExpToNext, skillMaxLevel } from './SkillExpTables';

/** The skills a character has learned (scrolls, tomes) and how far they are trained - pure. Kept in save files. */
export interface SkillsState {
  readonly learned: readonly SkillId[];
  /** Skill levels above 1 (1..5; absent = level 1). Raised by Skill EXP (skills/SkillProgression). */
  readonly levels?: Readonly<Partial<Record<SkillId, number>>>;
  /** Skill EXP toward each skill's next level (absent = 0). Never kept at the max level. */
  readonly exp?: Readonly<Partial<Record<SkillId, number>>>;
  /** The one skill that receives Skill EXP (a learned skill with an EXP table); absent = none. */
  readonly training?: SkillId;
}

export const SKILL_LEVEL_MAX = 5;

/** A learned skill's level (1..5). */
export function skillLevelOf(s: SkillsState | undefined, id: string): number {
  const level = s?.levels?.[id as SkillId];
  return typeof level === 'number' && Number.isFinite(level) ? Math.min(SKILL_LEVEL_MAX, Math.max(1, Math.floor(level))) : 1;
}

/** Skill EXP toward the next level (0 when none / at the max level). */
export function skillExpOf(s: SkillsState | undefined, id: string): number {
  const exp = s?.exp?.[id as SkillId];
  return typeof exp === 'number' && Number.isFinite(exp) ? Math.max(0, Math.floor(exp)) : 0;
}

/** Builds a state without empty tables (so a state with nothing trained stays `{ learned }`, as before). */
export function skillsState(learned: readonly SkillId[], levels: Partial<Record<SkillId, number>> = {}, exp: Partial<Record<SkillId, number>> = {}, training?: SkillId): SkillsState {
  const out: { learned: readonly SkillId[]; levels?: Partial<Record<SkillId, number>>; exp?: Partial<Record<SkillId, number>>; training?: SkillId } = { learned };
  if (Object.keys(levels).length) out.levels = levels;
  if (Object.keys(exp).length) out.exp = exp;
  if (training) out.training = training;
  return out;
}

/** Sets a learned skill's level (1..5); its Skill EXP toward the next level starts again at 0. null = nothing changes. */
export function withSkillLevel(s: SkillsState, id: string, level: number): SkillsState | null {
  if (!isSkillId(id) || !hasLearned(s, id) || !Number.isInteger(level) || level < 1 || level > SKILL_LEVEL_MAX) return null;
  const levels = { ...(s.levels ?? {}) };
  if (level === 1) delete levels[id];
  else levels[id] = level;
  const exp = { ...(s.exp ?? {}) };
  delete exp[id];
  return skillsState(s.learned, levels, exp, s.training);
}

export function createSkills(): SkillsState {
  return { learned: [] };
}

export function hasLearned(s: SkillsState | undefined, id: string): boolean {
  return !!s && (s.learned as readonly string[]).includes(id);
}

/** Learns a skill (at Lv.1). null = already learned or not a skill (nothing changes). */
export function learnSkill(s: SkillsState, id: string): SkillsState | null {
  if (!isSkillId(id) || hasLearned(s, id)) return null;
  return skillsState([...s.learned, id], { ...(s.levels ?? {}) }, { ...(s.exp ?? {}) }, s.training);
}

/** Stored data -> valid state: known skill ids, each once. Missing data = nothing learned. */
export function sanitizeSkills(raw: unknown): { state: SkillsState; dropped: string[] } {
  const dropped: string[] = [];
  if (raw === undefined || raw === null) return { state: createSkills(), dropped };
  const list = (raw as { learned?: unknown }).learned;
  if (typeof raw !== 'object' || !Array.isArray(list)) return { state: createSkills(), dropped: ['skills'] };
  const learned: SkillId[] = [];
  for (const id of list) {
    if (isSkillId(id) && !learned.includes(id)) learned.push(id);
    else dropped.push(`skills: ${String(id)}`);
  }
  // levels: learned skills only, whole numbers 2..5 (level 1 is the default and is not stored)
  const rawLevels = (raw as { levels?: unknown }).levels;
  const levels: Partial<Record<SkillId, number>> = {};
  if (typeof rawLevels === 'object' && rawLevels !== null && !Array.isArray(rawLevels)) {
    for (const [id, value] of Object.entries(rawLevels as Record<string, unknown>)) {
      if (isSkillId(id) && learned.includes(id) && typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= SKILL_LEVEL_MAX) {
        if (value > 1) levels[id] = value;
      } else dropped.push(`skills.levels: ${id}`);
    }
  } else if (rawLevels !== undefined) dropped.push('skills.levels');
  // Skill EXP: learned skills with an EXP table, a whole number below their next requirement (none at the max level)
  const rawExp = (raw as { exp?: unknown }).exp;
  const exp: Partial<Record<SkillId, number>> = {};
  if (typeof rawExp === 'object' && rawExp !== null && !Array.isArray(rawExp)) {
    for (const [id, value] of Object.entries(rawExp as Record<string, unknown>)) {
      const need = isSkillId(id) && learned.includes(id) ? skillExpToNext(id, levels[id] ?? 1) : null;
      if (need !== null && typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < need) {
        if (value > 0) exp[id as SkillId] = value;
      } else dropped.push(`skills.exp: ${id}`);
    }
  } else if (rawExp !== undefined) dropped.push('skills.exp');
  // a level above what the skill's table allows is lowered to its max level
  for (const id of Object.keys(levels) as SkillId[]) {
    if (levels[id]! > skillMaxLevel(id) && skillExpTable(id)) {
      levels[id] = skillMaxLevel(id);
      dropped.push(`skills.levels: ${id} (above max)`);
    }
  }
  // the training skill: a learned skill that has Skill EXP
  const rawTraining = (raw as { training?: unknown }).training;
  let training: SkillId | undefined;
  if (isSkillId(rawTraining) && learned.includes(rawTraining) && skillExpTable(rawTraining)) training = rawTraining;
  else if (rawTraining !== undefined) dropped.push('skills.training');
  return { state: skillsState(learned, levels, exp, training), dropped };
}
