import type { WeaponType } from '../items/ItemDefinition';
import type { DerivedBonusKey, PercentBonusKey } from '../status/DerivedBonuses';
import { VANGUARD_TREE } from './VanguardTree';

/**
 * Passive tree DATA (class-specific, language-free: names and texts are i18n keys built from the ids).
 * The Drifter tree is below; the Vanguard (Class 1) tree is in VanguardTree.ts. Another class is another
 * PassiveTreeDefinition with its own id.
 */

/** Trees that exist now. A future class adds its id here (see PassiveProgress.changeClassTree). */
export type PassiveTreeId = 'drifter' | 'vanguard';

export type PassiveIconId =
  | 'crossed_swords'
  | 'sword'
  | 'crosshair'
  | 'impact'
  | 'shield'
  | 'heart'
  | 'medical_cross'
  | 'feather'
  | 'eye'
  | 'star';

/**
 * Skill modifiers, applied to the Drifter's skills: single-target attack skills (Power Thrust) deal more damage, HP
 * heals (Heal / Self-Heal) restore more (PassiveProgress modifiedSkillDamage / modifiedHealPercent).
 */
export type SkillModifierId = 'singleTargetSkillDamagePercent' | 'healPercent';

/** What ONE rank gives. */
export type PassiveEffect =
  | { kind: 'flat'; stat: DerivedBonusKey; amount: number }
  | { kind: 'maxHpPercent'; amount: number }
  | { kind: 'skill'; modifier: SkillModifierId; amount: number }
  /** % of a derived stat after its flat bonuses (weapon masteries, Fortified Shield). */
  | { kind: 'percent'; stat: PercentBonusKey; amount: number }
  /** A skill / combat modifier by key (skills/SkillMods): data, read by the rules that need it. */
  | { kind: 'mod'; key: string; amount: number };

/** `grid`: placed by its own grid cell (large trees) instead of along one of the four Drifter branches. */
export type PassiveBranch = 'center' | 'left' | 'right' | 'down' | 'grid';

/** An icon of another sheet than the Drifter's: the Vanguard's 64-icon passive atlas, or its 8 active-skill icons. */
export interface PassiveIconRef {
  sheet: 'vanguard' | 'vanguard_skills';
  frame: number;
}
export type PassiveNodeIcon = PassiveIconId | PassiveIconRef;

export interface PassiveNodeDefinition {
  id: string;
  icon: PassiveNodeIcon;
  maxRank: number;
  branch: PassiveBranch;
  /** 0 = center, 1..3 = outward along the branch. */
  step: number;
  /** Node that must be ranked first (null = the center); how far: `requiresRank`. */
  requires: string | null;
  /** Rank `requires` needs before this node opens (absent = 1). The Vanguard: 3, or all ranks of a smaller node. */
  requiresRank?: number;
  /** Effect of each rank (summed per rank). */
  effects: readonly PassiveEffect[];
  /** Grid cell in the window (branch 'grid' and the centre of a grid tree). */
  grid?: { col: number; row: number };
  /** The node its connecting line comes from (absent: `requires`). In the Vanguard tree it is also the prerequisite. */
  drawFrom?: string | null;
  /** The group / branch it belongs to ("cleaving_strike", "martial_mastery" ...). */
  group?: string;
  /** Its effects apply only with this weapon type in hand (ranks are kept whatever is held). */
  weapon?: WeaponType;
}

export interface PassiveTreeDefinition {
  id: PassiveTreeId;
  /** Mandatory center node: the first point must go here. */
  centerId: string;
  nodes: readonly PassiveNodeDefinition[];
  /** Points granted: one per level up to this level. */
  levelRewardsUntil: number;
  /**
   * Levels up to this one give no point of their own (absent = 0: the Drifter earns from Lv.1). A Class 1 tree
   * starts at Lv.10 with the one-time class-change points and earns 1 per level above it.
   */
  levelRewardsFrom?: number;
}

const flat = (stat: DerivedBonusKey, amount: number): PassiveEffect => ({ kind: 'flat', stat, amount });

export const DRIFTER_TREE: PassiveTreeDefinition = {
  id: 'drifter',
  centerId: 'drifters_resolve',
  levelRewardsUntil: 10,
  nodes: [
    { id: 'drifters_resolve', icon: 'crossed_swords', maxRank: 1, branch: 'center', step: 0, requires: null, effects: [flat('meleeAtk', 3), flat('maxHp', 5)] },
    // left: offence
    { id: 'combat_training', icon: 'sword', maxRank: 2, branch: 'left', step: 1, requires: 'drifters_resolve', effects: [flat('meleeAtk', 3)] },
    { id: 'precision', icon: 'crosshair', maxRank: 2, branch: 'left', step: 2, requires: 'combat_training', effects: [flat('hit', 5)] },
    { id: 'power_strike', icon: 'impact', maxRank: 2, branch: 'left', step: 3, requires: 'precision', effects: [{ kind: 'skill', modifier: 'singleTargetSkillDamagePercent', amount: 5 }] },
    // right: defence
    { id: 'basic_guard', icon: 'shield', maxRank: 2, branch: 'right', step: 1, requires: 'drifters_resolve', effects: [flat('def', 3), flat('mdef', 3)] },
    { id: 'vitality', icon: 'heart', maxRank: 2, branch: 'right', step: 2, requires: 'basic_guard', effects: [{ kind: 'maxHpPercent', amount: 5 }] },
    { id: 'recovery', icon: 'medical_cross', maxRank: 2, branch: 'right', step: 3, requires: 'vitality', effects: [{ kind: 'skill', modifier: 'healPercent', amount: 10 }] },
    // down: mobility
    { id: 'swiftness', icon: 'feather', maxRank: 2, branch: 'down', step: 1, requires: 'drifters_resolve', effects: [flat('aspdPercent', 2)] }, // ASPD +2 % per rank
    { id: 'evasion', icon: 'eye', maxRank: 2, branch: 'down', step: 2, requires: 'swiftness', effects: [flat('flee', 4)] },
    { id: 'opportunity', icon: 'star', maxRank: 2, branch: 'down', step: 3, requires: 'evasion', effects: [flat('critRate', 1)] },
  ],
};

export const PASSIVE_TREES: Readonly<Record<PassiveTreeId, PassiveTreeDefinition>> = {
  drifter: DRIFTER_TREE,
  vanguard: VANGUARD_TREE,
};

export function passiveNode(tree: PassiveTreeDefinition, id: string): PassiveNodeDefinition | undefined {
  return tree.nodes.find((n) => n.id === id);
}

/** Passive points a tree's level rewards have granted at `level` (Drifter: 1 per level 1..10). */
export function levelRewardPoints(tree: PassiveTreeDefinition, level: number): number {
  return Math.max(0, Math.min(Math.floor(level), tree.levelRewardsUntil) - (tree.levelRewardsFrom ?? 0));
}

/**
 * Points a NEW class tree receives once when the character changes class (future Class 1 change).
 * Not reachable in play yet: no class change exists (a Vanguard test character is made in code - dev/VanguardFixture).
 */
export const CLASS_CHANGE_PASSIVE_POINTS = 10;
