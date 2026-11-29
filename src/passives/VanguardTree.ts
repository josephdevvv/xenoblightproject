import icons from './vanguardNodeIcons.json';
import type { WeaponType } from '../items/ItemDefinition';
import { buffModKey, MOD_KEYS, skillModKey } from '../skills/SkillMods';
import type { PassiveEffect, PassiveNodeDefinition, PassiveTreeDefinition } from './PassiveTree';

/**
 * The Vanguard (Class 1) passive tree - DATA from the Vanguard design, Combined V3 (pages 2 and 4-7): 64 nodes, one
 * shared point pool, names, effects per rank, rank limits and level requirements exactly as written there.
 *
 *   3   base        Vanguard (root), Greatsword Mastery, Sword & Shield Mastery
 *   22  Greatsword  Cleaving Strike 7, Crescent Slash 7, Earthshatter 8 (two separate final nodes)
 *   21  Sword & Shield  Shield Bash 7, Sword Tempest 7, Shield Shockwave 7
 *   7   shared      Martial Mastery (basic attacks, both weapons)
 *   4   shared      War Cry 2, Iron Will 2
 *   7   Sword & Shield  Retaliation (counter attack)
 *
 * PREREQUISITES - only what the design states (per-node prerequisites are listed there as "not locked yet", so none
 * were invented): the root comes first; the two weapon sides open from their Mastery (rank 1); Martial Mastery and the
 * buffs open from the root directly; every node has its own level requirement. Inside a branch the nodes are gated by
 * level only - the lines between them are layout, not rules. Retaliation sits on the Sword & Shield side (its Mastery).
 *
 * Weapon nodes act only while that weapon is in hand; ranks are kept when the weapon changes.
 *
 * Layout: a 19 x 7 grid in the Passive Tree window - Greatsword rows to the left, Sword & Shield rows to the right,
 * Martial Mastery above the root, the two buffs below it (the concept on page 2).
 */
type Row = readonly [id: string, maxRank: number, level: number, effects: readonly PassiveEffect[]];

const ICON_FRAME = new Map<string, number>(icons.nodes.map((n) => [n.id, (n.atlas_rect[1]! / 32) * icons.grid[0]! + n.atlas_rect[0]! / 32]));
/** Node ids that differ from the icon pack's (the Drifter tree already has a "precision"). */
const ICON_ID: Readonly<Record<string, string>> = { martial_precision: 'precision' };

/** Atlas frame of a supplied Vanguard icon, by its node id. */
export function vanguardIconFrame(nodeId: string): number {
  const frame = ICON_FRAME.get(ICON_ID[nodeId] ?? nodeId);
  if (frame === undefined) throw new Error(`Vanguard passive icon missing: ${nodeId}`);
  return frame;
}

export const VANGUARD_ICON_SHEET = { url: 'assets/ui/passive_tree/vanguard/vanguard_v3_passive_atlas_256x256.png', frameSize: 32, columns: icons.grid[0]!, rows: icons.grid[1]! } as const;

const mod = (key: string, amount: number): PassiveEffect => ({ kind: 'mod', key, amount });
const dmg = (skill: string, n: number): PassiveEffect => mod(skillModKey(skill, 'damagePercent'), n);
const sp = (skill: string): PassiveEffect => mod(skillModKey(skill, 'spCostPercent'), -5);
const ignoreDef = (skill: string): PassiveEffect => mod(skillModKey(skill, 'ignoreDefPercent'), 2);
const crowd = (skill: string): PassiveEffect => mod(skillModKey(skill, 'crowdDamagePercent'), 2);
const area = (skill: string): PassiveEffect => mod(skillModKey(skill, 'aoeUpgrade'), 1);

function node(id: string, maxRank: number, level: number, effects: readonly PassiveEffect[], o: { col: number; row: number; requires: string | null; drawFrom: string | null; group: string; weapon?: WeaponType; step: number }): PassiveNodeDefinition {
  const frame = ICON_FRAME.get(ICON_ID[id] ?? id);
  if (frame === undefined) throw new Error(`Vanguard passive icon missing: ${id}`);
  return {
    id,
    icon: { sheet: 'vanguard', frame },
    maxRank,
    branch: o.requires === null ? 'center' : 'grid',
    step: o.step,
    requires: o.requires,
    effects,
    levelRequired: level,
    grid: { col: o.col, row: o.row },
    drawFrom: o.drawFrom,
    group: o.group,
    ...(o.weapon ? { weapon: o.weapon } : {}),
  };
}

/** A branch laid out along one grid row, outward from its entry node. */
function branch(group: string, weapon: WeaponType, entry: string, row: number, startCol: number, dir: 1 | -1, rows: readonly Row[]): PassiveNodeDefinition[] {
  return rows.map(([id, maxRank, level, effects], i) =>
    node(id, maxRank, level, effects, { col: startCol + dir * i, row, requires: entry, drawFrom: i === 0 ? entry : rows[i - 1]![0], group, weapon, step: 2 }),
  );
}

