import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { autoSkillList } from '../src/autoplay/AutoPlayRules';
import { createAutoPlaySettings } from '../src/autoplay/AutoPlaySettings';
import type { CharacterData } from '../src/data/CharacterData';
import { createVanguardTestCharacter } from '../src/dev/VanguardFixture';
import { GoldService } from '../src/economy/GoldService';
import { HotbarService } from '../src/hotbar/HotbarService';
import { initLanguage, setLanguage, translate } from '../src/i18n';
import { characterInventorySource } from '../src/inventory/CharacterInventorySource';
import { InventoryService } from '../src/inventory/InventoryService';
import { bagIndexOf, itemCount } from '../src/inventory/InventoryState';
import { slotAction } from '../src/inventory/InventorySlots';
import { scrollProblem, skillTaughtBy, type ScrollProblem } from '../src/items/ConsumableUse';
import { itemDefinition, tomeItemId, VANGUARD_TOME_SKILLS } from '../src/items/ItemCatalog';
import { ShopService } from '../src/shop/ShopService';
import { SHOPS } from '../src/shop/ShopDefinitions';
import { isSkillUnlocked } from '../src/skills/ActiveSkills';
import { createSkills } from '../src/skills/LearnedSkills';
import { SKILL_DEFINITIONS, skillsOfClass } from '../src/skills/SkillDefinitions';
import { skillWeaponOk } from '../src/skills/SkillMath';
import { SkillService } from '../src/skills/SkillService';
import { VANGUARD_SKILLS } from '../src/skills/VanguardSkillData';
import { heldWeaponType } from '../src/status/CharacterStatusService';
import { newCharacter, saveAndLoad, withoutStorage } from './helpers/session';

const GREATSWORD = 'vanguard_iron_greatsword';
const SWORD_SHIELD = 'vanguard_wood_sword_shield';

/** A Vanguard who knows no skill yet (the test fixture learns all 8: they are taken away again). */
function freshVanguard(): CharacterData {
  const c = createVanguardTestCharacter({ name: 'Tomes' });
  c.skills = createSkills();
  return c;
}

/** Uses a tome as GameScene.useScroll does: every rule first, then ONE is taken out and the skill is learned. */
function useTome(c: CharacterData, itemId: string): ScrollProblem | null {
  const problem = scrollProblem(itemId, {
    alive: true,
    blocked: false,
    quantity: itemCount(c.inventory, itemId),
    learned: (s) => SkillService.isLearned(c, s),
    classId: c.classId,
  });
  if (problem) return problem;
  const skill = skillTaughtBy(itemId)!;
  assert.ok(InventoryService.consumeOne(c, itemId, bagIndexOf(c.inventory, itemId)));
  assert.ok(SkillService.learn(c, skill));
  return null;
}

/** Equips a real Vanguard weapon from the bag (it is added first). */
function wield(c: CharacterData, itemId: string): void {
  if (itemCount(c.inventory, itemId) === 0) assert.equal(InventoryService.add(c, itemId, 1), null);
  assert.equal(InventoryService.equip(c, bagIndexOf(c.inventory, itemId), 'weapon'), null);
}

test('all 8 Vanguard tomes: bought for 1 Gold each, each teaches its own skill at Lv.1 and is used up', () => {
  withoutStorage(() => {
    const c = freshVanguard();
    GoldService.add(c, 8);
    assert.deepEqual(VANGUARD_TOME_SKILLS, VANGUARD_SKILLS, 'one tome per Vanguard skill');
    const learned: string[] = [];
    const off = SkillService.onLearned((x, id) => x === c && learned.push(id));
    for (const skill of VANGUARD_TOME_SKILLS) {
      const tome = tomeItemId(skill);
      assert.equal(SHOPS.vanguard_master.items.find((i) => i.itemId === tome)?.price, 1, `${tome} costs 1 Gold`);
      assert.equal(ShopService.buy(c, 'vanguard_master', tome), null, `buy ${tome}`);
      assert.equal(itemCount(c.inventory, tome), 1);
      assert.equal(isSkillUnlocked(c, skill), false, `${skill} locked before its tome`);
      assert.equal(useTome(c, tome), null, `learn from ${tome}`);
      assert.equal(itemCount(c.inventory, tome), 0, `exactly one ${tome} used up`);
      assert.equal(isSkillUnlocked(c, skill), true);
      assert.equal(SkillService.level(c, skill), 1, `${skill} at Skill Lv.1`);
    }
    off();
    assert.equal(GoldService.get(c), 0, '8 x 1 Gold');
    assert.deepEqual(learned, [...VANGUARD_SKILLS], 'each learned once, in order (the Skill window and hotbar refresh on this)');
    assert.deepEqual(SkillService.state(c), { learned: [...VANGUARD_SKILLS] }, 'no levels above 1 stored');
  });
});

