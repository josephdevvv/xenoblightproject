import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { GoldService } from '../src/economy/GoldService';
import { HotbarService } from '../src/hotbar/HotbarService';
import { potionKind } from '../src/hotbar/PotionSlots';
import { initLanguage, setLanguage, translate } from '../src/i18n';
import { InventoryService } from '../src/inventory/InventoryService';
import { itemCount } from '../src/inventory/InventoryState';
import { hpRestored, useProblem } from '../src/items/ConsumableUse';
import { itemDefinition } from '../src/items/ItemCatalog';
import { NPC_DEFINITIONS, npcsOnMap } from '../src/npcs/NpcDefinition';
import { ShopService } from '../src/shop/ShopService';
import { SHOPS, shopOfNpc } from '../src/shop/ShopDefinitions';
import { MapLayout } from '../src/world/MapLayout';
import { DAWNKEEP } from '../src/world/maps/Dawnkeep';
import { withSavedObjects } from '../src/world/maps/SavedMapObjects';
import { readPng } from './helpers/png';
import { newCharacter, saveAndLoad, withoutStorage } from './helpers/session';

const YELLOW = 'consumable_yellow_healing_potion';
const RED = 'consumable_red_healing_potion';
const BLUE = 'consumable_sp_recovery_potion';
const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('Yellow Potion: a stackable consumable restoring 200 HP, sold back for 1 Gold; named in both languages', () => {
  const d = itemDefinition(YELLOW)!;
  assert.deepEqual([d.category, d.stackable, d.use, d.sellPrice, d.requiredLevel], ['consumable', true, { restoreHp: 200 }, 1, 1]);
  initLanguage(null);
  setLanguage('en');
  assert.equal(translate(`items.${YELLOW}.name`), 'Yellow Potion');
  setLanguage('th');
  assert.equal(translate(`items.${YELLOW}.name`), 'ยาเหลืองฟื้นฟู');
  setLanguage('en');
  // the Red potion and the SP potion are unchanged
  assert.deepEqual([itemDefinition(RED)!.use, itemDefinition(BLUE)!.use], [{ restoreHp: 50 }, { restoreSpPercent: 30 }]);
});

test('Yellow Potion icon: the supplied 16 x 16 doubled to 32 x 32 by nearest neighbour (every pixel a 2 x 2 block)', () => {
  const src = readPng(path.join(process.cwd(), 'art-source/items/yellow_healing_potion_16x16.png'));
  const icon = itemDefinition(YELLOW)!.icon!;
  assert.deepEqual(icon, { url: 'assets/items/consumables/yellow_healing_potion_32x32.png', width: 32, height: 32 });
  const out = readPng(path.join(process.cwd(), 'public', icon.url));
  assert.deepEqual([src.width, src.height, out.width, out.height], [16, 16, 32, 32]);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) for (let c = 0; c < 4; c++) {
    assert.equal(out.data[(y * 32 + x) * 4 + c], src.data[((y >> 1) * 16 + (x >> 1)) * 4 + c], `(${x}, ${y})`);
  }
});

test('using it: 200 HP, never past Max HP; refused at full HP; the same rules as the Red potion', () => {
  assert.equal(hpRestored(YELLOW, 100, 500), 200);
  assert.equal(hpRestored(YELLOW, 400, 500), 100, 'capped at Max HP');
  assert.equal(hpRestored(YELLOW, 500, 500), 0);
  const ctx = { alive: true, blocked: false, quantity: 3, hp: 500, maxHp: 500, sp: 10, maxSp: 10 };
  assert.equal(useProblem(YELLOW, ctx), useProblem(RED, ctx), 'full HP: the same answer');
  assert.equal(useProblem(YELLOW, { ...ctx, hp: 120 }), null);
  assert.equal(useProblem(YELLOW, { ...ctx, hp: 120, quantity: 0 }), useProblem(RED, { ...ctx, hp: 120, quantity: 0 }));
});

