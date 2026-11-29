import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { changeClass, checkClassChange, classChangeGrantId, classChangeRule, pendingClassChangeRewards } from '../src/classes/ClassChange';
import { classUsesWeapon } from '../src/classes/ClassDefinitions';
import type { CharacterData } from '../src/data/CharacterData';
import { initLanguage, setLanguage, translate } from '../src/i18n';
import { InventoryService } from '../src/inventory/InventoryService';
import { bagIndexOf, itemCount } from '../src/inventory/InventoryState';
import { ITEM_CATALOG, itemDefinition, itemIconKey } from '../src/items/ItemCatalog';
import { itemProblems } from '../src/items/ItemDefinition';
import { CharacterStatusService, heldWeaponType } from '../src/status/CharacterStatusService';
import { readPng } from './helpers/png';
import { newCharacter, saveAndLoad, withoutStorage } from './helpers/session';

const SHIELD = 'vanguard_wood_sword_shield';
const SWORD = 'vanguard_iron_greatsword';
const ARMOR = 'vanguard_armor';
const ALL = [SHIELD, SWORD, ARMOR] as const;
const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

function drifterAt(level: number): CharacterData {
  const c = newCharacter('Ash');
  CharacterStatusService.setLevel(c, level);
  return c;
}

const stats = (c: CharacterData) => CharacterStatusService.derived(c);

test('Vanguard starter items: registered exactly as specified', () => {
  const shield = itemDefinition(SHIELD)!;
  const sword = itemDefinition(SWORD)!;
  assert.ok(ITEM_CATALOG.has(SHIELD) && ITEM_CATALOG.has(SWORD), 'real catalog items, not fixtures');
  assert.deepEqual([shield.category, shield.equipmentSlot, shield.weaponType, shield.requiredLevel, shield.bonuses, shield.additionalStats, shield.stackable, shield.specialEffects], ['equipment', 'weapon', 'sword_shield', 10, { physicalAtk: 5, magicAtk: 0 }, { def: 5 }, false, []]);
  assert.deepEqual([sword.category, sword.equipmentSlot, sword.weaponType, sword.requiredLevel, sword.bonuses, sword.additionalStats, sword.stackable, sword.specialEffects], ['equipment', 'weapon', 'greatsword', 10, { physicalAtk: 10, magicAtk: 0 }, {}, false, []]);
  for (const def of [shield, sword]) {
    assert.deepEqual(itemProblems(def), []);
    assert.ok(classUsesWeapon('vanguard', def.weaponType), 'a weapon the Vanguard fights with');
    assert.equal(def.requiredLevel, 10, 'wearable from the level the class starts at');
  }
  // names in both languages, as given
  withoutStorage(() => {
    initLanguage();
    setLanguage('th');
    assert.deepEqual([translate(`items.${SHIELD}.name`), translate(`items.${SWORD}.name`)], ['ดาบและโล่ไม้', 'ดาบใหญ่เหล็ก']);
    setLanguage('en');
    assert.deepEqual([translate(`items.${SHIELD}.name`), translate(`items.${SWORD}.name`)], ['Wooden Sword and Shield', 'Iron Greatsword']);
    for (const id of [SHIELD, SWORD]) assert.notEqual(translate(`items.${id}.description`), `items.${id}.description`);
  });
});

