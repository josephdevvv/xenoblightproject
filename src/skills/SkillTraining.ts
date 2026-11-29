import type { BuffId } from '../combat/Buffs';
import { SKILL_DEFINITIONS, type SkillId } from './SkillDefinitions';
import { skillExpTable } from './SkillExpTables';

/**
 * When the training skill earns Skill EXP - pure rules (no Phaser), unit-tested. CombatSystem records which skills
 * damaged which monster and asks these rules when the player defeats it (once per monster death, the same kill
 * credit as Character EXP).
 *
 *  - Skill EXP = 100 % of the monster's EXP reward (MonsterExpRewards - every monster, present and future, by its own
 *    value). It is paid even when Character EXP is capped (Lv.50). Never for casting alone, never from quests.
 *  - An attack skill earns it when it really damaged the defeated monster during this encounter (a hit that took HP -
 *    a miss does not count). Any blow may finish the monster, a basic attack included. An area skill earns it once
 *    for each monster it damaged that dies.
 *  - A buff skill (War Cry, Iron Will) earns it for every monster the player defeats while that buff is running.
 *  - Only the training skill, and only a skill with an EXP table (no Drifter skill).
 *
 * An encounter ends when the monster dies (its record is taken), respawns (another life), goes home healed, the player
 * is defeated, or the map changes (a new CombatSystem): stale records are dropped then.
 */
export class SkillParticipation {
  private readonly byMonster = new Map<string, { life: number; skills: Set<SkillId> }>();

  /** `skill` damaged this monster in this life. */
  record(monsterId: string, life: number, skill: SkillId): void {
    const entry = this.byMonster.get(monsterId);
    if (entry && entry.life === life) entry.skills.add(skill);
    else this.byMonster.set(monsterId, { life, skills: new Set([skill]) });
  }

  /** The skills that damaged this monster in this life - and the record is gone (a death is paid once). */
  take(monsterId: string, life: number): ReadonlySet<SkillId> {
    const entry = this.byMonster.get(monsterId);
    this.byMonster.delete(monsterId);
    return entry && entry.life === life ? entry.skills : new Set();
  }

  /** Drops every record whose encounter is over: `current(id, life)` false = gone, another life, or healed. */
  prune(current: (monsterId: string, life: number) => boolean): void {
    for (const [id, entry] of this.byMonster) if (!current(id, entry.life)) this.byMonster.delete(id);
  }

  clear(): void {
    this.byMonster.clear();
  }

  get size(): number {
    return this.byMonster.size;
  }
}

/** Does the training skill earn Skill EXP for this defeated monster? */
export function trainingEarns(training: SkillId | null, damagedBy: ReadonlySet<SkillId>, buffActive: (id: BuffId) => boolean): boolean {
  if (!training || !skillExpTable(training)) return false;
  const def = SKILL_DEFINITIONS[training];
  if (def.kind === 'buff') return buffActive(def.buffId);
  return damagedBy.has(training);
}

/** Skill EXP for one defeated monster: 100 % of its EXP reward. */
export function skillExpFor(monsterExp: number): number {
  return Number.isFinite(monsterExp) ? Math.max(0, Math.floor(monsterExp)) : 0;
}