test('Q slot / Auto Play: the Yellow Potion is an HP potion - it goes on Q, which Auto Play drinks from', () => {
  withoutStorage(() => {
    const c = newCharacter('Yellow');
    assert.equal(potionKind(YELLOW), 'hp');
    assert.equal(HotbarService.assignPotion(c, YELLOW), null, 'only a potion the character owns');
    assert.equal(InventoryService.add(c, YELLOW, 5), null);
    assert.equal(HotbarService.assignPotion(c, YELLOW), 'hp');
    assert.equal(HotbarService.potions(c).hp, YELLOW);
    assert.equal(saveAndLoad(c).potionSlots!.hp, YELLOW, 'kept on Q after loading');
  });
  // Auto Play's HP Potion rule drinks whatever potion is on Q (no item id of its own)
  assert.match(read('src/scenes/GameScene.ts'), /drinkPotion: \(\) => \{\s*const id = HotbarService\.potions\(this\.character\)\.hp;/);
});

test('Potion Merchant: in Dawnkeep at (39, 43) between the market stalls, on open ground, facing SE; its art as supplied', () => {
  const npc = NPC_DEFINITIONS.potion_merchant;
  assert.deepEqual([npc.name, npc.mapId, npc.tile, npc.facing], ['Potion Merchant', 'dawnkeep', { col: 39, row: 43 }, 'SE']);
  assert.deepEqual(npcsOnMap('dawnkeep').find((n) => n.id === 'potion_merchant')!.tile, { col: 39, row: 43 });
  const played = withSavedObjects(DAWNKEEP);
  const map = new MapLayout(played);
  const r = 0.22;
  assert.ok(map.isAreaFree({ minX: 39.5 - r, minY: 43.5 - r, maxX: 39.5 + r, maxY: 43.5 + r }), 'stands on open ground');
  // the stalls on either side, as in the placement reference (and the other NPCs where they were)
  const stalls = played.objects.filter((o) => /stall/.test(o.type)).map((o) => `${o.col},${o.row}`);
  assert.ok(stalls.includes('39,41') && stalls.includes('39,45'));
  assert.deepEqual(
    npcsOnMap('dawnkeep').map((n) => [n.id, n.tile]),
    [['vanguard_instructor', { col: 47, row: 51 }], ['vanguard_master', { col: 39, row: 51 }], ['potion_merchant', { col: 39, row: 43 }]],
  );
  const shipped = path.join(process.cwd(), 'public', npc.art.url);
  assert.ok(fs.readFileSync(shipped).equals(fs.readFileSync(path.join(process.cwd(), 'art-source/npcs/potion_merchant/PotionMerchant.png'))));
});

test('Potion shop: talking to the Potion Merchant opens it; Red 1, Yellow 2, Blue 1 Gold; it buys items back', () => {
  assert.equal(shopOfNpc('potion_merchant'), SHOPS.potion_merchant);
  assert.deepEqual(SHOPS.potion_merchant.items, [
    { itemId: RED, price: 1 },
    { itemId: YELLOW, price: 2 },
    { itemId: BLUE, price: 1 },
  ]);
  assert.equal(SHOPS.potion_merchant.buysItems, true);
  // the Vanguard Master's shop is untouched
  assert.equal(SHOPS.vanguard_master.items.length, 8);
});

test('buying and selling, then save / load: Gold and the bag change together and survive', () => {
  withoutStorage(() => {
    const c = newCharacter('Buyer');
    GoldService.add(c, 10);
    const gold0 = GoldService.get(c);
    assert.equal(ShopService.buy(c, 'potion_merchant', YELLOW, 3), null);
    assert.equal(ShopService.buy(c, 'potion_merchant', RED, 1), null);
    assert.equal(ShopService.buy(c, 'potion_merchant', BLUE, 1), null);
    assert.equal(GoldService.get(c), gold0 - 3 * 2 - 1 - 1);
    assert.deepEqual([itemCount(c.inventory, YELLOW), itemCount(c.inventory, BLUE)], [3, 1]);
    assert.equal(ShopService.buy(c, 'potion_merchant', YELLOW, 99), 'notEnoughGold');
    assert.equal(ShopService.buy(c, 'potion_merchant', 'tome_war_cry', 1), 'notForSale');
    // stacks: one bag slot for the three
    const slot = c.inventory!.bag.findIndex((s) => s?.itemId === YELLOW);
    assert.equal(c.inventory!.bag[slot]!.quantity, 3);
    // sell 2 back at its sell price (1 Gold each)
    const before = GoldService.get(c);
    assert.equal(ShopService.sell(c, 'potion_merchant', slot, YELLOW, 2), null);
    assert.deepEqual([GoldService.get(c), itemCount(c.inventory, YELLOW)], [before + 2, 1]);
    // the Red and the SP (Blue) potion sell for 1 Gold each too
    assert.deepEqual([itemDefinition(RED)!.sellPrice, itemDefinition(BLUE)!.sellPrice], [1, 1]);
    const blueSlot = c.inventory!.bag.findIndex((s) => s?.itemId === BLUE);
    const redSlot = c.inventory!.bag.findIndex((s) => s?.itemId === RED);
    const beforeOthers = GoldService.get(c);
    assert.equal(ShopService.sell(c, 'potion_merchant', blueSlot, BLUE, 1), null);
    assert.equal(ShopService.sell(c, 'potion_merchant', redSlot, RED, 1), null);
    assert.equal(GoldService.get(c), beforeOthers + 2);
    assert.equal(ShopService.buy(c, 'potion_merchant', BLUE, 1), null);
    const loaded = saveAndLoad(c);
    assert.deepEqual([GoldService.get(loaded), itemCount(loaded.inventory, YELLOW), itemCount(loaded.inventory, BLUE)], [GoldService.get(c), 1, 1]);
    assert.equal(itemCount(loaded.inventory, RED), 0, 'the red one was sold');
    assert.equal(InventoryService.add(loaded, YELLOW, 1), null);
  });
});