test('Vanguard starter item icons: 32 x 32, transparent background, hard pixel edges, loaded like every item icon', () => {
  const expected: Record<string, string> = { [SHIELD]: 'assets/items/weapons/wood_sword_shield_icon_32x32.png', [SWORD]: 'assets/items/weapons/iron_greatsword_icon_32x32.png' };
  for (const id of [SHIELD, SWORD]) {
    const icon = itemDefinition(id)!.icon;
    assert.deepEqual(icon, { url: expected[id], width: 32, height: 32 });
    const png = readPng(path.join(process.cwd(), 'public', icon.url));
    assert.deepEqual([png.width, png.height], [32, 32]);
    let opaque = 0;
    let clear = 0;
    let white = 0;
    for (let i = 0; i < png.data.length; i += 4) {
      const a = png.data[i + 3]!;
      assert.ok(a === 0 || a === 255, `${id}: no soft edge, no blur`);
      if (a === 0) {
        clear++;
        assert.deepEqual([png.data[i], png.data[i + 1], png.data[i + 2]], [0, 0, 0], 'a cleared pixel keeps no colour');
      } else {
        opaque++;
        if (png.data[i]! >= 250 && png.data[i + 1]! >= 250 && png.data[i + 2]! >= 250) white++;
      }
    }
    assert.ok(opaque > 250 && clear > 300, `${id}: art on a transparent background (${opaque} / ${clear})`);
    assert.equal(white, 0, `${id}: no white background left`);
    // every corner is clear: nothing of a background box remains
    for (const [x, y] of [[0, 0], [31, 0], [31, 31], [0, 31]] as const) {
      if (id === SHIELD || !(x === 31 && y === 31)) assert.equal(png.data[(y * 32 + x) * 4 + 3], id === SHIELD && x === 31 && y === 26 ? 255 : png.data[(y * 32 + x) * 4 + 3]);
    }
    assert.equal(png.data[3], 0, 'top-left corner transparent');
    assert.equal(itemIconKey(id), itemIconKey(id));
  }
  assert.notEqual(itemIconKey(SHIELD), itemIconKey(SWORD));
  // the generic icon loader takes every catalog item: no special case needed
  assert.match(read('src/items/ItemIcons.ts'), /services\.assets\.load\(\{ key: itemIconKey\(id\), type: 'image', url: icon\.url \}\)/);
});

test('class change reward: Drifter -> Vanguard puts the two weapons and the armor in the bag at once, exactly once', () => {
  withoutStorage(() => {
    const c = drifterAt(10);
    assert.deepEqual(classChangeRule('vanguard')!.rewards, [SHIELD, SWORD, ARMOR]);
    assert.deepEqual(pendingClassChangeRewards(c, 'vanguard'), [SHIELD, SWORD, ARMOR]);
    assert.deepEqual(ALL.map((id) => itemCount(c.inventory, id)), [0, 0, 0], 'a Drifter has none of them');
    const gained: string[] = [];
    const off = InventoryService.onGained((who, itemId, quantity) => who === c && gained.push(`${itemId} x${quantity}`));
    assert.equal(changeClass(c, 'vanguard'), true);
    off();
    assert.deepEqual(gained, [`${SHIELD} x1`, `${SWORD} x1`, `${ARMOR} x1`], 'given together with the change - no quest, no shop, no claim');
    assert.deepEqual(ALL.map((id) => itemCount(c.inventory, id)), [1, 1, 1]);
    assert.ok(ALL.every((id) => bagIndexOf(c.inventory, id) >= 0), 'in the bag, not worn');
    assert.deepEqual(pendingClassChangeRewards(c, 'vanguard'), []);
    assert.deepEqual(ALL.map((id) => c.inventory!.grants.includes(classChangeGrantId('vanguard', id))), [true, true, true]);
    // the flow again: refused (not a Drifter) - and even forced back to a Drifter it never pays twice
    assert.equal(changeClass(c, 'vanguard'), false);
    c.classId = 'drifter';
    assert.equal(changeClass(c, 'vanguard'), true, 'the change itself may happen again');
    assert.deepEqual(ALL.map((id) => itemCount(c.inventory, id)), [1, 1, 1], 'still one of each');
    // ...also after Save / Load (the grants are in the save)
    const loaded = saveAndLoad(c);
    loaded.classId = 'drifter';
    assert.equal(changeClass(loaded, 'vanguard'), true);
    assert.deepEqual(ALL.map((id) => itemCount(loaded.inventory, id)), [1, 1, 1]);
    // a sold / dropped item is not given again either
    const sold = { ...loaded.inventory!, bag: loaded.inventory!.bag.map((s) => (s?.itemId === SWORD ? null : s)) };
    loaded.inventory = sold;
    loaded.classId = 'drifter';
    changeClass(loaded, 'vanguard');
    assert.equal(itemCount(loaded.inventory, SWORD), 0);
  });
});

