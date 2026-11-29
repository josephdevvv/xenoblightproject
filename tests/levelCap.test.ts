import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { GoldService } from '../src/economy/GoldService';
import { initLanguage, setLanguage, t } from '../src/i18n';
import { labels } from '../src/i18n/labels';
import { ADVANCED_CLASS_LEVEL_CAP, awardExp, CLASS_LEVEL_CAPS, classLevelCap, isAtLevelCap } from '../src/progression/ClassLevelCaps';
import { expToNextLevel, totalExpBetween } from '../src/progression/ExpCurve';
import { levelProgress } from '../src/progression/LevelProgression';
import { CharacterStatusService } from '../src/status/CharacterStatusService';
import { STATUS_RULES } from '../src/status/StatTypes';
import { ANNOUNCEMENT_BOX, ANNOUNCEMENT_TIMING, announcementAlpha, announcementDone, announcementLayout, announcementTextWidth } from '../src/ui/notifications/AnnouncementTiming';
import { newCharacter, saveAndLoad, withoutStorage } from './helpers/session';

const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const TO_CAP = totalExpBetween(1, 10);

test('class level caps: Drifter 10, every other class 50, never above the game maximum', () => {
  assert.deepEqual(CLASS_LEVEL_CAPS, { drifter: 10, vanguard: 50 });
  assert.equal(classLevelCap('drifter'), 10);
  assert.equal(ADVANCED_CLASS_LEVEL_CAP, 50);
  for (const id of ['vanguard', 'class1', '', 'toString', '__proto__', 'constructor']) assert.equal(classLevelCap(id), 50, `"${id}"`);
  assert.ok(classLevelCap('drifter') <= STATUS_RULES.maxLevel && ADVANCED_CLASS_LEVEL_CAP <= STATUS_RULES.maxLevel);
  assert.equal(isAtLevelCap(9, 10), false);
  assert.equal(isAtLevelCap(10, 10), true);
  assert.equal(isAtLevelCap(14, 10), true, 'above the cap (older save) counts as capped');
});