test('a known skill: the tome is refused and kept', () => {
  withoutStorage(() => {
    const c = freshVanguard();
    const tome = tomeItemId('war_cry');
    assert.equal(InventoryService.add(c, tome, 1), null);
    assert.equal(InventoryService.add(c, tome, 1), null);
    assert.equal(useTome(c, tome), null);
    assert.equal(useTome(c, tome), 'alreadyLearned');
    assert.equal(itemCount(c.inventory, tome), 1, 'the second tome is not consumed');
    assert.equal(SkillService.learn(c, 'war_cry'), false, 'never twice');
  });
});

test('only a Vanguard learns from a Vanguard tome: a Drifter is refused and keeps it; Drifter scrolls are unchanged', () => {
  withoutStorage(() => {
    const d = newCharacter('Drifter');
    for (const skill of VANGUARD_TOME_SKILLS) {
      const tome = tomeItemId(skill);
      assert.equal(InventoryService.add(d, tome, 1), null);
      assert.equal(useTome(d, tome), 'wrongClass', tome);
      assert.equal(itemCount(d.inventory, tome), 1, `${tome} kept`);
      assert.equal(SkillService.isLearned(d, skill), false);
    }
    // an unknown class or none given: refused too
    const ctx = { alive: true, blocked: false, quantity: 1, learned: () => false };
    assert.equal(scrollProblem(tomeItemId('iron_will'), ctx), 'wrongClass');
    assert.equal(scrollProblem(tomeItemId('iron_will'), { ...ctx, classId: 'vanguard' }), null);
    // the other rules come first and also keep the tome
    assert.equal(scrollProblem(tomeItemId('iron_will'), { ...ctx, classId: 'vanguard', alive: false }), 'dead');
    assert.equal(scrollProblem(tomeItemId('iron_will'), { ...ctx, classId: 'vanguard', blocked: true }), 'blocked');
    assert.equal(scrollProblem(tomeItemId('iron_will'), { ...ctx, classId: 'vanguard', quantity: 0 }), 'none');
    // Drifter scrolls: no class rule (as before)
    assert.equal(scrollProblem('scroll_heal', ctx), null);
    assert.equal(skillTaughtBy('scroll_heal'), 'drifter_heal');
    assert.equal(skillTaughtBy('consumable_red_healing_potion'), null);
  });
});

test('learning ignores the weapon in hand; casting still needs the skill weapon', () => {
  withoutStorage(() => {
    for (const hold of [null, GREATSWORD, SWORD_SHIELD]) {
      const c = freshVanguard();
      if (hold) wield(c, hold);
      for (const skill of VANGUARD_TOME_SKILLS) {
        assert.equal(InventoryService.add(c, tomeItemId(skill), 1), null);
        assert.equal(useTome(c, tomeItemId(skill)), null, `${skill} learned holding ${hold ?? 'nothing'}`);
      }
      assert.equal(SkillService.state(c).learned.length, 8);
      const weapon = heldWeaponType(c);
      for (const skill of VANGUARD_TOME_SKILLS) {
        const def = SKILL_DEFINITIONS[skill];
        // the cast rule (GameScene.skillUsable): a weapon skill needs its weapon, a buff needs none
        const expected = def.kind === 'buff' || (def.kind === 'weapon' && def.weapon === weapon);
        assert.equal(skillWeaponOk(def, weapon), expected, `${skill} with ${weapon ?? 'nothing'}`);
      }
    }
  });
});

