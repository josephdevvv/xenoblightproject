import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { GoldService } from '../src/economy/GoldService';
import { initLanguage, setLanguage } from '../src/i18n';
import { INVENTORY_SLOT_COUNT } from '../src/inventory/InventorySlots';
import { InventoryService } from '../src/inventory/InventoryService';
import { addItem, createInventory, itemCount } from '../src/inventory/InventoryState';
import { ITEM_CATALOG, itemDefinition, tomeItemId, VANGUARD_TOME_SKILLS } from '../src/items/ItemCatalog';
import { itemProblems } from '../src/items/ItemDefinition';
import { itemInfo } from '../src/items/ItemInfoText';
import { NPC_DEFINITIONS, npcsOnMap } from '../src/npcs/NpcDefinition';
import { checkPurchase } from '../src/shop/Purchase';
import { listingOf, shopOfNpc, SHOPS } from '../src/shop/ShopDefinitions';
import { ShopService } from '../src/shop/ShopService';
import { SKILL_DEFINITIONS } from '../src/skills/SkillDefinitions';
import { VANGUARD_SKILLS } from '../src/skills/VanguardSkillData';
import { skillIcon } from '../src/ui/hotbar/hotbarIcons';
import { VANGUARD_SKILL_ICON_SHEET, VANGUARD_SKILL_ICON_TEXTURE } from '../src/ui/passiveTree/PassiveTreeLayout';
import { shopWindowLayout, SHOP_WINDOW_WIDTH } from '../src/ui/shop/ShopWindowLayout';
import type { Rect } from '../src/ui/passiveTree/PassiveTreeLayout';
import { DAWNKEEP } from '../src/world/maps/Dawnkeep';
import { withSavedObjects } from '../src/world/maps/SavedMapObjects';
import { MapLayout } from '../src/world/MapLayout';
import { readPng } from './helpers/png';
import { newCharacter, saveAndLoad, withoutStorage } from './helpers/session';

const pub = (url: string): string => path.join(process.cwd(), 'public', url);
const SHOP = SHOPS.vanguard_master;
const TOME = tomeItemId('cleaving_strike');

function opaqueAndClear(file: string): { opaque: number; clear: number; partial: number } {
  const png = readPng(file);
  let opaque = 0;
  let clear = 0;
  let partial = 0;
  for (let i = 3; i < png.data.length; i += 4) {
    if (png.data[i] === 255) opaque++;
    else if (png.data[i] === 0) clear++;
    else partial++;
  }
  return { opaque, clear, partial };
}

test('Vanguard skill icons: the supplied 8 icons as one 32 px sheet, each skill on its own frame', () => {
  const sheet = readPng(pub(VANGUARD_SKILL_ICON_SHEET.url));
  assert.deepEqual([sheet.width, sheet.height], [32 * 8, 32]);
  const px = opaqueAndClear(pub(VANGUARD_SKILL_ICON_SHEET.url));
  assert.equal(px.partial, 0, 'crisp pixel art: no half-transparent pixels');
  assert.ok(px.clear > 0 && px.opaque > 0, 'transparent background kept');
  VANGUARD_SKILLS.forEach((id, i) => {
    assert.deepEqual(SKILL_DEFINITIONS[id].icon, { sheet: 'vanguard_skills', frame: i }, id);
    assert.deepEqual(skillIcon(id), { texture: VANGUARD_SKILL_ICON_TEXTURE, frame: i, hudScale: 1, largeScale: 1 });
    // every frame holds a picture
    let opaque = 0;
    for (let y = 0; y < 32; y++) for (let x = i * 32; x < i * 32 + 32; x++) if (sheet.data[(y * sheet.width + x) * 4 + 3]) opaque++;
    assert.ok(opaque > 80, `${id}: frame ${i} is drawn`);
  });
  // the Drifter's skills keep their icons
  assert.equal(typeof SKILL_DEFINITIONS.drifter_lv1.icon, 'string');
  // the sources are kept, and the tool that made the sheet is part of the project
  for (const id of VANGUARD_SKILLS) assert.ok(fs.existsSync(path.join(process.cwd(), `art-source/ui/skills/vanguard_active/supplied_64/icons/${id}_64x64.png`)));
  assert.ok(fs.existsSync(path.join(process.cwd(), 'tools/make-vanguard-skill-icons.mjs')));
});

