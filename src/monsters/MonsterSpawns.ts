import { fromOriginal } from '../world/maps/AshenCrossroads';
import type { MonsterId } from './MonsterDefinition';

export interface MonsterSpawnPoint {
  monster: MonsterId;
  /** Tile the monster stands in (it is placed at the tile centre). */
  col: number;
  row: number;
}

/**
 * Deterministic monster placements per map (kept separate from the map layout data). Every point is validated
 * by MonsterSpawner before anything is created; invalid points are reported and skipped, never placed. One
 * point = one monster that respawns there (MONSTER_RESPAWN_DELAY_MS), so a point is a permanent population slot.
 *
 * ashen_crossroads - 80 monsters:
 *  - 20 Void Mites, only in Zone 1 (rows 90-119, the original Ashen Crossroads; written in its original
 *    coordinates and shifted with fromOriginal()).
 *  - 20 Mutant Wolves, only in Zone 2 (rows 62-89, the broken street; inside the city wall, rows 63-87).
 *  - 20 Dark Avians (flying), only in Zone 3 (rows 42-61, the ruin plaza; rows 43-60). The paved
 *    plaza is that zone's open ground and may be used; its streets and exits may not.
 *  - 20 Mutant Boars, only in Zone 4 (rows 21-41, the collapsed housing district and the pilgrim avenue). The
 *    district is dense, so a boar may stand right beside a sealed rubble building (Type B: no doorway); enterable
 *    houses keep the one-tile ring that leaves their doorways clear.
 * Every point: walkable for the monster's footprint, not on a road (Zone 3: not on a street or exit, nor next
 * to one), not in or right beside a building (its doorway stays clear), one tile in from the map edge, at least
 * 4 tiles from the next monster, and at least 8 tiles - straight and walking - from the player spawn and every
 * NPC (Mateus, Roland, Jack, Sonny). Checked by tests/monsterSpawns.test.ts.
 *
 * ashen_forest1 - 81 monsters, one species per zone (zones of the map: upper left = Zone 1 ... lower right = Zone 5, the
 * grid as the map editor shows it):
 *  - 20 Mutant Deer in Zone 1 (the old farmstead).
 *  - 20 Mutant Crocodiles in Zone 2 (the burnt grove), in packs of 3 (one of 2): 2 - 2.8 tiles apart inside a pack, so
 *    the Social Aggro radius (3 tiles) reaches the pack, and packs at least 9 tiles apart.
 *  - 1 Giant Land Jellyfish (the Elite) in Zone 3 (the wayside clearing) - the only Elite of the map, back 10 minutes
 *    after its death (ELITE_RESPAWN_DELAY_MS, EliteRespawn).
 *  - 20 Mutated Soldiers in Zone 4 (the woodcutter's cottage).
 *  - 20 Undead Farmers in Zone 5 (the fallen hall) - Aggressive.
 * Every point: a free tile with room for the monster's footprint, not on or beside a road / lane (the Elite may stand
 * on the clearing's plaza, not on or beside the road across it), not in or beside a house, not next to a vent, at
 * least 8 tiles - straight and walking - from the arrival point and the portal, reachable on foot, and (outside the
 * crocodile packs) at least 6 tiles from the next monster. Checked by tests/forestMonsters.test.ts.
 */