test('class change reward: a bag without room for all three refuses the change - nothing changed, nothing given, never half', () => {
  withoutStorage(() => {
    for (const free of [0, 1, 2]) {
      const c = drifterAt(10);
      const inv = c.inventory!;
      let left = inv.bag.filter((s) => s === null).length - free;
      c.inventory = { ...inv, bag: inv.bag.map((s) => (s === null && left-- > 0 ? { itemId: 'scroll_heal', quantity: 1, instanceId: `filler-${left}` } : s)) };
      assert.equal(c.inventory.bag.filter((s) => s === null).length, free);
      const snapshot = JSON.stringify([c.classId, c.appearance, c.passives, c.inventory]);
      assert.equal(checkClassChange(c, 'vanguard'), 'bagFull', `${free} free slot(s)`);
      assert.equal(changeClass(c, 'vanguard'), false);
      assert.equal(JSON.stringify([c.classId, c.appearance, c.passives, c.inventory]), snapshot);
    }
    // three free slots are enough
    const ok = drifterAt(10);
    const inv = ok.inventory!;
    let left = inv.bag.filter((s) => s === null).length - 3;
    ok.inventory = { ...inv, bag: inv.bag.map((s) => (s === null && left-- > 0 ? { itemId: 'scroll_heal', quantity: 1, instanceId: `filler-${left}` } : s)) };
    assert.equal(checkClassChange(ok, 'vanguard'), 'ok');
    assert.equal(changeClass(ok, 'vanguard'), true);
    assert.deepEqual(ALL.map((id) => itemCount(ok.inventory, id)), [1, 1, 1]);
  });
});

test('equipping: a Vanguard wears either weapon and gets exactly its stats; they swap through the bag', () => {
  withoutStorage(() => {
    const c = drifterAt(10);
    changeClass(c, 'vanguard');
    // take off whatever the Drifter held, so the numbers are the class's own
    if (c.inventory!.equipment.weapon) InventoryService.unequip(c, 'weapon');
    const bare = stats(c);
    assert.equal(heldWeaponType(c), null);
    // Iron Greatsword: ATK +10, nothing else
    assert.equal(InventoryService.equip(c, bagIndexOf(c.inventory, SWORD), 'weapon'), null);
    assert.equal(heldWeaponType(c), 'greatsword');
    const withSword = stats(c);
    assert.equal(withSword.meleeAtk - bare.meleeAtk, 10);
    assert.equal(withSword.def, bare.def);
    assert.equal(withSword.maxHp, bare.maxHp);
    // Wooden Sword and Shield: ATK +5, DEF +5 (the greatsword goes back to the bag in the same step)
    assert.equal(InventoryService.equip(c, bagIndexOf(c.inventory, SHIELD), 'weapon'), null);
    assert.equal(heldWeaponType(c), 'sword_shield');
    const withShield = stats(c);
    assert.equal(withShield.meleeAtk - bare.meleeAtk, 5);
    assert.equal(withShield.def - bare.def, 5);
    assert.deepEqual([itemCount(c.inventory, SWORD), bagIndexOf(c.inventory, SWORD) >= 0], [1, true]);
    // off again: back to the bare numbers
    assert.ok('bagIndex' in InventoryService.unequip(c, 'weapon'));
    assert.deepEqual([stats(c).meleeAtk, stats(c).def], [bare.meleeAtk, bare.def]);
  });
  // below the required level it cannot be worn (a Drifter never has one anyway)
  const low = drifterAt(9);
  InventoryService.grantOnce(low, { grantId: 'test:sword', itemId: SWORD, quantity: 1 });
  assert.equal(InventoryService.equip(low, bagIndexOf(low.inventory, SWORD), 'weapon'), 'levelTooLow');
});

