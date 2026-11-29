import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { GoldService, MAX_GOLD } from '../src/economy/GoldService';
import { initLanguage, setLanguage } from '../src/i18n';
import { labels } from '../src/i18n/labels';
import { INVENTORY_SLOT_COUNT } from '../src/inventory/InventorySlots';
import { InventoryService } from '../src/inventory/InventoryService';
import { addItem, createInventory, itemCount, takeFromSlot } from '../src/inventory/InventoryState';
import { ITEM_CATALOG, itemDefinition, tomeItemId } from '../src/items/ItemCatalog';
import { itemProblems, sellPriceOf } from '../src/items/ItemDefinition';
import { itemInfo } from '../src/items/ItemInfoText';
import { MONSTER_DEFINITIONS } from '../src/monsters/MonsterDefinition';
import { dropTableOf, MONSTER_DROPS, rollDrop } from '../src/monsters/MonsterDrops';
import { MONSTER_EXP_REWARDS } from '../src/progression/MonsterExpRewards';
import { monsterGoldReward } from '../src/progression/MonsterGoldRewards';
import { checkSale, clampSaleQuantity } from '../src/shop/Purchase';
import { SHOPS, type ShopDefinition } from '../src/shop/ShopDefinitions';
import { ShopService } from '../src/shop/ShopService';
import { readPng } from './helpers/png';
import { newCharacter, saveAndLoad, withoutStorage } from './helpers/session';

const root = process.cwd();
const read = (file: string): string => fs.readFileSync(path.join(root, file), 'utf8');
const SHOP = SHOPS.vanguard_master;

/** The specified loot: monster, item, icon file, sell price, Thai / English name. */
const LOOT = [
  { monster: 'voidmite', item: 'loot_insect_leg', icon: 'mite_mandible.png', price: 1, th: 'ขาแมลง', en: 'Insect Leg' },
  { monster: 'mutant_wolf', item: 'loot_mutant_pelt', icon: 'mutant_pelt.png', price: 3, th: 'หนังกลายพันธุ์', en: 'Mutant Pelt' },
  { monster: 'dark_avian', item: 'loot_vulture_feather', icon: 'blight_feather.png', price: 5, th: 'ขนแร้ง', en: 'Vulture Feather' },
  { monster: 'mutant_boar', item: 'loot_boar_tusk', icon: 'bound_boar_tusk.png', price: 7, th: 'เขี้ยวหมูป่า', en: 'Boar Tusk' },
] as const;

