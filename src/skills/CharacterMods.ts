import type { CharacterData } from '../data/CharacterData';
import { passiveMods } from '../passives/PassiveProgress';
import { heldWeaponType } from '../status/CharacterStatusService';
import { combineMods, type ModMap } from './SkillMods';

/**
 * A character's skill / combat modifiers right now, from every source that exists (SkillMods): the active passive
 * tree, with weapon nodes counted only while their weapon is in hand. A later source (equipment, a Mutation tree, a
 * boss skill) is one more map in this sum - nothing that reads the modifiers changes.
 */
export function characterMods(character: CharacterData): ModMap {
  return combineMods(passiveMods(character.passives, { weapon: heldWeaponType(character) }));
}