test('skill tomes: 8 real catalog items, one per Vanguard skill, 32 x 32 transparent icons, one per slot', () => {
  assert.deepEqual([...VANGUARD_TOME_SKILLS], [...VANGUARD_SKILLS]);
  for (const skill of VANGUARD_TOME_SKILLS) {
    const id = tomeItemId(skill);
    const def = itemDefinition(id)!;
    assert.ok(ITEM_CATALOG.has(id), id);
    assert.deepEqual([def.category, def.tomeOf, def.teaches, def.stackable, def.equipmentSlot, def.use], ['skill_tome', skill, undefined, false, null, undefined]);
    assert.deepEqual(itemProblems(def), []);
    assert.deepEqual([def.icon.width, def.icon.height], [32, 32]);
    const png = readPng(pub(def.icon.url));
    assert.deepEqual([png.width, png.height], [32, 32]);
    const px = opaqueAndClear(pub(def.icon.url));
    assert.equal(px.partial, 0, `${id}: crisp`);
    assert.ok(px.clear > 0, `${id}: transparent around the book`);
  }
  // one book design: every tome shares the cover's outer pixels (only the emblem differs)
  const icons = VANGUARD_TOME_SKILLS.map((s) => readPng(pub(itemDefinition(tomeItemId(s))!.icon.url)));
  const at = (png: { data: Uint8Array }, x: number, y: number): string => Array.from(png.data.subarray((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)).join(',');
  for (const [x, y] of [[0, 0], [2, 10], [27, 1], [15, 25], [29, 15], [15, 30]]) for (const png of icons) assert.equal(at(png, x, y), at(icons[0]!, x, y), `${x},${y}`);
  assert.notEqual(Buffer.from(icons[0]!.data).toString('hex'), Buffer.from(icons[1]!.data).toString('hex'), 'different emblems');
});

test('skill tomes: named in both languages; the Inventory shows the type, the skill and who learns it', () => {
  withoutStorage(() => {
    initLanguage();
    setLanguage('th');
    const info = itemInfo(TOME)!;
    assert.equal(info.name, 'ตำรา Cleaving Strike');
    assert.equal(info.type, 'ตำราสกิล');
    assert.deepEqual(info.effects, ['ตำราของสกิล Cleaving Strike', 'ใช้เพื่อเรียนสกิลนี้ (เฉพาะ Vanguard)']);
    setLanguage('en');
    assert.equal(itemInfo(tomeItemId('iron_will'))!.name, 'Iron Will Tome');
    assert.equal(itemInfo(TOME)!.type, 'Skill Tome');
    assert.deepEqual(itemInfo(TOME)!.effects, ['Tome of Cleaving Strike', 'Use to learn the skill (Vanguard only)']);
    setLanguage('th');
  });
  // its own category (not a scroll, not a consumable): learning from it is tested in vanguardTomes.test.ts
  assert.equal(itemDefinition(TOME)!.category, 'skill_tome');
});

test('Vanguard Master: a Dawnkeep NPC on open ground in the plaza, running the tome shop', () => {
  const npc = NPC_DEFINITIONS.vanguard_master;
  assert.deepEqual([npc.name, npc.mapId, npc.tile, npc.facing], ['Vanguard Master', 'dawnkeep', { col: 39, row: 51 }, 'SE']);
  // on the map as the game places it (a placement saved from the map editor gives a copy, so it is compared by id)
  const onMap = npcsOnMap('dawnkeep').find((n) => n.id === npc.id);
  assert.ok(onMap, 'stands on Dawnkeep');
  assert.deepEqual(onMap.tile, npc.tile, 'where the shop is expected (a move in the map editor must update this test)');
  const png = readPng(pub(npc.art.url));
  assert.deepEqual([png.width, png.height], [64, 64]);
  assert.ok(fs.existsSync(path.join(process.cwd(), 'art-source/npcs/vanguard_master/VanguardMaster.png')));
  // reachable: not on a blocked tile of the map as it is played (saved objects included)
  const layout = new MapLayout(withSavedObjects(DAWNKEEP));
  assert.ok(!layout.isTileBlocked(npc.tile.col, npc.tile.row), 'the NPC stands on open ground');
  assert.ok([[1, 0], [0, 1], [1, 1]].some(([dc, dr]) => !layout.isTileBlocked(npc.tile.col + dc!, npc.tile.row + dr!)), 'a free tile in front of it to talk from');
  // its shop: the 8 tomes at 1 Gold each; the other NPCs run none
  assert.equal(shopOfNpc('vanguard_master'), SHOP);
  assert.equal(shopOfNpc('vanguard_instructor'), null);
  assert.deepEqual(SHOP.items, VANGUARD_TOME_SKILLS.map((s) => ({ itemId: tomeItemId(s), price: 1 })));
});

test('purchase rules: for sale, enough Gold, room in the bag - else nothing changes', () => {
  const bag = createInventory();
  const ok = checkPurchase(SHOP, TOME, 1, 5, bag);
  assert.ok(ok.ok && ok.cost === 1 && itemCount(ok.inventory, TOME) === 1);
  assert.equal(itemCount(bag, TOME), 0, 'the given state is never changed');
  assert.deepEqual(checkPurchase(SHOP, 'consumable_red_healing_potion', 1, 5, bag), { ok: false, error: 'notForSale' });
  assert.deepEqual(checkPurchase(SHOP, TOME, 1, 0, bag), { ok: false, error: 'notEnoughGold' });
  assert.deepEqual(checkPurchase(SHOP, TOME, 3, 2, bag), { ok: false, error: 'notEnoughGold' });
  assert.deepEqual(checkPurchase(SHOP, TOME, 0, 5, bag), { ok: false, error: 'invalidQuantity' });
  let full = bag;
  for (let i = 0; i < INVENTORY_SLOT_COUNT; i++) {
    const r = addItem(full, 'weapon_rusty_dagger', 1);
    assert.ok(r.ok);
    full = r.state;
  }
  assert.deepEqual(checkPurchase(SHOP, TOME, 1, 5, full), { ok: false, error: 'bagFull' });
  assert.equal(listingOf(SHOP, TOME)?.price, 1);
});

test('buying: Gold is paid and the tome lands in the bag together; refused purchases change nothing; saved', () => {
  withoutStorage(() => {
    const c = newCharacter('Buyer');
    // no Gold: refused, nothing changes
    assert.equal(GoldService.get(c), 0);
    assert.equal(ShopService.problem(c, 'vanguard_master', TOME), 'notEnoughGold');
    assert.equal(ShopService.buy(c, 'vanguard_master', TOME), 'notEnoughGold');
    assert.equal(itemCount(c.inventory, TOME), 0);
    // 3 Gold: two tomes bought, 1 Gold left; the HUD / Inventory listeners hear about it
    GoldService.add(c, 3);
    const gold: number[] = [];
    const gained: string[] = [];
    const offGold = GoldService.onChange((_c, g) => gold.push(g));
    const offGained = InventoryService.onGained((_c, id) => gained.push(id));
    assert.equal(ShopService.buy(c, 'vanguard_master', TOME), null);
    assert.equal(ShopService.buy(c, 'vanguard_master', tomeItemId('war_cry')), null);
    offGold();
    offGained();
    assert.equal(GoldService.get(c), 1);
    assert.deepEqual(gold, [2, 1]);
    assert.deepEqual(gained, [TOME, tomeItemId('war_cry')]);
    assert.equal(itemCount(c.inventory, TOME), 1);
    // not for sale here
    assert.equal(ShopService.buy(c, 'vanguard_master', 'consumable_red_healing_potion'), 'notForSale');
    assert.equal(GoldService.get(c), 1);
    // a full bag: refused before any Gold is taken
    let s = InventoryService.state(c);
    while (s.bag.includes(null)) {
      const r = addItem(s, 'weapon_rusty_dagger', 1);
      assert.ok(r.ok);
      s = r.state;
    }
    c.inventory = s;
    assert.equal(ShopService.buy(c, 'vanguard_master', TOME), 'bagFull');
    assert.equal(GoldService.get(c), 1, 'no Gold taken for a purchase that did not happen');
    // the purchase survives a save file
    const loaded = saveAndLoad(c);
    assert.equal(GoldService.get(loaded), 1);
    assert.equal(itemCount(loaded.inventory, tomeItemId('war_cry')), 1);
  });
});

test('GoldService.spend: whole positive amounts, all or nothing', () => {
  const c = newCharacter('Spender');
  GoldService.add(c, 5);
  assert.equal(GoldService.spend(c, 6), false);
  assert.equal(GoldService.spend(c, 0), false);
  assert.equal(GoldService.spend(c, 1.5), false);
  assert.equal(GoldService.get(c), 5);
  assert.equal(GoldService.spend(c, 5), true);
  assert.equal(GoldService.get(c), 0);
});

test('shop window layout: tabs, two columns of goods, details with BUY and the footer, all inside the window', () => {
  const inside = (r: Rect, o: Rect): boolean => r[0] >= o[0] && r[1] >= o[1] && r[0] + r[2] <= o[0] + o[2] && r[1] + r[3] <= o[1] + o[3];
  for (const [w, h] of [[960, 720], [987, 480], [1280, 720]]) {
    const L = shopWindowLayout(w, h, 8);
    const win: Rect = [0, 0, L.window[2], L.window[3]];
    assert.equal(L.window[2], SHOP_WINDOW_WIDTH);
    for (const r of [L.title, L.tabs.buy, L.tabs.sell, L.panels.list, L.panels.detail, L.footer, L.close]) assert.ok(inside(r, win));
    assert.equal(L.rows.length, 8);
    for (const r of L.rows) assert.ok(inside(r, L.panels.list));
    assert.equal(new Set(L.rows.map((r) => r[0])).size, 2, 'two columns');
    assert.ok(inside(L.detail.button, L.panels.detail));
    assert.ok(inside(L.detail.icon, L.panels.detail));
    assert.ok(L.tabs.buy[0] + L.tabs.buy[2] <= L.tabs.sell[0], 'Buy left of Sell');
    // Sell: the quantity row inside the details, left of SELL and above it; the pager on the list's caption row
    const Q = L.detail.qty;
    for (const r of [Q.minus, Q.value, Q.plus, Q.max]) assert.ok(inside(r, L.panels.detail));
    assert.ok(Q.minus[0] + Q.minus[2] <= Q.value[0] && Q.value[0] + Q.value[2] <= Q.plus[0] && Q.plus[0] + Q.plus[2] <= Q.max[0]);
    assert.ok(Q.minus[1] + Q.minus[3] <= L.detail.button[1] || Q.max[0] + Q.max[2] <= L.detail.button[0], 'the quantity row never covers SELL');
    assert.ok(Q.totalX > Q.max[0] + Q.max[2]);
    for (const r of [L.pager.prev, L.pager.next]) {
      assert.ok(inside(r, L.panels.list));
      assert.ok(r[1] + r[3] <= L.rows[0]![1], 'above the first row');
    }
    // no two rows overlap
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
      const a = L.rows[i]!;
      const b = L.rows[j]!;
      assert.ok(a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1]);
    }
  }
});

