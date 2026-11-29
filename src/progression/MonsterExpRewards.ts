import type { MonsterId } from '../monsters/MonsterDefinition';

/**
 * EXP per kill - editable balancing data (initial values for the first map, not final). Kept apart from
 * the monsters' combat stats: changing a reward never touches HP, ATK, HIT, AI or spawns.
 *
 * Reference pacing (design, not verified by play tests; written before the 2026-11-30 rebalance): 20 Void Mites x 20
 * + 25 Mutant Wolves x 32 = 1,200 monster EXP, plus the Tutorial Quest budget (900) = 2,100 for Level 1 -> 10.
 */
export const MONSTER_EXP_REWARDS: Readonly<Record<MonsterId, number>> = {
  // all nine as specified (rebalance 2026-11-30)
  voidmite: 20,
  mutant_wolf: 30,
  dark_avian: 50,
  mutant_boar: 70,
  mutant_deer: 85,
  mutant_crocodile: 100,
  undead_farmer: 115,
  mutated_soldier: 130,
  giant_land_jellyfish: 250,
};

/** EXP for one kill of a monster (whole number, never negative; unknown monsters give 0). */
export function monsterExpReward(id: MonsterId): number {
  const exp = MONSTER_EXP_REWARDS[id];
  return Number.isFinite(exp) ? Math.max(0, Math.floor(exp)) : 0;
}
