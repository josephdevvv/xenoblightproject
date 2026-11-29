import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLASS_1_EXP_CURVE, class1ExpToNextLevel, EARLY_EXP_TO_NEXT, expToNextLevel, totalExpBetween } from '../src/progression/ExpCurve';
import { ADVANCED_CLASS_LEVEL_CAP, awardExp, CLASS_LEVEL_CAPS, classLevelCap } from '../src/progression/ClassLevelCaps';
import { addExp, levelProgress } from '../src/progression/LevelProgression';
import { MONSTER_EXP_REWARDS } from '../src/progression/MonsterExpRewards';
import { MONSTER_GOLD_REWARDS } from '../src/progression/MonsterGoldRewards';
import { levelRewardPoints, PASSIVE_TREES } from '../src/passives/PassiveTree';
import { CharacterStatusService } from '../src/status/CharacterStatusService';
import { STATUS_RULES } from '../src/status/StatTypes';
import { newCharacter, saveAndLoad, withoutStorage } from './helpers/session';

/** The specified Class 1 line, written out on its own. */
const required = (level: number): number => 1978 + 634 * (level - 10);

test('EXP table Lv.1-50: Lv.1-9 unchanged (3,800 to Lv.10), Lv.10-49 = 1,978 + 634 x (level - 10), the reference values', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(expToNextLevel), [80, 110, 140, 180, 220, 260, 310, 1000, 1500]);
  assert.equal(totalExpBetween(1, 10), 3800);
  for (let l = 10; l <= 49; l++) {
    assert.equal(expToNextLevel(l), required(l), `Lv.${l}`);
    assert.ok(Number.isInteger(expToNextLevel(l)) && expToNextLevel(l) > expToNextLevel(l - 1), `Lv.${l} grows`);
  }
  assert.deepEqual([10, 11, 19, 29, 39, 49].map(expToNextLevel), [1978, 2612, 7684, 14024, 20364, 26704]);
  assert.deepEqual(
    [totalExpBetween(10, 20), totalExpBetween(20, 30), totalExpBetween(30, 40), totalExpBetween(40, 50), totalExpBetween(10, 50), totalExpBetween(1, 50)],
    [48310, 111710, 175110, 238510, 573640, 577440],
  );
  // configurable in one place
  assert.deepEqual({ ...CLASS_1_EXP_CURVE }, { fromLevel: 10, toLevel: 49, base: 1978, perLevel: 634 });
  assert.equal(class1ExpToNextLevel(25), required(25));
  assert.equal(Object.keys(EARLY_EXP_TO_NEXT).length, 9);
});

test('caps: Drifter Lv.10, Vanguard and every later Class 1 class Lv.50 - the same curve for all of them', () => {
  assert.equal(classLevelCap('drifter'), 10);
  assert.equal(classLevelCap('vanguard'), 50);
  assert.equal(classLevelCap('some_future_class_1'), 50);
  assert.deepEqual({ ...CLASS_LEVEL_CAPS }, { drifter: 10, vanguard: 50 });
  assert.equal(ADVANCED_CLASS_LEVEL_CAP, 50);
  assert.ok(STATUS_RULES.maxLevel >= 50);
});

test('level-ups on the new line: exact thresholds, carry-over, several at once, no overflow past the cap', () => {
  assert.deepEqual(addExp(10, 0, 1977, 50), { level: 10, exp: 1977, levelsGained: 0 });
  assert.deepEqual(addExp(10, 1977, 1, 50), { level: 11, exp: 0, levelsGained: 1 });
  assert.deepEqual(addExp(10, 0, 1978 + 2612 + 5, 50), { level: 12, exp: 5, levelsGained: 2 });
  assert.deepEqual(addExp(10, 0, 48310, 50), { level: 20, exp: 0, levelsGained: 10 });
  // to the cap and beyond it: Lv.50 with 0 EXP, the rest thrown away
  assert.deepEqual(addExp(10, 0, 573640, 50), { level: 50, exp: 0, levelsGained: 40 });
  assert.deepEqual(addExp(10, 0, 9_999_999, 50), { level: 50, exp: 0, levelsGained: 40 });
  const award = awardExp(49, 26700, 1000, 50);
  assert.deepEqual([award.level, award.exp, award.reachedCap], [50, 0, true]);
  assert.deepEqual(awardExp(50, 0, 1000, 50), { level: 50, exp: 0, levelsGained: 0, gained: 0, reachedCap: false }, 'nothing at the cap');
  // the Drifter is stopped at Lv.10 by its own cap
  assert.deepEqual([awardExp(9, 0, 10_000, 10).level, awardExp(9, 0, 10_000, 10).exp], [10, 0]);
  // the EXP bar: progress over this level's requirement
  assert.equal(levelProgress(10, 989, 50), 989 / 1978);
  assert.equal(levelProgress(49, 13352, 50), 0.5);
  assert.equal(levelProgress(50, 0, 50), 1);
});

test('characters: a Vanguard levels on the new line; level, EXP, stats and passive points survive a save; Drifter unchanged', () => {
  withoutStorage(() => {
    const c = newCharacter('Climber');
    CharacterStatusService.setLevel(c, 10);
    c.classId = 'vanguard';
    assert.equal(CharacterStatusService.levelCap(c), 50);
    assert.equal(CharacterStatusService.gainExp(c, 1978 + 2612), 2, 'Lv.10 -> 12');
    assert.deepEqual([c.status.level, c.status.exp], [12, 0]);
    CharacterStatusService.gainExp(c, 100);
    const points = c.status.statPoints;
    const loaded = saveAndLoad(c);
    assert.deepEqual([loaded.status.level, loaded.status.exp, loaded.status.statPoints], [12, 100, points]);
    assert.equal(levelRewardPoints(PASSIVE_TREES.vanguard, loaded.status.level), levelRewardPoints(PASSIVE_TREES.vanguard, 12));
    // a save from the old curve: its progress is below every new requirement (they only grew), so it loads as it was
    const old = newCharacter('OldSave');
    CharacterStatusService.setLevel(old, 30);
    old.classId = 'vanguard';
    old.status.exp = 4107; // just under the old Lv.30 requirement (4,108)
    const back = saveAndLoad(old);
    assert.deepEqual([back.status.level, back.status.exp], [30, 4107]);
    // the cap: everything past Lv.50 is thrown away
    CharacterStatusService.gainExp(back, 10_000_000);
    assert.deepEqual([back.status.level, back.status.exp], [50, 0]);
    // a Drifter: 3,800 EXP to its Lv.10 cap, nothing more
    const d = newCharacter('Drifter');
    CharacterStatusService.gainExp(d, 3800 + 500);
    assert.deepEqual([d.status.level, d.status.exp], [10, 0]);
  });
});

test('monster EXP and Gold rewards: the nine of the 2026-11-30 rebalance', () => {
  assert.deepEqual({ ...MONSTER_EXP_REWARDS }, { voidmite: 20, mutant_wolf: 30, dark_avian: 50, mutant_boar: 70, mutant_deer: 85, mutant_crocodile: 100, undead_farmer: 115, mutated_soldier: 130, giant_land_jellyfish: 250 });
  assert.deepEqual({ ...MONSTER_GOLD_REWARDS }, { voidmite: 1, mutant_wolf: 1, dark_avian: 2, mutant_boar: 2, mutant_deer: 3, mutant_crocodile: 3, undead_farmer: 4, mutated_soldier: 4, giant_land_jellyfish: 10 });
});