test('learned skills: assignable to the hotbar and used by Auto Play; kept across weapon swaps and Save / Load', () => {
  withoutStorage(() => {
    const c = freshVanguard();
    wield(c, GREATSWORD);
    const entry = (skillId: (typeof VANGUARD_SKILLS)[number]) => ({ type: 'skill', skillId }) as const;
    assert.equal(HotbarService.assign(c, 0, entry('cleaving_strike')), false, 'a locked skill cannot be assigned');
    VANGUARD_TOME_SKILLS.forEach((skill, slot) => {
      assert.equal(InventoryService.add(c, tomeItemId(skill), 1), null);
      assert.equal(useTome(c, tomeItemId(skill)), null);
      assert.equal(HotbarService.assign(c, slot, entry(skill)), true, `${skill} on slot ${slot + 1}`);
    });
    // Auto Play's rotation: every learned skill on the hotbar (attack and buff skills)
    assert.deepEqual(autoSkillList(HotbarService.state(c), (id) => SkillService.isLearned(c, id), createAutoPlaySettings()), [...VANGUARD_SKILLS]);
    // weapon swaps never touch what was learned
    wield(c, SWORD_SHIELD);
    assert.ok(!('error' in InventoryService.unequip(c, 'weapon')));
    assert.equal(heldWeaponType(c), null, 'bare hands');
    wield(c, GREATSWORD);
    assert.equal(SkillService.state(c).learned.length, 8);
    // Save / Load: skills at Lv.1 and the hotbar come back
    const loaded = saveAndLoad(c);
    assert.equal(loaded.classId, 'vanguard');
    for (const skill of VANGUARD_SKILLS) assert.ok(isSkillUnlocked(loaded, skill) && SkillService.level(loaded, skill) === 1, skill);
    assert.deepEqual(HotbarService.state(loaded), HotbarService.state(c));
  });
});

test('Inventory: a tome offers USE; the Skill window names the tome of a locked skill', () => {
  const c = freshVanguard();
  const tome = tomeItemId('shield_bash');
  assert.equal(InventoryService.add(c, tome, 1), null);
  const source = characterInventorySource(c);
  const index = bagIndexOf(c.inventory, tome);
  assert.deepEqual(slotAction(source, { kind: 'bag', index }), { kind: 'scroll', itemId: tome });
  assert.equal(source.consumableAt?.(index), null);
  assert.deepEqual(skillsOfClass('vanguard'), VANGUARD_SKILLS);
  for (const skill of VANGUARD_SKILLS) {
    assert.equal(SKILL_DEFINITIONS[skill].scrollItemId, tomeItemId(skill));
    assert.equal(itemDefinition(tomeItemId(skill))?.tomeOf, skill);
  }
});

test('notifications: success and refusals in both languages', () => {
  withoutStorage(() => {
    initLanguage(null);
    const keys = ['notifications.skillLearned', 'notifications.alreadyLearned', 'notifications.wrongClass', 'itemInfo.tomeLearn'] as const;
    setLanguage('en');
    assert.equal(translate('notifications.wrongClass', { class: 'Vanguard', skill: 'War Cry' }), 'Only a Vanguard can learn War Cry');
    const en = keys.map((k) => translate(k, { class: 'X', skill: 'Y' }));
    setLanguage('th');
    assert.equal(translate('notifications.wrongClass', { class: 'Vanguard', skill: 'War Cry' }), 'เฉพาะ Vanguard เท่านั้นที่เรียนสกิล War Cry ได้');
    const th = keys.map((k) => translate(k, { class: 'X', skill: 'Y' }));
    keys.forEach((k, i) => {
      assert.notEqual(en[i], k, `${k} has English text`);
      assert.notEqual(th[i], k, `${k} has Thai text`);
      assert.notEqual(en[i], th[i], `${k} is translated`);
    });
  });
});

test('wiring: the game routes tomes to the learning path with the character class, and says why a tome was refused', () => {
  const read = (p: string): string => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
  const game = read('src/scenes/GameScene.ts');
  assert.match(game, /category === 'skill_scroll' \|\| category === 'skill_tome'\) return this\.useScroll\(itemId, bagIndex\)/);
  assert.match(game, /classId: character\.classId,/);
  assert.match(game, /const skill = skillTaughtBy\(itemId\);\s+if \(!skill \|\| !InventoryService\.consumeOne\(character, itemId, bagIndex\)\) return 'none';\s+SkillService\.learn\(character, skill\);/);
  const ui = read('src/scenes/GameUIScene.ts');
  assert.match(ui, /problem === 'wrongClass'/);
  assert.match(ui, /this\.reportUse\(problem, itemId\)/);
  assert.match(ui, /SkillService\.onLearned\(\(c, skillId\) => \{\s+if \(c === character\) this\.itemNotifications\?\.showText\(t\('notifications\.skillLearned'/);
});
