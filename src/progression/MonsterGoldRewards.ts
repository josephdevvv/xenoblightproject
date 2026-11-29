import type { MonsterId } from '../monsters/MonsterDefinition';

/**
 * Gold per kill - editable balancing data, kept apart from the monsters' combat stats (like MonsterExpRewards).
 * Paid once per monster life, together with the EXP (CombatSystem's kill credit).
 */
export const MONSTER_GOLD_REWARDS: Readonly<Record<MonsterId, number>> = {
  voidmite: 1,
  mutant_wolf: 1,
  dark_avian: 2,
  mutant_boar: 2,
  mutant_deer: 3,
  mutant_crocodile: 3,
  undead_farmer: 4,
  mutated_soldier: 4,
  giant_land_jellyfish: 10,
};

/** Gold for one kill of a monster (whole number, never negative; unknown monsters give 0). */
export function monsterGoldReward(id: MonsterId): number {
  const gold = MONSTER_GOLD_REWARDS[id];
  return Number.isFinite(gold) ? Math.max(0, Math.floor(gold)) : 0;
}
