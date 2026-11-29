import type { CharacterData } from '../data/CharacterData';
import { createSkills, hasLearned, learnSkill, skillLevelOf, withSkillLevel, type SkillsState } from './LearnedSkills';
import type { SkillId } from './SkillDefinitions';
import { addSkillExp, skillProgress, trainingSkill, withTraining, type SkillExpResult, type SkillProgressView } from './SkillProgression';

type Listener = (character: CharacterData, skill: SkillId) => void;
type LevelListener = (character: CharacterData, skill: SkillId, level: number) => void;
const listeners = new Set<Listener>();
const levelListeners = new Set<LevelListener>();
/** Skill EXP or the training skill changed (the Skill window follows it). */
const progressListeners = new Set<(character: CharacterData) => void>();

/** The single place that changes a character's skills: learning (scrolls, tomes), Skill EXP and levels, training. */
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

  /** A learned skill's level (1..5): what every cast reads, so a new level applies to the next cast. */
  level(character: CharacterData, id: string): number {
    return skillLevelOf(character.skills, id);
  },

  /**
   * Sets a learned skill's level (1..5) directly - the code-made test characters only (normal play levels skills by
   * Skill EXP: gainSkillExp). False = nothing changed.
   */
  setLevel(character: CharacterData, id: SkillId, level: number): boolean {
    const next = withSkillLevel(this.state(character), id, level);
    if (!next) return false;
    character.skills = next;
    for (const l of progressListeners) l(character);
    return true;
  },

  /** Level, Skill EXP and what the next level needs. */
  progress(character: CharacterData, id: SkillId): SkillProgressView {
    return skillProgress(character.skills, id);
  },

  /** The skill that receives Skill EXP (null = none). */
  training(character: CharacterData): SkillId | null {
    return trainingSkill(character.skills);
  },

  /** Chooses the training skill (a learned skill with Skill EXP; null = none). Every skill keeps its level and EXP. */
  setTraining(character: CharacterData, id: SkillId | null): boolean {
    const next = withTraining(this.state(character), id);
    if (!next) return false;
    character.skills = next;
    for (const l of progressListeners) l(character);
    return true;
  },

  /** Adds Skill EXP to a skill (levels up by itself; nothing past the max level). null = it cannot take EXP. */
  gainSkillExp(character: CharacterData, id: SkillId, amount: number): SkillExpResult | null {
    const r = addSkillExp(this.state(character), id, amount);
    if (!r || r.gained <= 0) return r;
    character.skills = r.state;
    for (const l of progressListeners) l(character);
    if (r.levelsGained > 0) for (const l of levelListeners) l(character, id, r.level);
    return r;
  },

  onLearned(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  /** A skill reached a new level through Skill EXP (once per gain, with the level it is at now). */
  onLevelUp(listener: LevelListener): () => void {
    levelListeners.add(listener);
    return () => levelListeners.delete(listener);
  },

  onProgress(listener: (character: CharacterData) => void): () => void {
    progressListeners.add(listener);
    return () => progressListeners.delete(listener);
  },
};