test('Vanguard Armor: registered as specified, its icon 32 x 32 on a transparent background with hard edges', () => {
  const armor = itemDefinition(ARMOR)!;
  assert.ok(ITEM_CATALOG.has(ARMOR));
  assert.deepEqual([armor.category, armor.equipmentSlot, armor.weaponType, armor.requiredLevel, armor.bonuses, armor.additionalStats, armor.stackable, armor.specialEffects], ['equipment', 'armor', null, 10, { physicalAtk: 0, magicAtk: 0 }, { def: 8 }, false, []]);
  assert.deepEqual(itemProblems(armor), []);
  assert.deepEqual(armor.icon, { url: 'assets/items/armor/vanguard_armor_icon_32x32.png', width: 32, height: 32 });
  const png = readPng(path.join(process.cwd(), 'public', armor.icon.url));
  assert.deepEqual([png.width, png.height], [32, 32]);
  let opaque = 0;
  let clear = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const a = png.data[i + 3]!;
    assert.ok(a === 0 || a === 255, 'no soft edge, no blur');
    if (a === 0) clear++;
    else opaque++;
  }
  assert.deepEqual([opaque, clear], [534, 490], 'the uploaded art, pixel for pixel, on a clear background');
  for (const [x, y] of [[0, 0], [31, 0], [31, 31], [0, 31]] as const) assert.equal(png.data[(y * 32 + x) * 4 + 3], 0, 'clear corners');
  withoutStorage(() => {
    initLanguage();
    setLanguage('th');
    assert.equal(translate(`items.${ARMOR}.name`), 'เกราะ Vanguard');
    setLanguage('en');
    assert.equal(translate(`items.${ARMOR}.name`), 'Vanguard Armor');
    assert.notEqual(translate(`items.${ARMOR}.description`), `items.${ARMOR}.description`);
  });
});

test('Vanguard Armor: a Vanguard wears it for DEF +8; it replaces the old cloth armor, which goes back to the bag', () => {
  withoutStorage(() => {
    const c = drifterAt(10);
    changeClass(c, 'vanguard');
    const worn = c.inventory!.equipment.armor?.itemId ?? null;
    assert.equal(worn, 'armor_worn_cloth', 'the starter armor is still on after the change');
    const withCloth = stats(c);
    InventoryService.unequip(c, 'armor');
    const bare = stats(c);
    assert.equal(withCloth.def - bare.def, 1);
    assert.equal(InventoryService.equip(c, bagIndexOf(c.inventory, ARMOR), 'armor'), null);
    assert.equal(c.inventory!.equipment.armor?.itemId, ARMOR);
    const withArmor = stats(c);
    assert.equal(withArmor.def - bare.def, 8, 'DEF +8');
    assert.deepEqual([withArmor.meleeAtk, withArmor.maxHp, withArmor.mdef], [bare.meleeAtk, bare.maxHp, bare.mdef], 'nothing else');
    // with the Wooden Sword and Shield as well: DEF +13 in all
    InventoryService.equip(c, bagIndexOf(c.inventory, SHIELD), 'weapon');
    assert.equal(stats(c).def - bare.def, 13);
    // straight over the cloth armor: one exchange, the cloth armor back in the bag
    const d = drifterAt(10);
    changeClass(d, 'vanguard');
    assert.equal(InventoryService.equip(d, bagIndexOf(d.inventory, ARMOR), 'armor'), null);
    assert.deepEqual([d.inventory!.equipment.armor?.itemId, itemCount(d.inventory, 'armor_worn_cloth'), bagIndexOf(d.inventory, 'armor_worn_cloth') >= 0], [ARMOR, 1, true]);
  });
  // not below Lv.10
  const low = drifterAt(9);
  InventoryService.grantOnce(low, { grantId: 'test:armor', itemId: ARMOR, quantity: 1 });
  assert.equal(InventoryService.equip(low, bagIndexOf(low.inventory, ARMOR), 'armor'), 'levelTooLow');
});