export const MONSTER_SPAWNS: Readonly<Record<string, readonly MonsterSpawnPoint[]>> = {
  ashen_crossroads: [
    { monster: 'voidmite', ...fromOriginal({ col: 5, row: 4 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 11, row: 3 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 19, row: 2 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 27, row: 5 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 4, row: 13 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 27, row: 17 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 6, row: 20 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 24, row: 22 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 1, row: 28 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 21, row: 11 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 28, row: 28 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 28, row: 11 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 22, row: 28 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 16, row: 7 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 1, row: 8 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 8, row: 9 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 1, row: 18 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 6, row: 26 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 22, row: 16 }) },
    { monster: 'voidmite', ...fromOriginal({ col: 1, row: 1 }) },
    { monster: 'mutant_wolf', col: 2, row: 68 },
    { monster: 'mutant_wolf', col: 25, row: 63 },
    { monster: 'mutant_wolf', col: 20, row: 86 },
    { monster: 'mutant_wolf', col: 1, row: 86 },
    { monster: 'mutant_wolf', col: 28, row: 76 },
    { monster: 'mutant_wolf', col: 16, row: 69 },
    { monster: 'mutant_wolf', col: 19, row: 77 },
    { monster: 'mutant_wolf', col: 28, row: 85 },
    { monster: 'mutant_wolf', col: 9, row: 65 },
    { monster: 'mutant_wolf', col: 24, row: 70 },
    { monster: 'mutant_wolf', col: 7, row: 85 },
    { monster: 'mutant_wolf', col: 16, row: 63 },
    { monster: 'mutant_wolf', col: 4, row: 63 },
    { monster: 'mutant_wolf', col: 28, row: 67 },
    { monster: 'mutant_wolf', col: 16, row: 83 },
    { monster: 'mutant_wolf', col: 7, row: 69 },
    { monster: 'mutant_wolf', col: 24, row: 83 },
    { monster: 'mutant_wolf', col: 22, row: 66 },
    { monster: 'mutant_wolf', col: 24, row: 75 },
    { monster: 'mutant_wolf', col: 28, row: 71 },
    { monster: 'dark_avian', col: 12, row: 43 },
    { monster: 'dark_avian', col: 28, row: 46 },
    { monster: 'dark_avian', col: 1, row: 50 },
    { monster: 'dark_avian', col: 18, row: 52 },
    { monster: 'dark_avian', col: 9, row: 55 },
    { monster: 'dark_avian', col: 28, row: 55 },
    { monster: 'dark_avian', col: 20, row: 44 },
    { monster: 'dark_avian', col: 4, row: 43 },
    { monster: 'dark_avian', col: 8, row: 48 },
    { monster: 'dark_avian', col: 21, row: 58 },
    { monster: 'dark_avian', col: 2, row: 56 },
    { monster: 'dark_avian', col: 23, row: 49 },
    { monster: 'dark_avian', col: 15, row: 57 },
    { monster: 'dark_avian', col: 14, row: 48 },
    { monster: 'dark_avian', col: 5, row: 52 },
    { monster: 'dark_avian', col: 13, row: 53 },
    { monster: 'dark_avian', col: 23, row: 54 },
    { monster: 'dark_avian', col: 25, row: 43 },
    { monster: 'dark_avian', col: 28, row: 60 },
    { monster: 'dark_avian', col: 19, row: 48 },
    { monster: 'mutant_boar', col: 24, row: 21 },
    { monster: 'mutant_boar', col: 7, row: 22 },
    { monster: 'mutant_boar', col: 28, row: 22 },
    { monster: 'mutant_boar', col: 19, row: 23 },
    { monster: 'mutant_boar', col: 24, row: 25 },
    { monster: 'mutant_boar', col: 13, row: 27 },
    { monster: 'mutant_boar', col: 28, row: 28 },
    { monster: 'mutant_boar', col: 24, row: 29 },
    { monster: 'mutant_boar', col: 7, row: 31 },
    { monster: 'mutant_boar', col: 1, row: 32 },
    { monster: 'mutant_boar', col: 20, row: 32 },
    { monster: 'mutant_boar', col: 27, row: 34 },
    { monster: 'mutant_boar', col: 7, row: 35 },
    { monster: 'mutant_boar', col: 12, row: 36 },
    { monster: 'mutant_boar', col: 20, row: 37 },
    { monster: 'mutant_boar', col: 24, row: 39 },
    { monster: 'mutant_boar', col: 28, row: 39 },
    { monster: 'mutant_boar', col: 1, row: 40 },
    { monster: 'mutant_boar', col: 7, row: 40 },
    { monster: 'mutant_boar', col: 16, row: 40 },
  ],
  ashen_forest1: [
    // Zone 1 (upper left, the old farmstead): 20 Mutant Deer
    { monster: 'mutant_deer', col: 14, row: 8 },
    { monster: 'mutant_deer', col: 34, row: 8 },
    { monster: 'mutant_deer', col: 27, row: 9 },
    { monster: 'mutant_deer', col: 21, row: 11 },
    { monster: 'mutant_deer', col: 42, row: 11 },
    { monster: 'mutant_deer', col: 10, row: 14 },
    { monster: 'mutant_deer', col: 26, row: 18 },
    { monster: 'mutant_deer', col: 36, row: 18 },
    { monster: 'mutant_deer', col: 16, row: 19 },
    { monster: 'mutant_deer', col: 10, row: 20 },
    { monster: 'mutant_deer', col: 42, row: 23 },
    { monster: 'mutant_deer', col: 13, row: 28 },
    { monster: 'mutant_deer', col: 33, row: 29 },
    { monster: 'mutant_deer', col: 38, row: 35 },
    { monster: 'mutant_deer', col: 22, row: 37 },
    { monster: 'mutant_deer', col: 10, row: 42 },
    { monster: 'mutant_deer', col: 27, row: 42 },
    { monster: 'mutant_deer', col: 33, row: 42 },
    { monster: 'mutant_deer', col: 18, row: 43 },
    { monster: 'mutant_deer', col: 41, row: 44 },
    // Zone 2 (lower left, the burnt grove): 20 Mutant Crocodiles in packs of 3 (the last of 2) - Social Aggro
    { monster: 'mutant_crocodile', col: 32, row: 69 },
    { monster: 'mutant_crocodile', col: 33, row: 67 },
    { monster: 'mutant_crocodile', col: 34, row: 69 },
    { monster: 'mutant_crocodile', col: 18, row: 68 },
    { monster: 'mutant_crocodile', col: 18, row: 66 },
    { monster: 'mutant_crocodile', col: 16, row: 68 },
    { monster: 'mutant_crocodile', col: 24, row: 83 },
    { monster: 'mutant_crocodile', col: 25, row: 81 },
    { monster: 'mutant_crocodile', col: 22, row: 83 },
    { monster: 'mutant_crocodile', col: 40, row: 89 },
    { monster: 'mutant_crocodile', col: 40, row: 87 },
    { monster: 'mutant_crocodile', col: 42, row: 89 },
    { monster: 'mutant_crocodile', col: 39, row: 58 },
    { monster: 'mutant_crocodile', col: 38, row: 56 },
    { monster: 'mutant_crocodile', col: 40, row: 56 },
    { monster: 'mutant_crocodile', col: 14, row: 91 },
    { monster: 'mutant_crocodile', col: 12, row: 90 },
    { monster: 'mutant_crocodile', col: 16, row: 90 },
    { monster: 'mutant_crocodile', col: 24, row: 57 },
    { monster: 'mutant_crocodile', col: 26, row: 56 },
    // Zone 3 (centre, the wayside clearing): the Elite - one Giant Land Jellyfish, on the plaza north of the road
    { monster: 'giant_land_jellyfish', col: 50, row: 47 },
    // Zone 4 (upper right, the woodcutter's cottage): 20 Mutated Soldiers
    { monster: 'mutated_soldier', col: 89, row: 9 },
    { monster: 'mutated_soldier', col: 74, row: 10 },
    { monster: 'mutated_soldier', col: 66, row: 14 },
    { monster: 'mutated_soldier', col: 79, row: 16 },
    { monster: 'mutated_soldier', col: 85, row: 16 },
    { monster: 'mutated_soldier', col: 72, row: 18 },
    { monster: 'mutated_soldier', col: 60, row: 21 },
    { monster: 'mutated_soldier', col: 82, row: 22 },
    { monster: 'mutated_soldier', col: 89, row: 24 },
    { monster: 'mutated_soldier', col: 62, row: 29 },
    { monster: 'mutated_soldier', col: 77, row: 29 },
    { monster: 'mutated_soldier', col: 89, row: 30 },
    { monster: 'mutated_soldier', col: 85, row: 35 },
    { monster: 'mutated_soldier', col: 63, row: 36 },
    { monster: 'mutated_soldier', col: 73, row: 36 },
    { monster: 'mutated_soldier', col: 79, row: 40 },
    { monster: 'mutated_soldier', col: 58, row: 41 },
    { monster: 'mutated_soldier', col: 85, row: 41 },
    { monster: 'mutated_soldier', col: 64, row: 43 },
    { monster: 'mutated_soldier', col: 73, row: 44 },
    // Zone 5 (lower right, the fallen hall): 20 Undead Farmers - Aggressive
    { monster: 'undead_farmer', col: 60, row: 58 },
    { monster: 'undead_farmer', col: 66, row: 60 },
    { monster: 'undead_farmer', col: 75, row: 60 },
    { monster: 'undead_farmer', col: 84, row: 61 },
    { monster: 'undead_farmer', col: 90, row: 61 },
    { monster: 'undead_farmer', col: 60, row: 65 },
    { monster: 'undead_farmer', col: 72, row: 66 },
    { monster: 'undead_farmer', col: 81, row: 68 },
    { monster: 'undead_farmer', col: 88, row: 70 },
    { monster: 'undead_farmer', col: 59, row: 71 },
    { monster: 'undead_farmer', col: 67, row: 71 },
    { monster: 'undead_farmer', col: 61, row: 77 },
    { monster: 'undead_farmer', col: 77, row: 78 },
    { monster: 'undead_farmer', col: 87, row: 80 },
    { monster: 'undead_farmer', col: 64, row: 83 },
    { monster: 'undead_farmer', col: 74, row: 86 },
    { monster: 'undead_farmer', col: 80, row: 87 },
    { monster: 'undead_farmer', col: 86, row: 87 },
    { monster: 'undead_farmer', col: 60, row: 88 },
    { monster: 'undead_farmer', col: 69, row: 90 },
  ],
};
