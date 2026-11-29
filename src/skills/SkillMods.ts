/**
 * Skill / combat modifiers - one flat table of numbers by key (pure, unit-tested). Every source that changes how a
 * skill, a basic attack, a buff or a counter behaves (class passives now; equipment, Mutation / subclass passives and
 * boss skills later) produces a ModMap; maps are added together and the rules read what they need. A new source or a
 * new modifier is DATA: a key and an amount - no rule has to know who gave it.
 *
 * Keys (amounts add up; percentages are percentage points of the base value):
 *
 *   skill.<skillId>.damagePercent       + % of the skill's damage
 *   skill.<skillId>.crowdDamagePercent  + % more when the cast hits at least the skill's crowd threshold
 *   skill.<skillId>.spCostPercent       % of the SP cost (negative = cheaper)
 *   skill.<skillId>.cooldownPercent     % of the cooldown (negative = shorter)          - prepared, no source yet
 *   skill.<skillId>.ignoreDefPercent    % of the target's DEF ignored
 *   skill.<skillId>.hitCount            extra hits per target                              - prepared, no source yet
 *   skill.<skillId>.castRange           + tiles of cast range (Titan's Leap)
 *   skill.<skillId>.aoeUpgrade          >= 1: the skill's enlarged footprint (3x1 -> 3x2, 3x3 -> 5x5)
 *   basic.damagePercent                 + % of basic attack damage (never skills, never counters)
 *   basic.critRate                      + percentage points of crit rate on basic attacks
 *   buff.<buffId>.durationMs            + ms of the buff's duration
 *   buff.<buffId>.effectPercent         + % of the buff's own value (10 = the buff is 10 % stronger)
 *   counter.chance                      + percentage points of counter chance
 *   counter.damagePercent               + % of counter damage
 *   counter.icdMs                       ms added to the counter's internal cooldown (negative = shorter)
 *   incoming.damageReductionPercent     % of incoming direct damage removed after DEF
 *
 * Nothing here is tied to the weapon a skill was designed for: a Greatsword defensive modifier or a Sword & Shield
 * offensive one is just another key from another source.
 */
export type ModMap = Readonly<Record<string, number>>;

export const NO_MODS: ModMap = Object.freeze({});

export function mod(mods: ModMap | undefined, key: string): number {
  const v = mods?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** Adds modifier maps together (same key: summed). */
export function combineMods(...maps: readonly (ModMap | undefined)[]): ModMap {
  const out: Record<string, number> = {};
  for (const m of maps) {
    if (!m) continue;
    for (const [key, value] of Object.entries(m)) if (Number.isFinite(value) && value !== 0) out[key] = (out[key] ?? 0) + value;
  }
  return out;
}

export const skillModKey = (skillId: string, name: 'damagePercent' | 'crowdDamagePercent' | 'spCostPercent' | 'cooldownPercent' | 'ignoreDefPercent' | 'hitCount' | 'castRange' | 'aoeUpgrade'): string => `skill.${skillId}.${name}`;
export const buffModKey = (buffId: string, name: 'durationMs' | 'effectPercent'): string => `buff.${buffId}.${name}`;

export const MOD_KEYS = {
  basicDamagePercent: 'basic.damagePercent',
  basicCritRate: 'basic.critRate',
  counterChance: 'counter.chance',
  counterDamagePercent: 'counter.damagePercent',
  counterIcdMs: 'counter.icdMs',
  incomingDamageReductionPercent: 'incoming.damageReductionPercent',
} as const;

/** What a modifier key is about, for descriptions: { scope, id, name } ("skill", "cleaving_strike", "damagePercent"). */
export function parseModKey(key: string): { scope: string; id: string | null; name: string } {
  const parts = key.split('.');
  return parts.length === 3 ? { scope: parts[0]!, id: parts[1]!, name: parts[2]! } : { scope: parts[0] ?? '', id: null, name: parts[1] ?? '' };
}
