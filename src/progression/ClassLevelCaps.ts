import { STATUS_RULES } from '../status/StatTypes';
import { addExp } from './LevelProgression';

/**
 * Level caps per class (pure, unit-tested) - the one table that decides how far a class can level.
 *
 *   drifter            Lv.10 - the starter class: at its cap EXP stops completely until the class is changed
 *   vanguard           Lv.50 - Class 1 (Lv.10-50); nothing exists beyond it
 *   every other class  Lv.50 - the advanced (Class 1) cap; a class gets its own entry here when it needs another
 *
 * At the cap NO EXP is gained from any source (kills, quests, anything that goes through CharacterStatusService):
 * the EXP that crosses the cap is thrown away, nothing is stored or hidden, so there are no further level-ups, stat
 * points or passive points. Items and Gold are not part of this and keep coming.
 *
 * Changing class changes the cap that applies: a Drifter at Lv.10 with 0 EXP who becomes a Class 1 character simply
 * goes on from Lv.10 with 0 EXP towards Lv.50 - nothing to convert. (The class change itself: classes/ClassChange.)
 */
export const CLASS_LEVEL_CAPS: Readonly<Record<string, number>> = {
  drifter: 10,
  vanguard: 50,
};

/** The cap of a class without its own entry (Class 1 and later). */
export const ADVANCED_CLASS_LEVEL_CAP = 50;

/** The highest level a class can reach (never above the game's overall maximum). */
export function classLevelCap(classId: string): number {
  const cap = Object.prototype.hasOwnProperty.call(CLASS_LEVEL_CAPS, classId) ? CLASS_LEVEL_CAPS[classId]! : ADVANCED_CLASS_LEVEL_CAP;
  return Math.min(cap, STATUS_RULES.maxLevel);
}

/** At (or, for a character saved before caps existed, above) the cap: no EXP is gained any more. */
export function isAtLevelCap(level: number, cap: number): boolean {
  return level >= cap;
}

export interface ExpAward {
  level: number;
  /** Progress towards the next level; always 0 at the cap. */
  exp: number;
  levelsGained: number;
  /** EXP that counted (0 at the cap; the whole reward otherwise, even when part of it was cut off by the cap). */
  gained: number;
  /** This award is the one that brought the character to the cap (true once: afterwards nothing is gained). */
  reachedCap: boolean;
}

/**
 * EXP for a character under a level cap. Below the cap it levels up as often as earned, stopping at the cap with
 * the excess discarded; at the cap nothing changes at all. A level above the cap (older saves) is kept, never
 * lowered - it just gains nothing.
 */
export function awardExp(level: number, exp: number, amount: number, cap: number): ExpAward {
  const clean = Math.max(0, Number.isFinite(amount) ? Math.floor(amount) : 0);
  const now = Math.max(1, Number.isFinite(level) ? Math.floor(level) : 1);
  if (isAtLevelCap(now, cap)) return { level: now, exp: 0, levelsGained: 0, gained: 0, reachedCap: false };
  const r = addExp(now, exp, clean, cap);
  return { level: r.level, exp: r.exp, levelsGained: r.levelsGained, gained: clean, reachedCap: isAtLevelCap(r.level, cap) };
}
