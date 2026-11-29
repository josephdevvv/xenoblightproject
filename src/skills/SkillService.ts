import type { CharacterData } from '../data/CharacterData';
import { createSkills, hasLearned, learnSkill, skillLevelOf, withSkillLevel, type SkillsState } from './LearnedSkills';
import type { SkillId } from './SkillDefinitions';

type Listener = (character: CharacterData, skill: SkillId) => void;
const listeners = new Set<Listener>();

/** The single place that changes which skills a character has learned (skill scrolls). Never unlearns. */
export const SkillService = {
  state(character: CharacterData): SkillsState {
    return character.skills ?? createSkills();
  },

  isLearned(character: CharacterData, id: string): boolean {
    return hasLearned(character.skills, id);
  },

  /** Learns a skill for good. False = already learned or unknown (nothing changes). */
  learn(character: CharacterData, id: SkillId): boolean {
    const next = learnSkill(this.state(character), id);
    if (!next) return false;
    character.skills = next;
    for (const l of listeners) l(character, id);
    return true;
  },

  /** A learned skill's level (1..5; 1 until something raises it). */
  level(character: CharacterData, id: string): number {
    return skillLevelOf(character.skills, id);
  },

  /**
   * Sets a learned skill's level (1..5). Nothing in normal play calls this yet (Skill EXP has no rules so far): it is
   * the one place a level is written, used today by the code-made test characters. False = nothing changed.
   */
  setLevel(character: CharacterData, id: SkillId, level: number): boolean {
    const next = withSkillLevel(this.state(character), id, level);
    if (!next) return false;
    character.skills = next;
    return true;
  },

  onLearned(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