test('EXP under a cap: levels up to it, the excess is discarded, nothing is gained or stored at the cap', () => {
  // an ordinary gain below the cap is exactly the old rule
  assert.deepEqual(awardExp(1, 0, 50, 10), { level: 1, exp: 50, levelsGained: 0, gained: 50, reachedCap: false });
  const one = awardExp(1, 0, expToNextLevel(1) + 7, 10);
  assert.deepEqual(one, { level: 2, exp: 7, levelsGained: 1, gained: expToNextLevel(1) + 7, reachedCap: false });
  // exactly to the cap, and far past it: Lv.10 with 0 EXP either way
  assert.deepEqual(awardExp(1, 0, TO_CAP, 10), { level: 10, exp: 0, levelsGained: 9, gained: TO_CAP, reachedCap: true });
  assert.deepEqual(awardExp(1, 0, TO_CAP + 999_999, 10), { level: 10, exp: 0, levelsGained: 9, gained: TO_CAP + 999_999, reachedCap: true });
  const last = awardExp(9, expToNextLevel(9) - 1, 500, 10);
  assert.deepEqual([last.level, last.exp, last.levelsGained, last.reachedCap], [10, 0, 1, true], 'the overflow of the last level-up is thrown away');
  // at the cap: nothing, however much and however often; never "reached" again
  for (const amount of [1, 60, 1_000_000]) assert.deepEqual(awardExp(10, 0, amount, 10), { level: 10, exp: 0, levelsGained: 0, gained: 0, reachedCap: false });
  assert.deepEqual(awardExp(10, 345, 60, 10), { level: 10, exp: 0, levelsGained: 0, gained: 0, reachedCap: false }, 'stale EXP at the cap is not kept');
  assert.deepEqual(awardExp(14, 20, 60, 10), { level: 14, exp: 0, levelsGained: 0, gained: 0, reachedCap: false }, 'above the cap: kept, never lowered');
  // nonsense amounts never count
  for (const amount of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(awardExp(3, 10, amount, 10).gained, 0, String(amount));
  assert.equal(awardExp(3, 10, 9.9, 10).gained, 9);
  // the same Lv.10 / 0 EXP under the Class 1 cap goes on normally, up to 50
  const on = awardExp(10, 0, expToNextLevel(10) + 3, 50);
  assert.deepEqual(on, { level: 11, exp: 3, levelsGained: 1, gained: expToNextLevel(10) + 3, reachedCap: false });
  const top = awardExp(10, 0, totalExpBetween(10, 50) + 12_345, 50);
  assert.deepEqual([top.level, top.exp, top.reachedCap], [50, 0, true]);
});

test('a Drifter: reaches Lv.10 once, then no EXP, level, stat point or passive point from any amount; Gold goes on', () => {
  withoutStorage(() => {
    const c = newCharacter('Capped');
    assert.equal(CharacterStatusService.levelCap(c), 10);
    const reached: string[] = [];
    const changes: number[] = [];
    const offCap = CharacterStatusService.onLevelCapReached((who) => void reached.push(who.name));
    const offChange = CharacterStatusService.onChange((who) => void (who === c && changes.push(who.status.level)));
    try {
      CharacterStatusService.gainExp(c, TO_CAP - 1);
      assert.deepEqual([c.status.level, CharacterStatusService.isAtLevelCap(c), reached.length], [9, false, 0]);
      const a = CharacterStatusService.awardExp(c, 5_000);
      assert.deepEqual([a.level, a.exp, a.levelsGained, a.gained, a.reachedCap], [10, 0, 1, 5_000, true]);
      assert.deepEqual([c.status.level, c.status.exp], [10, 0], 'no overflow kept');
      assert.deepEqual(reached, ['Capped'], 'announced once, at that moment');
      const atCap = JSON.stringify({ status: c.status, passives: c.passives });
      const before = changes.length;
      // kills, quest rewards, anything: nothing moves
      for (const amount of [12, 150, 9_999_999]) {
        const r = CharacterStatusService.awardExp(c, amount);
        assert.deepEqual([r.gained, r.levelsGained, r.reachedCap], [0, 0, false]);
        assert.equal(CharacterStatusService.gainExp(c, amount), 0);
      }
      assert.equal(JSON.stringify({ status: c.status, passives: c.passives }), atCap, 'level, EXP, stat points and passive points unchanged');
      assert.equal(changes.length, before, 'nothing is even announced as changed');
      assert.deepEqual(reached, ['Capped'], 'never announced again');
      // stat points: exactly those of levels 2..10; passive points: those of the Drifter tree, which end at Lv.10
      assert.equal(c.status.statPoints, 9 * STATUS_RULES.pointsPerLevel);
      assert.equal(c.passives!.rewardedLevel, 10);
      // Gold is not EXP
      assert.equal(GoldService.add(c, 25), 25);
      assert.equal(c.gold, 25);
    } finally {
      offCap();
      offChange();
    }
  });
});

test('save / load at the cap: still Lv.10 with 0 EXP, still capped, no second announcement; older saves are handled', () => {
  withoutStorage(() => {
    const c = newCharacter('Saved');
    CharacterStatusService.gainExp(c, TO_CAP + 400);
    const reached: string[] = [];
    const off = CharacterStatusService.onLevelCapReached((who) => void reached.push(who.name));
    try {
      const loaded = saveAndLoad(c);
      assert.deepEqual([loaded.status.level, loaded.status.exp], [10, 0]);
      assert.equal(CharacterStatusService.isAtLevelCap(loaded), true);
      assert.deepEqual(loaded.status, c.status);
      assert.deepEqual(loaded.passives, c.passives);
      assert.equal(CharacterStatusService.gainExp(loaded, 100_000), 0);
      assert.deepEqual([loaded.status.level, loaded.status.exp], [10, 0]);
      assert.deepEqual(reached, [], 'loading a capped character announces nothing');

      // a file from before the cap, Lv.9 holding more EXP than Lv.9 needs: the owed level-up stops at the cap
      const nine = newCharacter('Nine');
      CharacterStatusService.gainExp(nine, TO_CAP - 1);
      nine.status = { ...nine.status, exp: expToNextLevel(9) + 5_000 };
      const fixed = saveAndLoad(nine);
      assert.deepEqual([fixed.status.level, fixed.status.exp], [10, 0]);
      assert.equal(fixed.status.statPoints, 9 * STATUS_RULES.pointsPerLevel);

      // a Drifter saved above Lv.10 before caps existed: the level is kept, EXP is cleared, nothing more is gained
      const old = newCharacter('Old');
      CharacterStatusService.setLevel(old, 14);
      old.status = { ...old.status, exp: 77 };
      const kept = saveAndLoad(old);
      assert.deepEqual([kept.status.level, kept.status.exp, kept.status.statPoints], [14, 0, old.status.statPoints]);
      assert.equal(CharacterStatusService.gainExp(kept, 50_000), 0);
      assert.equal(kept.status.level, 14);
      assert.deepEqual(reached, []);

      // after a class change (not implemented yet - only the class id changes here) EXP goes on from Lv.10 / 0 to 50
      const promoted = saveAndLoad(c);
      promoted.classId = 'class1';
      assert.equal(CharacterStatusService.levelCap(promoted), 50);
      const r = CharacterStatusService.awardExp(promoted, expToNextLevel(10) + 9);
      assert.deepEqual([r.level, r.exp, r.levelsGained, r.gained], [11, 9, 1, expToNextLevel(10) + 9]);
      CharacterStatusService.gainExp(promoted, totalExpBetween(11, 50) + 1_000_000);
      assert.deepEqual([promoted.status.level, promoted.status.exp], [50, 0]);
      assert.deepEqual(reached, ['Saved'], 'the next cap (Lv.50) is announced when it is reached');
    } finally {
      off();
    }
  });
});

test('EXP bar and texts: full bar with MAX LEVEL at the cap; the announcement in Thai and English', () => {
  assert.equal(levelProgress(10, 0, 10), 1);
  assert.equal(levelProgress(9, 0, 10), 0);
  initLanguage({ getItem: () => null, setItem: () => undefined });
  assert.equal(t('hud.expMax'), 'MAX LEVEL');
  assert.equal(t('notices.levelCap', { class: labels.className('drifter'), level: 10 }), 'Drifter เลเวล 10 แล้ว! คุณจะไม่สามารถได้รับ EXP เพิ่มเติมได้อีก โปรดเปลี่ยนคลาสเพื่อปลดล็อกขีดจำกัดเลเวล');
  setLanguage('en');
  assert.equal(t('hud.expMax'), 'MAX LEVEL');
  assert.equal(t('notices.levelCap', { class: labels.className('drifter'), level: 10 }), 'Drifter has reached Lv.10! You can no longer gain EXP. Change your class to unlock further progression.');
  setLanguage('th');
});

test('announcement timing: 5 s in all, a smooth fade in and out, then gone; the box stays on the screen', () => {
  assert.deepEqual(ANNOUNCEMENT_TIMING, { totalMs: 5000, fadeInMs: 400, fadeOutMs: 600 });
  assert.equal(announcementAlpha(0), 0);
  assert.ok(announcementAlpha(200) > 0 && announcementAlpha(200) < 1);
  assert.equal(announcementAlpha(400), 1);
  assert.equal(announcementAlpha(2500), 1);
  assert.equal(announcementAlpha(4400), 1);
  assert.ok(announcementAlpha(4700) > 0 && announcementAlpha(4700) < 1);
  assert.equal(announcementAlpha(5000), 0);
  assert.equal(announcementAlpha(-1), 0);
  assert.equal(announcementAlpha(Number.NaN), 0);
  // monotonic in, monotonic out, no jump
  let prev = 0;
  for (let ms = 0; ms <= 400; ms += 10) {
    const a = announcementAlpha(ms);
    assert.ok(a >= prev && a - prev < 0.08, `fade in at ${ms}`);
    prev = a;
  }
  prev = 1;
  for (let ms = 4400; ms < 5000; ms += 10) {
    const a = announcementAlpha(ms);
    assert.ok(a <= prev && prev - a < 0.06, `fade out at ${ms}`);
    prev = a;
  }
  assert.equal(announcementDone(4999), false);
  assert.equal(announcementDone(5000), true);
  assert.equal(announcementDone(Number.NaN), true, 'a broken clock never leaves it on screen');
  // desktop 960 x 480, a narrow mobile view, and something tiny: inside the view, centred, above the middle
  for (const [w, h] of [[960, 480], [740, 360], [640, 300], [200, 120]] as const) {
    const tw = announcementTextWidth(w);
    assert.ok(tw >= 120 && tw <= ANNOUNCEMENT_BOX.maxWidth - ANNOUNCEMENT_BOX.padX * 2);
    const L = announcementLayout(w, h, tw, 40);
    assert.equal(L.x, Math.round((w - L.width) / 2), 'centred');
    if (w >= 400) assert.ok(L.x >= ANNOUNCEMENT_BOX.margin && L.x + L.width <= w - ANNOUNCEMENT_BOX.margin, `${w}: inside the view`);
    assert.ok(L.y >= ANNOUNCEMENT_BOX.margin);
    if (h >= 300) assert.ok(L.y + L.height / 2 <= h / 2, 'its middle is not below the screen centre');
  }
});

test('wiring: every EXP source goes through the cap; MAX LEVEL on the bar; one announcement, visual only', () => {
  const service = read('src/status/CharacterStatusService.ts');
  assert.match(service, /const r = awardExp\(character\.status\.level, character\.status\.exp, amount, classLevelCap\(character\.classId\)\);\s*if \(r\.gained <= 0\) return r;/);
  assert.match(service, /if \(r\.reachedCap\) for \(const listener of capListeners\) listener\(character\);/);
  assert.match(service, /gainExp\(character: CharacterData, amount: number\): number \{\s*return this\.awardExp\(character, amount\)\.levelsGained;/);
  assert.match(service, /normalizeExp\(character\.status, classLevelCap\(character\.classId\)\);/);
  assert.doesNotMatch(service, /STATUS_RULES\.maxLevel/, 'no EXP path with the old game-wide maximum');
  // the only places EXP is given: kills and quest rewards, both through the service
  const users: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.ts') && /CharacterStatusService\.(gainExp|awardExp)\(|\baddExp\(/.test(fs.readFileSync(p, 'utf8'))) users.push(path.relative(path.join(process.cwd(), 'src'), p).split(path.sep).join('/'));
    }
  };
  walk(path.join(process.cwd(), 'src'));
  assert.deepEqual(users.sort(), ['combat/CombatSystem.ts', 'progression/ClassLevelCaps.ts', 'progression/LevelProgression.ts', 'quests/QuestRewards.ts']);
  const combat = read('src/combat/CombatSystem.ts');
  const kill = combat.slice(combat.indexOf('private onKill('), combat.indexOf('showGoldGain(gold: number)'));
  assert.match(kill, /const award = CharacterStatusService\.awardExp\(this\.character, exp\);\s*const gold = GoldService\.add\(this\.character, monsterGoldReward\(monster\.definition\.id\)\);[^]*?const drop = rollDrop\(monster\.definition\.id, this\.rng\);[^]*?QuestService\.recordKill\(this\.character, monster\.definition\.id\);\s*if \(award\.gained > 0\) this\.showExpGain\(award\.gained, award\.levelsGained\);\s*this\.showGoldGain\(gold\);/, 'Gold and quest kills do not depend on EXP');
  assert.match(read('src/quests/QuestRewards.ts'), /const award = CharacterStatusService\.awardExp\(character, exp\);\s*return \{ exp: award\.gained, levels: award\.levelsGained \};/);
  // HUD
  const hud = read('src/ui/hud/DungeonHud.ts');
  assert.match(hud, /const cap = CharacterStatusService\.levelCap\(c\);\s*const ratio = levelProgress\(c\.status\.level, c\.status\.exp, cap\);/);
  assert.match(hud, /this\.expText\.setText\(c\.status\.level >= cap \? t\('hud\.expMax'\) : t\('hud\.exp', \{ percent: \(ratio \* 100\)\.toFixed\(2\) \}\)\);/);
  // the announcement: this character only, selected language, never interactive
  const ui = read('src/scenes/GameUIScene.ts');
  assert.match(ui, /CharacterStatusService\.onLevelCapReached\(\(c\) => \{\s*if \(c === character\) announcement\.show\('notices\.levelCap', \{ class: labels\.className\(c\.classId\), level: CharacterStatusService\.levelCap\(c\) \}\);/);
  assert.match(ui, /this\.announcement\?\.update\(delta\);/);
  assert.match(ui, /offLevelCap\(\);\s*announcement\.clear\(\);/);
  const view = read('src/ui/notifications/CenterAnnouncement.ts');
  assert.doesNotMatch(view, /setInteractive|\.on\('pointer|keyboard|add\.container/, 'nothing that could take input');
  assert.match(view, /localize\(scene, \(\) => \{\s*if \(this\.shown\) this\.draw\(this\.shown\);/, 'follows a language change');
  assert.match(view, /if \(announcementDone\(s\.ageMs\)\) \{\s*this\.clear\(\);/);
});
