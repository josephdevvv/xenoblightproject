import { isSkillId, type SkillId } from './SkillDefinitions';

/** The skills a character has learned (from skill scrolls) - pure. Kept in the character and in save files. */
export interface SkillsState {
  readonly learned: readonly SkillId[];
  /**
   * Skill levels above 1 (1..5; absent = level 1). Nothing in the game raises a level yet - Skill EXP has no rules
   * so far - the field is where a level lives once it does (and where a test character's levels are set).
   */
  readonly levels?: Readonly<Partial<Record<SkillId, number>>>;
}

export const SKILL_LEVEL_MAX = 5;

/** A learned skill's level (1..5). */
export function skillLevelOf(s: SkillsState | undefined, id: string): number {
  const level = s?.levels?.[id as SkillId];
  return typeof level === 'number' && Number.isFinite(level) ? Math.min(SKILL_LEVEL_MAX, Math.max(1, Math.floor(level))) : 1;
}

/** Sets a learned skill's level (1..5). null = not learned / not a level (nothing changes). */
export function withSkillLevel(s: SkillsState, id: string, level: number): SkillsState | null {
  if (!isSkillId(id) || !hasLearned(s, id) || !Number.isInteger(level) || level < 1 || level > SKILL_LEVEL_MAX) return null;
  const levels = { ...(s.levels ?? {}) };
  if (level === 1) delete levels[id];
  else levels[id] = level;
  return Object.keys(levels).length ? { learned: s.learned, levels } : { learned: s.learned };
}

export function createSkills(): SkillsState {
  return { learned: [] };
}

export function hasLearned(s: SkillsState | undefined, id: string): boolean {
  return !!s && (s.learned as readonly string[]).includes(id);
}

/** Learns a skill. null = already learned or not a skill (nothing changes). */
export function learnSkill(s: SkillsState, id: string): SkillsState | null {
  if (!isSkillId(id) || hasLearned(s, id)) return null;
  return s.levels ? { learned: [...s.learned, id], levels: s.levels } : { learned: [...s.learned, id] };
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
  return { state: Object.keys(levels).length ? { learned, levels } : { learned }, dropped };
}
