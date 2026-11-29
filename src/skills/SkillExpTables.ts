import type { ClassId } from '../classes/ClassDefinitions';
import { SKILL_DEFINITIONS, type SkillId } from './SkillDefinitions';

/**
 * Skill EXP tables - DATA, per class (no Phaser). A class with a table levels its skills by Skill EXP: a learned skill
 * starts at Skill Lv.1 and goes up one level each time its EXP reaches the next requirement, up to Lv.(table + 1).
 * A class without a table (the Drifter) has no Skill EXP: its skills stay as they are.
 *
 *   vanguard   Lv.1 -> 2: 16,000 · 2 -> 3: 49,000 · 3 -> 4: 95,000 · 4 -> 5: 175,000 (335,000 in all)
 *
 * Skill EXP comes from monsters only (100 % of the monster's EXP reward - skills/SkillTraining), so a Vanguard who
 * trains one skill from Lv.10 reaches Skill Lv.5 at about character Lv.40 (the character EXP from Lv.10 to Lv.40 is
 * 335,130). A future class adds its own row here.
 */
export interface SkillExpTable {
  /** Skill EXP from each level to the next: [Lv.1 -> 2, Lv.2 -> 3, ...]. Max level = length + 1. */
  readonly toNext: readonly number[];
}

export const SKILL_EXP_TABLES: Readonly<Partial<Record<ClassId, SkillExpTable>>> = {
  vanguard: { toNext: [16_000, 49_000, 95_000, 175_000] },
};

/** The table a skill levels by (its class's), or null: it has no Skill EXP. */
export function skillExpTable(id: string): SkillExpTable | null {
  const def = SKILL_DEFINITIONS[id as SkillId];
  return def ? (SKILL_EXP_TABLES[def.classId] ?? null) : null;
}

/** The highest level a skill can reach by Skill EXP (1 for a skill without a table). */
export function skillMaxLevel(id: string): number {
  const table = skillExpTable(id);
  return table ? table.toNext.length + 1 : 1;
}

/** Skill EXP from `level` to the next level, or null at the max level / without a table. */
export function skillExpToNext(id: string, level: number): number | null {
  const table = skillExpTable(id);
  if (!table || !Number.isInteger(level) || level < 1) return null;
  return table.toNext[level - 1] ?? null;
}

/** All Skill EXP from Lv.1 to the max level. */
export function totalSkillExp(table: SkillExpTable): number {
  return table.toNext.reduce((sum, n) => sum + n, 0);
}
