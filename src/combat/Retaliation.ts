import type { WeaponType } from '../items/ItemDefinition';
import type { Point } from '../core/types';
import { MOD_KEYS, mod, type ModMap } from '../skills/SkillMods';
import { tileAt } from './SkillFootprint';

/**
 * Retaliation - the Vanguard's Sword & Shield counter attack (pure, unit-tested). Design V3, page 7; provisional
 * balance, every number here.
 *
 * A counter needs ALL of:
 *   - a Sword & Shield in hand (the passive ranks are kept with another weapon, they just do nothing);
 *   - a direct hit that really took HP: never a miss, 0 damage, damage over time, or the hit that kills the player;
 *   - the attacker within 1 tile (the tile next to the player's, diagonals included);
 *   - the shared internal cooldown over (one cooldown for every attacker: 1.5 s, 1 s with the final node);
 *   - the chance roll (0 % without ranks; 20 % with the whole branch).
 * It hits the attacker only, costs no SP, and a counter never triggers another counter. Its damage is its own number
 * (100 % of Melee ATK + the branch's counter bonuses) - basic-attack bonuses never apply to it.
 */
export const RETALIATION = {
  weapon: 'sword_shield' as WeaponType,
  baseChance: 0,
  baseDamagePercent: 100,
  baseIcdMs: 1500,
  minIcdMs: 0,
  /** Tiles between the player's tile and the attacker's (Chebyshev). */
  rangeTiles: 1,
} as const;

/** Chance of a counter in % (0..100). */
export function counterChance(mods?: ModMap): number {
  return Math.min(100, Math.max(0, RETALIATION.baseChance + mod(mods, MOD_KEYS.counterChance)));
}

/** A counter's damage in % of Melee ATK. */
export function counterDamagePercent(mods?: ModMap): number {
  return RETALIATION.baseDamagePercent * (1 + mod(mods, MOD_KEYS.counterDamagePercent) / 100);
}

/** The shared internal cooldown (ms). */
export function counterIcdMs(mods?: ModMap): number {
  return Math.max(RETALIATION.minIcdMs, RETALIATION.baseIcdMs + mod(mods, MOD_KEYS.counterIcdMs));
}

/** Tiles apart (Chebyshev: a diagonal neighbour is 1 away). */
export function tilesApart(a: Point, b: Point): number {
  const ta = tileAt(a);
  const tb = tileAt(b);
  return Math.max(Math.abs(ta.x - tb.x), Math.abs(ta.y - tb.y));
}

export interface CounterEvent {
  weapon: WeaponType | null;
  /** HP the hit took. */
  damage: number;
  /** A direct hit (not damage over time). */
  direct: boolean;
  /** The hit left the player at 0 HP. */
  lethal: boolean;
  /** The damage itself came from a counter (never counter a counter). */
  fromCounter: boolean;
  player: Point;
  attacker: Point;
  attackerAlive: boolean;
  /** Time left on the shared internal cooldown. */
  icdRemainingMs: number;
}

/** May this hit be answered at all (before the chance roll)? */
export function counterAllowed(e: CounterEvent, mods?: ModMap): boolean {
  if (e.weapon !== RETALIATION.weapon) return false;
  if (!e.direct || e.fromCounter || e.lethal || !(e.damage > 0) || !e.attackerAlive) return false;
  if (e.icdRemainingMs > 0) return false;
  if (tilesApart(e.player, e.attacker) > RETALIATION.rangeTiles) return false;
  return counterChance(mods) > 0;
}

/** Does it trigger? `roll()` in [0, 1). Rolled only when it is allowed (so a refused hit never uses the roll). */
export function rollCounter(e: CounterEvent, mods: ModMap | undefined, roll: () => number): boolean {
  return counterAllowed(e, mods) && roll() * 100 < counterChance(mods);
}

/** Incoming direct damage after the damage-reduction modifiers (Iron Fortress), applied AFTER DEF; at least 1. */
export function reduceIncomingDamage(damage: number, mods?: ModMap): number {
  const reduction = Math.min(100, Math.max(0, mod(mods, MOD_KEYS.incomingDamageReductionPercent)));
  if (!(damage > 0) || reduction <= 0) return damage;
  return Math.max(1, Math.floor(damage * (1 - reduction / 100) + 1e-9));
}
