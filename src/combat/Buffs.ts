import type { DerivedBonus } from '../status/DerivedBonuses';

/**
 * Timed self-buffs (pure, unit-tested): the Vanguard's War Cry (+% Melee ATK) and Iron Will (+% DEF and MDEF).
 *
 *   - one buff of each kind at most: casting it again REPLACES it (new value, full duration) - it never stacks;
 *   - different buffs run side by side;
 *   - a buff belongs to the character, not to the weapon: switching Greatsword <-> Sword & Shield keeps it;
 *   - it ends when its time is up (the clock is the game's, so it cannot get stuck).
 * Its value is a percentage bonus on derived stats (DerivedBonuses.percent), added to the other percent sources.
 */
export type BuffId = 'war_cry' | 'iron_will';

export interface ActiveBuff {
  id: BuffId;
  /** % of the stat(s) it raises. */
  effectPercent: number;
  durationMs: number;
  remainingMs: number;
}

/** Which derived stats each buff raises. */
export const BUFF_STATS: Readonly<Record<BuffId, readonly ('meleeAtk' | 'def' | 'mdef')[]>> = {
  war_cry: ['meleeAtk'],
  iron_will: ['def', 'mdef'],
};

export const BUFF_IDS = Object.keys(BUFF_STATS) as BuffId[];

/** Starts (or restarts) a buff: the same kind is replaced, never added to. Returns a new list. */
export function applyBuff(buffs: readonly ActiveBuff[], id: BuffId, effectPercent: number, durationMs: number): ActiveBuff[] {
  const rest = buffs.filter((b) => b.id !== id);
  if (!Number.isFinite(effectPercent) || !Number.isFinite(durationMs) || durationMs <= 0) return rest;
  return [...rest, { id, effectPercent, durationMs, remainingMs: durationMs }];
}

/** Time passes: what is left, and which buffs ended on this step. */
export function tickBuffs(buffs: readonly ActiveBuff[], deltaMs: number): { buffs: ActiveBuff[]; expired: BuffId[] } {
  const dt = Number.isFinite(deltaMs) && deltaMs > 0 ? deltaMs : 0;
  const next: ActiveBuff[] = [];
  const expired: BuffId[] = [];
  for (const b of buffs) {
    const remainingMs = b.remainingMs - dt;
    if (remainingMs > 0) next.push({ ...b, remainingMs });
    else expired.push(b.id);
  }
  return { buffs: next, expired };
}

export function hasBuff(buffs: readonly ActiveBuff[], id: BuffId): boolean {
  return buffs.some((b) => b.id === id);
}

/** The derived-stat bonus of the buffs running now. */
export function buffDerivedBonus(buffs: readonly ActiveBuff[]): DerivedBonus {
  const bonus: DerivedBonus = { flat: {}, maxHpPercent: 0 };
  for (const b of buffs) {
    for (const stat of BUFF_STATS[b.id]) {
      bonus.percent ??= {};
      bonus.percent[stat] = (bonus.percent[stat] ?? 0) + b.effectPercent;
    }
  }
  return bonus;
}