test('the shop window: Buy and Sell tabs; SELL asks first, then sells once through ShopService; every window path knows the shop', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/ui/shop/ShopWindow.ts'), 'utf8');
  // both tabs open their mode; Sell only in a shop that buys items
  assert.match(src, /const buyZone = tabZone\(scene, L\.tabs\.buy, \(\) => this\.setMode\('buy'\)\);/);
  assert.match(src, /const sellZone = tabZone\(scene, L\.tabs\.sell, \(\) => this\.setMode\('sell'\)\);/);
  assert.match(src, /if \(mode === 'sell' && !this\.shop\.buysItems\) return;/);
  assert.doesNotMatch(src, /sellMock|sellSoon/);
  // SELL opens the confirmation; only its SELL sells - exactly the confirmed slot / item / amount, once
  assert.match(src, /new FrameButton\(scene, this\.root, D\.button, INV_COLORS\.lineText, \(\) => this\.askSell\(\)\)/);
  assert.match(src, /this\.pending = sale;\s*const gold = [^;]+;\s*this\.confirm\.show\(/);
  assert.match(src, /const sale = this\.pending;\s*this\.pending = null;/, 'the pending sale is used up before selling');
  assert.match(src, /ShopService\.sell\(this\.character, this\.shop\.id, sale\.bagIndex, sale\.itemId, sale\.quantity\)/);
  assert.equal(src.match(/ShopService\.sell\(/g)?.length, 1, 'one place sells');
  assert.match(src, /this\.pending \|\| this\.confirm\.isOpen\) return;/, 'no second confirmation while one is open');
  // closing the shop drops the confirmation and the pending sale
  assert.match(src, /close\(\): void \{\s*if \(!this\.open\) return;\s*this\.selectedId = null;\s*this\.pending = null;\s*this\.confirm\.close\(\);/);
  const uiSrc = fs.readFileSync(path.join(process.cwd(), 'src/scenes/GameUIScene.ts'), 'utf8');
  assert.match(uiSrc, /shop\.onSold = /);
  assert.match(uiSrc, /shop\.onSaleProblem = /);
  const ui = fs.readFileSync(path.join(process.cwd(), 'src/scenes/GameUIScene.ts'), 'utf8');
  assert.match(ui, /if \(this\.shopWindow\?\.isOpen\) \{\n\s+this\.shopWindow\.close\(\);/, 'Esc closes it');
  assert.match(ui, /this\.autoWindow, this\.shopWindow\];/, 'the hotbar is blocked while it is open');
  const game = fs.readFileSync(path.join(process.cwd(), 'src/scenes/GameScene.ts'), 'utf8');
  assert.match(game, /shopOfNpc\(id\) !== null/, 'a shopkeeper is talkable (click, Space, the mobile action button)');
  assert.match(game, /ui\.openShop\(shop\.id, name\)/);
});
