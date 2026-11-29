import type { MonsterId } from './MonsterDefinition';

/**
 * Monster loot - editable data + one pure rule (unit-tested). Each monster id has a drop table: the items it may
 * leave, each with its chance (0..1). A death rolls ONCE: one random number decides whether anything drops and which
 * item (the chances are stacked in order, so they must add up to at most 1). The item goes straight into the killer's
 * bag (CombatSystem.onKill - the same kill credit as EXP and Gold, paid once per monster life). A new map, monster or
 * item only needs a new entry here.
 */
export interface DropEntry {
  itemId: string;
  /** Chance per death, 0..1. */
  chance: number;
  /** How many of it (default 1). */
  quantity?: number;
}

export const MONSTER_DROPS: Readonly<Record<MonsterId, readonly DropEntry[]>> = {
  voidmite: [{ itemId: 'loot_insect_leg', chance: 0.6 }],
  mutant_wolf: [{ itemId: 'loot_mutant_pelt', chance: 0.6 }],
  dark_avian: [{ itemId: 'loot_vulture_feather', chance: 0.6 }],
  mutant_boar: [{ itemId: 'loot_boar_tusk', chance: 0.6 }],
  // no loot table was given for these yet: they drop nothing
  mutant_deer: [],
  mutant_crocodile: [],
  undead_farmer: [],
  mutated_soldier: [],
  giant_land_jellyfish: [],
};

/** The drop table of a monster (none: []). */
export function dropTableOf(monsterId: string): readonly DropEntry[] {
  return Object.prototype.hasOwnProperty.call(MONSTER_DROPS, monsterId) ? MONSTER_DROPS[monsterId as MonsterId] : [];
}

/** One roll for one death: the item that drops (with its quantity), or null. `rng` returns [0, 1). */
export function rollDrop(monsterId: string, rng: () => number): { itemId: string; quantity: number } | null {
  const r = rng();
  let edge = 0;
  for (const e of dropTableOf(monsterId)) {
    edge += Math.max(0, e.chance);
    if (r < edge) return { itemId: e.itemId, quantity: Math.max(1, Math.floor(e.quantity ?? 1)) };
  }
  return null;
}
