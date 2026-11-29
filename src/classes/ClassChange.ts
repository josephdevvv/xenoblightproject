import { isApprovedCharacterSprite } from '../assets/CharacterSpriteManifest';
import { getCharacterSpriteId } from '../characters/CharacterAssetIds';
import type { CharacterData } from '../data/CharacterData';
import { InventoryService } from '../inventory/InventoryService';
import { grantOnce, hasGrant } from '../inventory/InventoryState';
import { changeClassTree, syncLevelRewards } from '../passives/PassiveProgress';
import { CharacterStatusService } from '../status/CharacterStatusService';
import { classDefinition, type ClassId } from './ClassDefinitions';

/**
 * Class change (pure rules, unit-tested): who may become which class, and the change itself. WHERE it is offered
 * (an NPC, a dialogue, later a quest) is not decided here - see dialogue/ClassChangeTalks.
 *
 * A rule: a character of class `from` at `requiredLevel` or above may become `to`. Only Drifter -> Vanguard exists.
 *
 * The change keeps the character as it is - level, EXP, allocated status points, inventory, equipment, learned
 * skills, quests, gold - and switches what the class decides:
 *   class id      -> its Base Status, base ASPD and level cap apply from now on (Drifter Lv.10 -> Vanguard cap Lv.50)
 *   outfit        -> the class's own character art, same gender / hairstyle / hair colour
 *   passive tree  -> the class's tree becomes active with its one-time points (the old tree's ranks stay saved but
 *                    stop applying), then +1 point per level above 10 as usual
 *
 * Rewards: a rule may give items with the change (the Vanguard's two starter weapons and its armor). They go straight into the
 * bag - once per character and rule (a grant id per item, kept in the save), so the flow can never pay twice. The
 * change is refused ('bagFull') while they do not all fit: nothing is changed and nothing is given, never half.
 * No skill is given.
 */
export interface ClassChangeRule {
  from: ClassId;
  to: ClassId;
  requiredLevel: number;
  /** Items put in the bag with the change, one of each. */
  rewards: readonly string[];
}

export const CLASS_CHANGES: readonly ClassChangeRule[] = [
  { from: 'drifter', to: 'vanguard', requiredLevel: 10, rewards: ['vanguard_wood_sword_shield', 'vanguard_iron_greatsword', 'vanguard_armor'] },
];

/** The grant id of a rule's reward item (once per character). */
export function classChangeGrantId(to: ClassId, itemId: string): string {
  return `class_change:${to}:${itemId}`;
}

/**
 * 'class': not the class this change starts from. 'level': too low. 'look': the new class has no art for this look.
 * 'bagFull': the rule's reward items do not all fit in the bag.
 */
export type ClassChangeCheck = 'ok' | 'class' | 'level' | 'look' | 'bagFull';

export function classChangeRule(to: ClassId): ClassChangeRule | null {
  return CLASS_CHANGES.find((r) => r.to === to) ?? null;
}

export function checkClassChange(character: CharacterData, to: ClassId): ClassChangeCheck {
  const rule = classChangeRule(to);
  if (!rule || character.classId !== rule.from) return 'class';
  if (character.status.level < rule.requiredLevel) return 'level';
  const look = { ...character.appearance, outfitId: classDefinition(to).outfitId };
  if (!isApprovedCharacterSprite(getCharacterSpriteId(look))) return 'look';
  return rewardsFit(character, rule) ? 'ok' : 'bagFull';
}

/** Would every reward of the rule that was not given yet fit in the bag now? */
function rewardsFit(character: CharacterData, rule: ClassChangeRule): boolean {
  let state = InventoryService.state(character);
  for (const itemId of rule.rewards) {
    const step = grantOnce(state, classChangeGrantId(rule.to, itemId), itemId, 1);
    if (step.ok) state = step.state;
    else if (step.error !== 'alreadyGranted') return false;
  }
  return true;
}

/** The rule's reward items this character has not received yet. */
export function pendingClassChangeRewards(character: CharacterData, to: ClassId): string[] {
  const rule = classChangeRule(to);
  return rule ? rule.rewards.filter((itemId) => !hasGrant(character.inventory, classChangeGrantId(to, itemId))) : [];
}

export function canChangeClass(character: CharacterData, to: ClassId): boolean {
  return checkClassChange(character, to) === 'ok';
}

/** Changes the class when the rule allows it. False: nothing was changed. */
export function changeClass(character: CharacterData, to: ClassId): boolean {
  if (!canChangeClass(character, to)) return false;
  const cls = classDefinition(to);
  // the rewards first (they were checked to fit): each once per character, straight into the bag
  for (const itemId of classChangeRule(to)?.rewards ?? []) InventoryService.grantOnce(character, { grantId: classChangeGrantId(to, itemId), itemId, quantity: 1 });
  character.classId = cls.id;
  character.appearance = { ...character.appearance, outfitId: cls.outfitId };
  if (character.passives) {
    const passives = changeClassTree(character.passives, cls.passiveTreeId);
    // the first-point tutorial belongs to the Drifter: never shown again on a class tree
    passives.tutorial = 'done';
    syncLevelRewards(passives, character.status.level);
    character.passives = passives;
  }
  CharacterStatusService.refresh(character);
  return true;
}