/** A small seeded generator (the same numbers every run). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

test('loot items: the 4 specified items - stackable monster loot, their sell prices, names in both languages', () => {
  withoutStorage(() => {
    initLanguage();
    for (const l of LOOT) {
      const def = itemDefinition(l.item)!;
      assert.ok(ITEM_CATALOG.has(l.item), l.item);
      assert.deepEqual([def.category, def.stackable, def.equipmentSlot, def.use, def.sellPrice], ['loot', true, null, undefined, l.price], l.item);
      assert.deepEqual(itemProblems(def), []);
      assert.equal(def.icon.url, `assets/items/loot/${l.icon}`);
      assert.deepEqual([def.icon.width, def.icon.height], [32, 32]);
      setLanguage('th');
      assert.equal(labels.itemName(l.item), l.th);
      assert.equal(itemInfo(l.item)!.type, 'ของดรอปจากมอนสเตอร์');
      setLanguage('en');
      assert.equal(labels.itemName(l.item), l.en);
      assert.equal(itemInfo(l.item)!.type, 'Monster Loot');
    }
    setLanguage('th');
  });
});

test('loot icons: the supplied 32 x 32 pictures, pixel for pixel, on a clear background (no half-transparent pixels)', () => {
  for (const l of LOOT) {
    const file = path.join(root, 'public/assets/items/loot', l.icon);
    const png = readPng(file);
    assert.deepEqual([png.width, png.height], [32, 32], l.icon);
    let clear = 0;
    let partial = 0;
    for (let i = 3; i < png.data.length; i += 4) {
      if (png.data[i] === 0) clear++;
      else if (png.data[i] !== 255) partial++;
    }
    assert.equal(partial, 0, `${l.icon}: crisp`);
    assert.ok(clear > 0, `${l.icon}: transparent background`);
    // the source copy is kept and identical
    const source = readPng(path.join(root, 'art-source/items/loot', l.icon));
    assert.equal(Buffer.from(source.data).toString('hex'), Buffer.from(png.data).toString('hex'), `${l.icon}: unchanged`);
  }
});

test('drop tables: data per existing monster id; 60% for its one item; every item exists', () => {
  assert.deepEqual(Object.keys(MONSTER_DROPS).sort(), Object.keys(MONSTER_DEFINITIONS).sort());
  for (const l of LOOT) assert.deepEqual(dropTableOf(l.monster), [{ itemId: l.item, chance: 0.6 }]);
  for (const table of Object.values(MONSTER_DROPS)) {
    assert.ok(table.reduce((sum, e) => sum + e.chance, 0) <= 1);
    for (const e of table) assert.ok(itemDefinition(e.itemId), e.itemId);
  }
  assert.deepEqual(dropTableOf('nobody'), []);
  assert.deepEqual(dropTableOf('toString'), [], 'only real ids');
});

test('rolling: one random number per death; below 0.6 drops the item, from 0.6 nothing', () => {
  for (const l of LOOT) {
    let calls = 0;
    const fixed = (v: number) => () => (calls++, v);
    assert.deepEqual(rollDrop(l.monster, fixed(0)), { itemId: l.item, quantity: 1 });
    assert.deepEqual(rollDrop(l.monster, fixed(0.5999)), { itemId: l.item, quantity: 1 });
    assert.equal(rollDrop(l.monster, fixed(0.6)), null);
    assert.equal(rollDrop(l.monster, fixed(0.9999)), null);
    assert.equal(calls, 4, 'exactly one roll each');
  }
  assert.equal(rollDrop('nobody', () => 0), null);
});

test('drop probability: about 60% over many deaths, for every monster', () => {
  const rng = seeded(12345);
  const deaths = 50_000;
  for (const l of LOOT) {
    let drops = 0;
    for (let i = 0; i < deaths; i++) if (rollDrop(l.monster, rng)?.itemId === l.item) drops++;
    const rate = drops / deaths;
    assert.ok(Math.abs(rate - 0.6) < 0.01, `${l.monster}: ${rate}`);
  }
});

test('Gold rewards: Void Mite 1, Mutant Wolf 1, Corrupted Avian 2, Mutant Boar 2; EXP as rebalanced (2026-11-30)', () => {
  assert.deepEqual(LOOT.map((l) => monsterGoldReward(l.monster)), [1, 1, 2, 2]);
  assert.deepEqual({ ...MONSTER_EXP_REWARDS }, { voidmite: 20, mutant_wolf: 30, dark_avian: 50, mutant_boar: 70, mutant_deer: 85, mutant_crocodile: 100, undead_farmer: 115, mutated_soldier: 130, giant_land_jellyfish: 250 });
});

test('loot in the bag: 99 per slot, more opens a new stack; a full bag takes nothing and loses nothing', () => {
  withoutStorage(() => {
    const c = newCharacter('Looter');
    const gained: string[] = [];
    const off = InventoryService.onGained((_c, id, n) => gained.push(`${id} x${n}`));
    for (let i = 0; i < 120; i++) assert.equal(InventoryService.add(c, 'loot_insect_leg', 1), null);
    off();
    const stacks = InventoryService.state(c).bag.filter((s) => s?.itemId === 'loot_insect_leg').map((s) => s!.quantity);
    assert.deepEqual(stacks, [99, 21]);
    assert.equal(gained.length, 120, 'each drop is announced ("obtained")');
    // a bag with every slot used and no room on a loot stack: refused, nothing changes
    let s = InventoryService.state(c);
    while (s.bag.includes(null)) {
      const r = addItem(s, 'weapon_rusty_dagger', 1);
      assert.ok(r.ok);
      s = r.state;
    }
    c.inventory = s;
    assert.equal(InventoryService.add(c, 'loot_mutant_pelt', 1), 'bagFull');
    assert.equal(itemCount(c.inventory, 'loot_mutant_pelt'), 0);
    // ... but a loot stack with room still takes its item
    assert.equal(InventoryService.add(c, 'loot_insect_leg', 1), null);
    assert.equal(itemCount(c.inventory, 'loot_insect_leg'), 121);
    assert.equal(s.bag.length, INVENTORY_SLOT_COUNT);
  });
});

test('kill wiring: the one kill credit (manual play and Auto Play) rolls once and puts the item in the bag; a full bag is said', () => {
  const combat = read('src/combat/CombatSystem.ts');
  const kill = combat.slice(combat.indexOf('private onKill('), combat.indexOf('showGoldGain(gold: number)'));
  assert.match(kill, /if \(monster\.isAlive\(\) \|\| !this\.killRewards\.claim\(monster\.id, monster\.life\)\) return;/, 'once per monster life');
  assert.equal(kill.match(/rollDrop\(/g)?.length, 1, 'one roll per death');
  assert.match(kill, /const drop = rollDrop\(monster\.definition\.id, this\.rng\);\s*if \(drop && InventoryService\.add\(this\.character, drop\.itemId, drop\.quantity\) !== null\) this\.onLootLost\?\.\(drop\.itemId\);/);
  // nothing else rolls loot or pays kills: Auto Play attacks through the same CombatSystem
  const users: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.ts') && /\brollDrop\(/.test(fs.readFileSync(p, 'utf8'))) users.push(path.relative(path.join(root, 'src'), p).split(path.sep).join('/'));
    }
  };
  walk(path.join(root, 'src'));
  assert.deepEqual(users.sort(), ['combat/CombatSystem.ts', 'monsters/MonsterDrops.ts']);
  assert.doesNotMatch(read('src/autoplay/AutoPlayController.ts'), /InventoryService|GoldService\.add|rollDrop/);
  assert.match(read('src/scenes/GameScene.ts'), /this\.combat\.onLootLost = \(\) => this\.uiScene\(\)\?\.notifications\?\.showText\(t\('notifications\.bagFull'\)\);/);
});

test('sell prices: loot has its price, the three potions 1; every other item (tutorial rewards, scrolls, tomes) defaults to 0', () => {
  const POTIONS = ['consumable_red_healing_potion', 'consumable_yellow_healing_potion', 'consumable_sp_recovery_potion'];
  for (const def of ITEM_CATALOG.values()) {
    const loot = LOOT.find((l) => l.item === def.id);
    assert.equal(sellPriceOf(def), loot ? loot.price : POTIONS.includes(def.id) ? 1 : 0, def.id);
  }
  assert.equal(sellPriceOf(undefined), 0);
  assert.equal(sellPriceOf({ sellPrice: -4 }), 0);
});

test('sale rules: the slot must hold the item and enough of it; a price; room for the Gold; a shop that buys', () => {
  let bag = createInventory();
  for (const [id, n] of [['loot_boar_tusk', 5], ['weapon_rusty_dagger', 1], ['scroll_heal', 1], ['consumable_red_healing_potion', 3]] as const) {
    const r = addItem(bag, id, n);
    assert.ok(r.ok);
    bag = r.state;
  }
  const slot = (id: string) => bag.bag.findIndex((s) => s?.itemId === id);
  const tusk = slot('loot_boar_tusk');
  const ok = checkSale(SHOP, tusk, 'loot_boar_tusk', 3, 10, bag);
  assert.ok(ok.ok);
  assert.equal(ok.gold, 21, '3 x 7 Gold');
  assert.equal(ok.inventory.bag[tusk]!.quantity, 2);
  assert.equal(bag.bag[tusk]!.quantity, 5, 'the given state is never changed');
  const all = checkSale(SHOP, tusk, 'loot_boar_tusk', 5, 0, bag);
  assert.ok(all.ok && all.inventory.bag[tusk] === null && all.gold === 35, 'the whole stack');
  const error = (bagIndex: number, id: string, n: number, gold = 0, shop: ShopDefinition = SHOP) => {
    const r = checkSale(shop, bagIndex, id, n, gold, bag);
    return r.ok ? null : r.error;
  };
  assert.equal(error(tusk, 'loot_boar_tusk', 6), 'notEnough');
  for (const n of [0, -1, 1.5, Number.NaN, Infinity]) assert.equal(error(tusk, 'loot_boar_tusk', n), 'invalidQuantity', String(n));
  assert.equal(error(tusk, 'loot_insect_leg', 1), 'wrongItem');
  assert.equal(error(bag.bag.indexOf(null), 'loot_boar_tusk', 1), 'emptySlot');
  for (const i of [-1, INVENTORY_SLOT_COUNT, 2.5]) assert.equal(error(i, 'loot_boar_tusk', 1), 'emptySlot', String(i));
  // zero-price items: the tutorial dagger, a skill scroll (the potions sell for 1 since the Potion Merchant)
  for (const id of ['weapon_rusty_dagger', 'scroll_heal']) assert.equal(error(slot(id), id, 1), 'noPrice', id);
  assert.equal(error(slot('consumable_red_healing_potion'), 'consumable_red_healing_potion', 1), null, 'a potion has a price');
  assert.equal(error(tusk, 'loot_boar_tusk', 1, MAX_GOLD - 6), 'goldFull');
  assert.equal(error(tusk, 'loot_boar_tusk', 1, MAX_GOLD - 7), null);
  assert.equal(error(tusk, 'loot_boar_tusk', 1, 0, { ...SHOP, buysItems: false }), 'notBuying');
  // takeFromSlot itself
  assert.deepEqual(takeFromSlot(bag, tusk, 'loot_boar_tusk', 9), { ok: false, error: 'notEnough' });
});

test('the quantity picker: a whole number between 1 and the stack', () => {
  assert.deepEqual([0, -3, 1, 4, 99, 1000, 2.7, Number.NaN, Infinity, -Infinity].map((n) => clampSaleQuantity(n, 50)), [1, 1, 1, 4, 50, 50, 2, 1, 50, 1]);
  assert.equal(clampSaleQuantity(5, 1), 1);
});

test('selling: the items leave the bag and real Gold comes in, together; refused sales change nothing; saved', () => {
  withoutStorage(() => {
    const c = newCharacter('Seller');
    assert.equal(InventoryService.add(c, 'loot_vulture_feather', 10), null);
    assert.equal(InventoryService.add(c, 'loot_insect_leg', 4), null);
    const feather = InventoryService.state(c).bag.findIndex((s) => s?.itemId === 'loot_vulture_feather');
    const leg = InventoryService.state(c).bag.findIndex((s) => s?.itemId === 'loot_insect_leg');
    GoldService.add(c, 3);
    const gold: number[] = [];
    const changes: number[] = [];
    const offGold = GoldService.onChange((x, g) => x === c && gold.push(g));
    const offItems = InventoryService.onChange((x) => x === c && changes.push(itemCount(x.inventory, 'loot_vulture_feather')));
    assert.equal(ShopService.saleProblem(c, 'vanguard_master', feather, 'loot_vulture_feather', 4), null);
    assert.equal(ShopService.sell(c, 'vanguard_master', feather, 'loot_vulture_feather', 4), null);
    assert.equal(GoldService.get(c), 3 + 4 * 5, 'the Gold balance really grows');
    assert.equal(itemCount(c.inventory, 'loot_vulture_feather'), 6);
    // the whole stack: the slot is emptied
    assert.equal(ShopService.sell(c, 'vanguard_master', leg, 'loot_insect_leg', 4), null);
    assert.equal(InventoryService.state(c).bag[leg], null);
    assert.equal(GoldService.get(c), 27);
    offGold();
    offItems();
    assert.deepEqual(gold, [23, 27], 'the HUD hears each sale');
    assert.deepEqual(changes, [6, 6], 'the Inventory / shop windows hear each sale');
    // the same sale again finds the slot changed: refused (no double sale), nothing changes
    assert.equal(ShopService.sell(c, 'vanguard_master', leg, 'loot_insect_leg', 4), 'emptySlot');
    assert.equal(ShopService.sell(c, 'vanguard_master', feather, 'loot_vulture_feather', 7), 'notEnough');
    assert.equal(ShopService.sell(c, 'vanguard_master', feather, 'loot_vulture_feather', 0), 'invalidQuantity');
    assert.equal(GoldService.get(c), 27);
    assert.equal(itemCount(c.inventory, 'loot_vulture_feather'), 6);
    // a 0-Gold item (the tutorial dagger the new character carries, or a tome) cannot be sold
    assert.equal(InventoryService.add(c, tomeItemId('war_cry'), 1), null);
    const tome = InventoryService.state(c).bag.findIndex((s) => s?.itemId === tomeItemId('war_cry'));
    assert.equal(ShopService.sell(c, 'vanguard_master', tome, tomeItemId('war_cry'), 1), 'noPrice');
    assert.equal(itemCount(c.inventory, tomeItemId('war_cry')), 1);
    assert.equal(GoldService.get(c), 27);
    // Gold at its maximum: refused before any item leaves
    c.gold = MAX_GOLD;
    assert.equal(ShopService.sell(c, 'vanguard_master', feather, 'loot_vulture_feather', 1), 'goldFull');
    assert.equal(itemCount(c.inventory, 'loot_vulture_feather'), 6);
    c.gold = 27;
    // the result survives a save file: loot, stacks and Gold
    const loaded = saveAndLoad(c);
    assert.equal(GoldService.get(loaded), 27);
    assert.equal(itemCount(loaded.inventory, 'loot_vulture_feather'), 6);
    assert.equal(loaded.inventory!.bag[feather]?.itemId, 'loot_vulture_feather');
    assert.equal(itemCount(loaded.inventory, 'loot_insect_leg'), 0, 'sold items stay sold');
  });
});

test('loot survives save / load in full stacks', () => {
  withoutStorage(() => {
    const c = newCharacter('Keeper');
    assert.equal(InventoryService.add(c, 'loot_mutant_pelt', 150), null);
    assert.equal(InventoryService.add(c, 'loot_boar_tusk', 2), null);
    const loaded = saveAndLoad(c);
    const stacks = loaded.inventory!.bag.filter((s) => s?.itemId === 'loot_mutant_pelt').map((s) => s!.quantity);
    assert.deepEqual(stacks, [99, 51]);
    assert.equal(itemCount(loaded.inventory, 'loot_boar_tusk'), 2);
  });
});
