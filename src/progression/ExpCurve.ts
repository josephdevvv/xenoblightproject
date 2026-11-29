/**
 * EXP curve - editable progression data. Every EXP rule (level-ups, the HUD EXP bar, level caps, save repair) asks
 * `expToNextLevel`, so this file is the one place that decides how much EXP a level takes.
 *
 *   Lv.1-9    the early-game table (the Drifter: Level 1 -> Level 10 takes 3,800 EXP; the Drifter's cap is Lv.10)
 *   Lv.10-49  Class 1 (the Vanguard and every later Class 1 class, cap Lv.50): a straight line,
 *             RequiredEXP(level) = 1,978 + 634 x (level - 10)  ->  Lv.10 -> 50 takes 573,640 EXP
 *   Lv.50+    no class reaches it yet: the curve that existed before (25 x L^1.5) is kept until one is designed.
 * The overall maximum level is STATUS_RULES.maxLevel (99).
 */

/** EXP needed to go from level L to L + 1, for the first map (L = 1..9). Edit here to rebalance. */
export const EARLY_EXP_TO_NEXT: Readonly<Record<number, number>> = {
  1: 80,
  2: 110,
  3: 140,
  4: 180,
  5: 220,
  6: 260,
  7: 310,
  8: 1_000,
  9: 1_500,
};

/** First map progression target (design goal: reached in ~15-20 min with Tutorial Quests - not verified). */
export const FIRST_MAP_TARGET_LEVEL = 10;

/**
 * Class 1 progression (Lv.10 -> 50): EXP to the next level = `base + perLevel x (level - fromLevel)` for
 * `fromLevel` <= level <= `toLevel`. Edit here to rebalance every Class 1 class at once.
 */
export const CLASS_1_EXP_CURVE = {
  /** The first level the line applies to (the level a Class 1 class starts at). */
  fromLevel: 10,
  /** The last level it applies to (Lv.49 -> 50: the Class 1 cap is Lv.50). */
  toLevel: 49,
  /** EXP from Lv.10 to Lv.11. */
  base: 1_978,
  /** Added for every level above `fromLevel`. */
  perLevel: 634,
} as const;

/** EXP from `level` to `level + 1` on the Class 1 line (only meaningful inside its level range). */
export function class1ExpToNextLevel(level: number): number {
  const c = CLASS_1_EXP_CURVE;
  return c.base + c.perLevel * (level - c.fromLevel);
}

/** The pre-existing curve, kept for every level no table or line covers (Lv.50+). */
export function legacyExpToNextLevel(level: number): number {
  return Math.round(25 * Math.pow(level, 1.5));
}

/** EXP needed to go from `level` to `level + 1` (whole number). */
export function expToNextLevel(level: number): number {
  const early = EARLY_EXP_TO_NEXT[level];
  if (early !== undefined) return early;
  if (level >= CLASS_1_EXP_CURVE.fromLevel && level <= CLASS_1_EXP_CURVE.toLevel) return class1ExpToNextLevel(level);
  return legacyExpToNextLevel(level);
}

/** Total EXP from the start of `from` to the start of `to` (e.g. 1 -> 10 = 3,800; 10 -> 50 = 573,640). */
export function totalExpBetween(from: number, to: number): number {
  let total = 0;
  for (let l = from; l < to; l++) total += expToNextLevel(l);
  return total;
}