const ROOT = 'vanguard';
const GS = 'greatsword_mastery';
const SS = 'sword_shield_mastery';

const NODES: PassiveNodeDefinition[] = [
  // ---- base (page 2)
  node(ROOT, 1, 10, [{ kind: 'maxHpPercent', amount: 1 }], { col: 9, row: 3, requires: null, drawFrom: null, group: 'base', step: 0 }),
  node(GS, 5, 10, [{ kind: 'percent', stat: 'meleeAtk', amount: 1 }], { col: 7, row: 3, requires: ROOT, drawFrom: ROOT, group: 'base', weapon: 'greatsword', step: 1 }),
  node(SS, 5, 10, [{ kind: 'percent', stat: 'meleeAtk', amount: 1 }], { col: 11, row: 3, requires: ROOT, drawFrom: ROOT, group: 'base', weapon: 'sword_shield', step: 1 }),

  // ---- Greatsword (page 4)
  ...branch('cleaving_strike', 'greatsword', GS, 1, 6, -1, [
    ['focused_cleave', 5, 10, [dmg('cleaving_strike', 1)]],
    ['heavy_cleave', 5, 15, [dmg('cleaving_strike', 2)]],
    ['efficient_strike', 5, 20, [sp('cleaving_strike')]],
    ['armor_breaker', 5, 25, [ignoreDef('cleaving_strike')]],
    ['execution_mastery', 5, 35, [dmg('cleaving_strike', 3)]],
    ['brutal_strike', 4, 45, [dmg('cleaving_strike', 5)]],
    // provisional in V3: a plain damage bonus (a single-target combo mechanic may replace it later)
    ['executioner', 1, 50, [dmg('cleaving_strike', 10)]],
  ]),
  ...branch('crescent_slash', 'greatsword', GS, 3, 6, -1, [
    ['crescent_mastery', 5, 10, [dmg('crescent_slash', 1)]],
    ['heavy_sweep', 5, 15, [dmg('crescent_slash', 2)]],
    ['efficient_sweep', 5, 20, [sp('crescent_slash')]],
    ['crowd_slayer', 5, 25, [crowd('crescent_slash')]],
    ['crescent_expert', 5, 35, [dmg('crescent_slash', 3)]],
    ['sweeping_force', 4, 45, [dmg('crescent_slash', 5)]],
    ['grand_crescent', 1, 50, [area('crescent_slash')]],
  ]),
  ...branch('earthshatter', 'greatsword', GS, 5, 6, -1, [
    ['crushing_impact', 5, 10, [dmg('earthshatter', 1)]],
    ['heavy_impact', 5, 15, [dmg('earthshatter', 2)]],
    ['efficient_leap', 5, 20, [sp('earthshatter')]],
    ['seismic_force', 5, 25, [crowd('earthshatter')]],
    ['ground_breaker', 5, 35, [dmg('earthshatter', 3)]],
    ['earthshatter_mastery', 3, 45, [dmg('earthshatter', 5)]],
    ['titans_leap', 1, 50, [mod(skillModKey('earthshatter', 'castRange'), 1)]],
  ]),
  // the second final node of Earthshatter, chosen separately from Titan's Leap
  node('cataclysm', 1, 50, [area('earthshatter')], { col: 1, row: 6, requires: GS, drawFrom: 'earthshatter_mastery', group: 'earthshatter', weapon: 'greatsword', step: 2 }),

  // ---- Sword & Shield (page 5)
  ...branch('shield_bash', 'sword_shield', SS, 0, 12, 1, [
    ['shield_impact', 5, 10, [dmg('shield_bash', 1)]],
    ['heavy_bash', 5, 15, [dmg('shield_bash', 2)]],
    ['efficient_bash', 5, 20, [sp('shield_bash')]],
    ['armor_crush', 5, 25, [ignoreDef('shield_bash')]],
    ['crushing_shield', 5, 35, [dmg('shield_bash', 3)]],
    ['shield_expert', 4, 45, [dmg('shield_bash', 5)]],
    // provisional in V3, like Executioner
    ['juggernaut', 1, 50, [dmg('shield_bash', 10)]],
  ]),
  ...branch('sword_tempest', 'sword_shield', SS, 2, 12, 1, [
    ['tempest_training', 5, 10, [dmg('sword_tempest', 1)]],
    ['sweeping_blade', 5, 15, [dmg('sword_tempest', 2)]],
    ['efficient_tempest', 5, 20, [sp('sword_tempest')]],
    ['crowd_assault', 5, 25, [crowd('sword_tempest')]],
    ['tempest_mastery', 5, 35, [dmg('sword_tempest', 3)]],
    ['rapid_sweep', 4, 45, [dmg('sword_tempest', 5)]],
    ['grand_tempest', 1, 50, [area('sword_tempest')]],
  ]),
  ...branch('shield_shockwave', 'sword_shield', SS, 4, 12, 1, [
    ['shockwave_training', 5, 10, [dmg('shield_shockwave', 1)]],
    ['heavy_shockwave', 5, 15, [dmg('shield_shockwave', 2)]],
    ['efficient_shockwave', 5, 20, [sp('shield_shockwave')]],
    ['surrounded', 5, 25, [crowd('shield_shockwave')]],
    ['shockwave_mastery', 5, 35, [dmg('shield_shockwave', 3)]],
    ['crushing_force', 4, 45, [dmg('shield_shockwave', 5)]],
    ['grand_shockwave', 1, 50, [area('shield_shockwave')]],
  ]),

  // ---- Retaliation (page 7): Sword & Shield only
  ...branch('retaliation', 'sword_shield', SS, 6, 12, 1, [
    ['retaliation', 5, 10, [mod(MOD_KEYS.counterChance, 1)]],
    ['fortified_shield', 5, 15, [{ kind: 'percent', stat: 'def', amount: 1 }, { kind: 'percent', stat: 'mdef', amount: 1 }]],
    ['punishing_counter', 5, 20, [mod(MOD_KEYS.counterDamagePercent, 5)]],
    ['counter_instinct', 5, 25, [mod(MOD_KEYS.counterChance, 2)]],
    ['iron_fortress', 5, 35, [mod(MOD_KEYS.incomingDamageReductionPercent, 1)]],
    ['vengeance', 4, 45, [mod(MOD_KEYS.counterDamagePercent, 10)]],
    ['unbreakable_guardian', 1, 50, [mod(MOD_KEYS.counterChance, 5), mod(MOD_KEYS.counterIcdMs, -500)]],
  ]),

  // ---- Martial Mastery (page 6): basic attacks with either weapon, straight from the root
  node('weapon_training', 5, 10, [mod(MOD_KEYS.basicDamagePercent, 1)], { col: 9, row: 2, requires: ROOT, drawFrom: ROOT, group: 'martial_mastery', step: 2 }),
  node('martial_proficiency', 5, 15, [mod(MOD_KEYS.basicDamagePercent, 2)], { col: 9, row: 1, requires: ROOT, drawFrom: 'weapon_training', group: 'martial_mastery', step: 2 }),
  node('battle_rhythm', 5, 20, [{ kind: 'flat', stat: 'aspd', amount: 1 }], { col: 8, row: 1, requires: ROOT, drawFrom: 'martial_proficiency', group: 'martial_mastery', step: 2 }),
  node('martial_precision', 5, 25, [mod(MOD_KEYS.basicCritRate, 1)], { col: 10, row: 1, requires: ROOT, drawFrom: 'martial_proficiency', group: 'martial_mastery', step: 2 }),
  node('relentless_assault', 5, 35, [mod(MOD_KEYS.basicDamagePercent, 3)], { col: 8, row: 0, requires: ROOT, drawFrom: 'battle_rhythm', group: 'martial_mastery', step: 2 }),
  node('martial_expert', 4, 45, [mod(MOD_KEYS.basicDamagePercent, 3)], { col: 10, row: 0, requires: ROOT, drawFrom: 'martial_precision', group: 'martial_mastery', step: 2 }),
  node('weapon_grandmaster', 1, 50, [mod(MOD_KEYS.basicDamagePercent, 8)], { col: 9, row: 0, requires: ROOT, drawFrom: 'martial_proficiency', group: 'martial_mastery', step: 2 }),

  // ---- War Cry / Iron Will passives (page 6): shared, from the root
  node('lasting_fury', 5, 15, [mod(buffModKey('war_cry', 'durationMs'), 12_000)], { col: 8, row: 4, requires: ROOT, drawFrom: ROOT, group: 'war_cry', step: 2 }),
  node('enhanced_fury', 5, 30, [mod(buffModKey('war_cry', 'effectPercent'), 10)], { col: 8, row: 5, requires: ROOT, drawFrom: 'lasting_fury', group: 'war_cry', step: 2 }),
  node('lasting_defense', 5, 15, [mod(buffModKey('iron_will', 'durationMs'), 12_000)], { col: 10, row: 4, requires: ROOT, drawFrom: ROOT, group: 'iron_will', step: 2 }),
  node('enhanced_defense', 5, 30, [mod(buffModKey('iron_will', 'effectPercent'), 10)], { col: 10, row: 5, requires: ROOT, drawFrom: 'lasting_defense', group: 'iron_will', step: 2 }),
];

export const VANGUARD_TREE_GRID = { columns: 19, rows: 7 } as const;

export const VANGUARD_TREE: PassiveTreeDefinition = {
  id: 'vanguard',
  centerId: ROOT,
  nodes: NODES,
  // the 10 points of the class change (Lv.10), then 1 per level up to Lv.50: 50 in all
  levelRewardsFrom: 10,
  levelRewardsUntil: 50,
};
