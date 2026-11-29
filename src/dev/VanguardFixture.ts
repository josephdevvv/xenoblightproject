import { classDefinition } from '../classes/ClassDefinitions';
import type { Gender } from '../data/AppearanceCatalog';
import { createCharacterData, type CharacterData } from '../data/CharacterData';
import { createInventory } from '../inventory/InventoryState';
import { registerItemFixtures } from '../items/ItemCatalog';
import type { ItemDefinition } from '../items/ItemDefinition';
import { changeClassTree, syncLevelRewards } from '../passives/PassiveProgress';
import { classLevelCap } from '../progression/ClassLevelCaps';
import { skillsOfClass, type SkillId } from '../skills/SkillDefinitions';
import { SkillService } from '../skills/SkillService';
import { CharacterStatusService } from '../status/CharacterStatusService';

/**
 * CODE-ONLY test fixtures for the Vanguard (Class 1). Nothing in the game imports this file: there is no class
 * change, no Vanguard weapon item and no skill scroll yet, so a Vanguard can only be made here - by the automated
 * tests, or by a developer importing this module by hand in a dev build. No UI, no command, no NPC, no shop leads to
 * it, and nothing here is added to the production item / skill / quest data.
 *
 *   createVanguardTestCharacter  a Vanguard at a level (10-50) with the class's passive points, its 8 skills learned
 *                                at chosen skill levels, optionally holding a test weapon
 *   VANGUARD_TEST_WEAPONS        two bare weapon definitions (a Greatsword, a Sword & Shield) with no bonuses - they
 *                                exist only while installVanguardFixtures() is active (an overlay on the item lookup)
 */
export type VanguardTestWeapon = 'greatsword' | 'sword_shield';

const bare = (id: string, weaponType: VanguardTestWeapon): ItemDefinition => ({
  id,
  category: 'equipment',
  equipmentSlot: 'weapon',
  weaponType,
  requiredLevel: 10,
  bonuses: { physicalAtk: 0, magicAtk: 0 },
  additionalStats: {},
  specialEffects: [],
  stackable: false,
  // (no Vanguard weapon icon exists yet: the fixture is never shown - any existing image keeps the definition valid)
  icon: { url: 'assets/ui/passive_tree/vanguard/vanguard_v3_passive_atlas_256x256.png', width: 256, height: 256 },
});

export const VANGUARD_TEST_WEAPON_IDS: Readonly<Record<VanguardTestWeapon, string>> = { greatsword: 'fixture_vanguard_greatsword', sword_shield: 'fixture_vanguard_sword_shield' };

export const VANGUARD_TEST_WEAPONS: readonly ItemDefinition[] = [bare(VANGUARD_TEST_WEAPON_IDS.greatsword, 'greatsword'), bare(VANGUARD_TEST_WEAPON_IDS.sword_shield, 'sword_shield')];

/** Makes the two test weapons known to the item lookup. Returns the function that removes them again. */
export function installVanguardFixtures(): () => void {
  return registerItemFixtures(VANGUARD_TEST_WEAPONS);
}

/** Puts a test weapon in the weapon slot (null: empties it). The fixtures must be installed. */
export function holdTestWeapon(character: CharacterData, weapon: VanguardTestWeapon | null): void {
  const inventory = character.inventory!;
  character.inventory = { ...inventory, equipment: { ...inventory.equipment, weapon: weapon ? { itemId: VANGUARD_TEST_WEAPON_IDS[weapon], instanceId: `fixture-${weapon}` } : null } };
  CharacterStatusService.refresh(character);
}

export interface VanguardTestOptions {
  name?: string;
  gender?: Gender;
  hairstyleId?: string;
  hairColorId?: string;
  /** 10..50 (default: the class's starting level, 10). */
  level?: number;
  weapon?: VanguardTestWeapon | null;
  /** One level for every skill, or per skill (default 1). */
  skillLevel?: number | Partial<Record<SkillId, number>>;
}

/**
 * A Vanguard test character: the class's outfit and Base Status, its level (stat points as every level-up gives
 * them), the Vanguard passive tree active with its points (10 at Lv.10, +1 per level, 50 at Lv.50, none spent), and
 * all 8 skills learned. It is NOT a converted Drifter and no class-change rule is involved.
 */
export function createVanguardTestCharacter(o: VanguardTestOptions = {}): CharacterData {
  const cls = classDefinition('vanguard');
  const gender = o.gender ?? 'male';
  const c = createCharacterData(o.name ?? 'Vanguard', { gender, hairstyleId: o.hairstyleId ?? 'bald', hairColorId: o.hairColorId });
  c.classId = cls.id;
  c.appearance = { ...c.appearance, outfitId: cls.outfitId };
  CharacterStatusService.startNew(c);
  // nothing worn or carried: its numbers are the class's own (a Drifter's starting gear is not a Vanguard's)
  c.inventory = createInventory();
  const level = Math.min(classLevelCap(cls.id), Math.max(cls.startingLevel, Math.floor(o.level ?? cls.startingLevel)));
  CharacterStatusService.setLevel(c, level);
  // the Vanguard tree with its points for this level; the first-point tutorial belongs to the Drifter
  const passives = changeClassTree(c.passives!, 'vanguard');
  passives.tutorial = 'done';
  syncLevelRewards(passives, level);
  c.passives = passives;
  for (const id of skillsOfClass(cls.id)) {
    SkillService.learn(c, id);
    const skillLevel = typeof o.skillLevel === 'number' ? o.skillLevel : (o.skillLevel?.[id] ?? 1);
    if (skillLevel > 1) SkillService.setLevel(c, id, skillLevel);
  }
  if (o.weapon) holdTestWeapon(c, o.weapon);
  else CharacterStatusService.refresh(c);
  return c;
}
