import type { SkillId } from '../skills/SkillDefinitions';
import { createItemCatalog, type ItemDefinition } from './ItemDefinition';

/** A monster loot item: 32 x 32 icon under assets/items/loot, stackable, sold for `sellPrice` Gold. */
function loot(id: string, icon: string, sellPrice: number): ItemDefinition {
  return {
    id,
    category: 'loot',
    equipmentSlot: null,
    weaponType: null,
    requiredLevel: 1,
    bonuses: { physicalAtk: 0, magicAtk: 0 },
    additionalStats: {},
    specialEffects: [],
    stackable: true,
    icon: { url: `assets/items/loot/${icon}`, width: 32, height: 32 },
    sellPrice,
  };
}

/** The Vanguard skills that have a tome, in the Skill window's order. */
export const VANGUARD_TOME_SKILLS = ['cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave', 'war_cry', 'iron_will'] as const satisfies readonly SkillId[];

/** Item id of a skill's tome (tome_cleaving_strike). */
export function tomeItemId(skill: SkillId): string {
  return `tome_${skill}`;
}

/** Every item of the game. Definitions only: who gets them is decided elsewhere (quest rewards, StartingEquipment). */
const DEFINITIONS: readonly ItemDefinition[] = [
  {
    id: 'weapon_rusty_dagger',
    category: 'equipment',
    equipmentSlot: 'weapon',
    weaponType: 'dagger',
    requiredLevel: 1,
    bonuses: { physicalAtk: 4, magicAtk: 0 },
    additionalStats: {},
    specialEffects: [],
    stackable: false,
    icon: { url: 'assets/items/weapons/rusty_dagger_icon_32x32.png', width: 32, height: 32 },
  },
  {
    // the Vanguard's starter equipment: given when a Drifter becomes a Vanguard (classes/ClassChange)
    id: 'vanguard_wood_sword_shield',
    category: 'equipment',
    equipmentSlot: 'weapon',
    weaponType: 'sword_shield',
    requiredLevel: 10,
    bonuses: { physicalAtk: 5, magicAtk: 0 },
    additionalStats: { def: 5 },
    specialEffects: [],
    stackable: false,
    icon: { url: 'assets/items/weapons/wood_sword_shield_icon_32x32.png', width: 32, height: 32 },
  },
  {
    id: 'vanguard_iron_greatsword',
    category: 'equipment',
    equipmentSlot: 'weapon',
    weaponType: 'greatsword',
    requiredLevel: 10,
    bonuses: { physicalAtk: 10, magicAtk: 0 },
    additionalStats: {},
    specialEffects: [],
    stackable: false,
    icon: { url: 'assets/items/weapons/iron_greatsword_icon_32x32.png', width: 32, height: 32 },
  },
  {
    // the Vanguard's armor, given with the two starter weapons when a Drifter becomes a Vanguard
    id: 'vanguard_armor',
    category: 'equipment',
    equipmentSlot: 'armor',
    weaponType: null,
    requiredLevel: 10,
    bonuses: { physicalAtk: 0, magicAtk: 0 },
    additionalStats: { def: 8 },
    specialEffects: [],
    stackable: false,
    icon: { url: 'assets/items/armor/vanguard_armor_icon_32x32.png', width: 32, height: 32 },
  },
  {
    // starter armor, worn by every new character (StartingEquipment); DEF +1 through the derived stats
    id: 'armor_worn_cloth',
    category: 'equipment',
    equipmentSlot: 'armor',
    weaponType: null,
    requiredLevel: 1,
    bonuses: { physicalAtk: 0, magicAtk: 0 },
    additionalStats: { def: 1 },
    specialEffects: [],
    stackable: false,
    icon: { url: 'assets/items/armor/old_cloth_armor_icon_32x32.png', width: 32, height: 32 },
  },
  {
    // first consumable: Tutorial Quest 03 gives 20; used from the Inventory or the hotbar
    id: 'consumable_red_healing_potion',
    category: 'consumable',
    equipmentSlot: null,
    weaponType: null,
    requiredLevel: 1,
    bonuses: { physicalAtk: 0, magicAtk: 0 },
    additionalStats: {},
    specialEffects: [],
    stackable: true,
    icon: { url: 'assets/items/consumables/small_red_healing_potion_16x16.png', width: 16, height: 16 },
    use: { restoreHp: 50 },
    // sold back to a shop that buys items (the Potion Merchant buys it at 1 Gold)
    sellPrice: 1,
  },
  {
    // the stronger HP potion: 200 HP (never past Max HP); sold by the Potion Merchant in Dawnkeep for 2 Gold, bought
    // back for 1. Same use, cooldown, stacking and Q slot as the Red Healing Potion (all driven by `use.restoreHp`).
    id: 'consumable_yellow_healing_potion',
    category: 'consumable',
    equipmentSlot: null,
    weaponType: null,
    requiredLevel: 1,
    bonuses: { physicalAtk: 0, magicAtk: 0 },
    additionalStats: {},
    specialEffects: [],
    stackable: true,
    // the supplied 16 x 16 icon (art-source/items/yellow_healing_potion_16x16.png), every pixel doubled
    icon: { url: 'assets/items/consumables/yellow_healing_potion_32x32.png', width: 32, height: 32 },
    use: { restoreHp: 200 },
    sellPrice: 1,
  },
  {
    // second consumable: 30 % of max SP; goes on the E potion slot (not given anywhere yet)
    id: 'consumable_sp_recovery_potion',
    category: 'consumable',
    equipmentSlot: null,
    weaponType: null,
    requiredLevel: 1,
    bonuses: { physicalAtk: 0, magicAtk: 0 },
    additionalStats: {},
    specialEffects: [],
    stackable: true,
    icon: { url: 'assets/items/consumables/sp_recovery_potion_32x32.png', width: 32, height: 32 },
    use: { restoreSpPercent: 30 },
    // sold back to a shop that buys items (the Potion Merchant buys it at 1 Gold)
    sellPrice: 1,
  },
  {
    // skill scroll: used from the Inventory (USE), teaches drifter_lv1 for good
    id: 'scroll_power_thrust',
    category: 'skill_scroll',
    equipmentSlot: null,
    weaponType: null,
    requiredLevel: 1,
    bonuses: { physicalAtk: 0, magicAtk: 0 },
    additionalStats: {},
    specialEffects: [],
    stackable: false, // one per slot (like equipment)
    icon: { url: 'assets/items/scrolls/scroll_power_thrust_32x32.png', width: 32, height: 32 },
    teaches: 'drifter_lv1',
  },
  {
    // skill scroll: used from the Inventory (USE), teaches drifter_heal for good
    id: 'scroll_heal',
    category: 'skill_scroll',
    equipmentSlot: null,
    weaponType: null,
    requiredLevel: 1,
    bonuses: { physicalAtk: 0, magicAtk: 0 },
    additionalStats: {},
    specialEffects: [],
    stackable: false, // one per slot (like equipment)
    icon: { url: 'assets/items/scrolls/scroll_heal_32x32.png', width: 32, height: 32 },
    teaches: 'drifter_heal',
  },
  // The Vanguard's 8 skill tomes (sold by the Vanguard Master, shop/ShopDefinitions): USE teaches a Vanguard the
  // tome's skill at Lv.1 and uses the tome up (items/ConsumableUse.scrollProblem). One per slot, like the skill scrolls.
  ...VANGUARD_TOME_SKILLS.map((skill): ItemDefinition => ({
    id: tomeItemId(skill),
    category: 'skill_tome',
    equipmentSlot: null,
    weaponType: null,
    requiredLevel: 1,
    bonuses: { physicalAtk: 0, magicAtk: 0 },
    additionalStats: {},
    specialEffects: [],
    stackable: false,
    icon: { url: `assets/items/tomes/tome_${skill}_32x32.png`, width: 32, height: 32 },
    tomeOf: skill,
  })),
  // Monster loot (monsters/MonsterDrops): stacks, no use, sold to shops at its price
  loot('loot_insect_leg', 'mite_mandible.png', 1),
  loot('loot_mutant_pelt', 'mutant_pelt.png', 3),
  loot('loot_vulture_feather', 'blight_feather.png', 5),
  loot('loot_boar_tusk', 'bound_boar_tusk.png', 7),
];

export const ITEM_CATALOG = createItemCatalog(DEFINITIONS);

/**
 * Test fixtures only: item definitions that exist for as long as a test (or a developer, by hand) keeps them
 * registered - never part of the catalog, never saved in production data. Empty in the game.
 */
const FIXTURES = new Map<string, ItemDefinition>();

/** Registers fixture items for the lookup below. Returns the function that removes them again. */
export function registerItemFixtures(definitions: readonly ItemDefinition[]): () => void {
  for (const d of definitions) {
    if (ITEM_CATALOG.has(d.id)) throw new Error(`fixture item "${d.id}" would shadow a catalog item`);
    FIXTURES.set(d.id, d);
  }
  return () => {
    for (const d of definitions) FIXTURES.delete(d.id);
  };
}

export function itemDefinition(id: string): ItemDefinition | undefined {
  return ITEM_CATALOG.get(id) ?? FIXTURES.get(id);
}

/** Texture key of an item's icon. */
export function itemIconKey(id: string): string {
  return `item.icon.${id}`;
}
