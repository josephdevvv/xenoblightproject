import type { Point } from '../core/types';

/**
 * The automatic monster target lock (pure, unit-tested) - mobile, and desktop in Keyboard Only. There is no pointer to
 * hover or click monsters with, so the nearest valid monster within 8 tiles is selected by itself; the sword button /
 * Space attacks it by the normal combat rules. Selecting never attacks and never casts.
 *
 *  - a monster being fought (the combat target - the sword, a tap on it, Auto Play) is the selection while it lives
 *  - otherwise the current selection stays while it is alive and within range (no flicker between neighbours)
 *  - a dead, vanished or out-of-range selection is dropped and the nearest alive monster within range is taken
 *
 * TARGET_LOCK_RANGE is ONLY the radius a monster is acquired / kept in. It is not a reach: the weapon's attack range
 * and every skill's cast range stay their own (CombatSystem, skills/SkillTargeting.ts).
 */
export const TARGET_LOCK_RANGE = 8;

export interface TouchCandidate<T> {
  ref: T;
  position: Point;
  alive: boolean;
}

export function chooseTouchTarget<T>(
  current: T | null,
  combatTarget: T | null,
  candidates: readonly TouchCandidate<T>[],
  me: Point,
  range = TARGET_LOCK_RANGE,
): T | null {
  const find = (ref: T | null): TouchCandidate<T> | undefined => (ref === null ? undefined : candidates.find((c) => c.ref === ref));
  const distance = (c: TouchCandidate<T>): number => Math.hypot(c.position.x - me.x, c.position.y - me.y);
  const fought = find(combatTarget);
  if (fought?.alive) return fought.ref;
  const kept = find(current);
  if (kept?.alive && distance(kept) <= range) return kept.ref;
  let best: TouchCandidate<T> | null = null;
  for (const c of candidates) {
    if (!c.alive || distance(c) > range) continue;
    if (!best || distance(c) < distance(best)) best = c;
  }
  return best?.ref ?? null;
}
