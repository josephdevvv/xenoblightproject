import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createVanguardTestCharacter, holdTestWeapon, installVanguardFixtures } from '../src/dev/VanguardFixture';
import { findMissingTranslations, initLanguage, setLanguage, translate } from '../src/i18n';
import { KillRewardLedger } from '../src/progression/LevelProgression';
import { totalExpBetween } from '../src/progression/ExpCurve';
import { monsterExpReward, MONSTER_EXP_REWARDS } from '../src/progression/MonsterExpRewards';
import { CharacterStatusService } from '../src/status/CharacterStatusService';
import { createSkills, learnSkill, sanitizeSkills, type SkillsState } from '../src/skills/LearnedSkills';
import { DRIFTER_SKILLS, SKILL_DEFINITIONS, type SkillId } from '../src/skills/SkillDefinitions';
import { SKILL_EXP_TABLES, skillExpTable, skillExpToNext, skillMaxLevel, totalSkillExp } from '../src/skills/SkillExpTables';
import { buffEffectPercent, skillCooldownMs, weaponSkillDamagePercent } from '../src/skills/SkillMath';
import { addSkillExp, skillProgress, trainingSkill, withTraining } from '../src/skills/SkillProgression';
import { SkillService } from '../src/skills/SkillService';
import { SkillParticipation, skillExpFor, trainingEarns } from '../src/skills/SkillTraining';
import { VANGUARD_SKILLS } from '../src/skills/VanguardSkillData';
import { skillWindowLayout } from '../src/ui/skills/SkillWindowLayout';
import { saveAndLoad, withoutStorage } from './helpers/session';

const read = (p: string): string => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const MITE = monsterExpReward('voidmite');
const BOAR = monsterExpReward('mutant_boar');
const noBuff = (): boolean => false;

/** A Vanguard who knows all 8 skills at Lv.1 with no Skill EXP. */
function freshVanguard(level = 10): ReturnType<typeof createVanguardTestCharacter> {
  const c = createVanguardTestCharacter({ level });
  c.skills = { learned: [...VANGUARD_SKILLS] };
  return c;
}

/**
 * One monster's death as CombatSystem.onKill pays it: the kill credit once per life (KillRewardLedger), then the
 * training skill's Skill EXP from the encounter's record (SkillParticipation.take) - 100 % of the monster's EXP.
 */
function kill(c: ReturnType<typeof createVanguardTestCharacter>, ledger: KillRewardLedger, record: SkillParticipation, monster: { id: string; life: number; exp: number }, buffActive: (id: string) => boolean = noBuff): boolean {
  if (!ledger.claim(monster.id, monster.life)) return false;
  const damagedBy = record.take(monster.id, monster.life);
  const training = SkillService.training(c);
  if (training && trainingEarns(training, damagedBy, buffActive as never)) SkillService.gainSkillExp(c, training, skillExpFor(monster.exp));
  return true;
}

test('Skill EXP table: 16,000 / 49,000 / 95,000 / 175,000 (335,000) for the Vanguard; none for the Drifter', () => {
  assert.deepEqual(SKILL_EXP_TABLES.vanguard!.toNext, [16_000, 49_000, 95_000, 175_000]);
  assert.equal(totalSkillExp(SKILL_EXP_TABLES.vanguard!), 335_000);
  for (const id of VANGUARD_SKILLS) {
    assert.equal(skillMaxLevel(id), 5, id);
    assert.deepEqual([1, 2, 3, 4, 5].map((l) => skillExpToNext(id, l)), [16_000, 49_000, 95_000, 175_000, null], id);
  }
  // the Drifter's skills have no Skill EXP (their progression is unchanged)
  assert.equal(SKILL_EXP_TABLES.drifter, undefined);
  for (const id of DRIFTER_SKILLS) assert.deepEqual([skillExpTable(id), skillMaxLevel(id), skillExpToNext(id, 1)], [null, 1, null], id);
  // pace: Skill EXP is 100 % of monster EXP, so one skill trained from Lv.10 reaches Lv.5 at about character Lv.40
  assert.ok(totalExpBetween(10, 39) < 335_000 && totalExpBetween(10, 41) > 335_000, 'Skill Lv.5 between character Lv.39 and Lv.41');
  assert.ok(Math.abs(totalExpBetween(10, 40) - 335_000) / 335_000 < 0.01, 'within 1 % of Lv.10 -> Lv.40');
});

test('levels: Lv.1 at learning, up by itself when the EXP is reached, the rest carried over, nothing past Lv.5', () => {
  let s: SkillsState = learnSkill(createSkills(), 'cleaving_strike')!;
  assert.deepEqual(skillProgress(s, 'cleaving_strike'), { level: 1, maxLevel: 5, exp: 0, toNext: 16_000, maxed: false });
  let r = addSkillExp(s, 'cleaving_strike', 15_999)!;
  assert.deepEqual([r.level, r.levelsGained, r.gained, skillProgress(r.state, 'cleaving_strike').exp], [1, 0, 15_999, 15_999]);
  r = addSkillExp(r.state, 'cleaving_strike', 1)!;
  assert.deepEqual([r.level, r.levelsGained, skillProgress(r.state, 'cleaving_strike').exp], [2, 1, 0], 'exactly 16,000: Lv.2');
  r = addSkillExp(r.state, 'cleaving_strike', 49_000 + 95_000 + 10)!;
  assert.deepEqual([r.level, r.levelsGained, skillProgress(r.state, 'cleaving_strike').exp], [4, 2, 10], 'two levels at once, 10 carried');
  r = addSkillExp(r.state, 'cleaving_strike', 1_000_000)!;
  assert.deepEqual([r.level, r.gained, skillProgress(r.state, 'cleaving_strike')], [5, 175_000 - 10, { level: 5, maxLevel: 5, exp: 0, toNext: null, maxed: true }], 'stops at Lv.5');
  s = r.state;
  r = addSkillExp(s, 'cleaving_strike', 500)!;
  assert.deepEqual([r.gained, r.levelsGained, r.state], [0, 0, s], 'MAX LEVEL: no more EXP');
  assert.equal(s.exp, undefined, 'nothing stored at the max level');
  // only a learned skill with an EXP table takes EXP
  assert.equal(addSkillExp(s, 'crescent_slash', 100), null, 'not learned');
  assert.equal(addSkillExp(learnSkill(createSkills(), 'drifter_lv1')!, 'drifter_lv1', 100), null, 'Drifter: no Skill EXP');
  assert.equal(addSkillExp(s, 'cleaving_strike', 0)?.gained ?? 0, 0);
  assert.equal(addSkillExp(learnSkill(createSkills(), 'war_cry')!, 'war_cry', -5), null);
});

test('the scaling tables are unchanged: a new level applies its own row at once (damage, cooldown, buff value)', () => {
  withoutStorage(() => {
    const c = freshVanguard();
    assert.ok(SkillService.setTraining(c, 'crescent_slash'));
    const def = SKILL_DEFINITIONS.crescent_slash;
    assert.ok(def.kind === 'weapon');
    if (def.kind !== 'weapon') return;
    assert.equal(weaponSkillDamagePercent(def, SkillService.level(c, 'crescent_slash')), 150);
    const ups: [SkillId, number][] = [];
    const off = SkillService.onLevelUp((x, id, level) => x === c && ups.push([id, level]));
    SkillService.gainSkillExp(c, 'crescent_slash', 16_000);
    off();
    assert.deepEqual(ups, [['crescent_slash', 2]], 'one level-up notice');
    assert.equal(weaponSkillDamagePercent(def, SkillService.level(c, 'crescent_slash')), 200, 'Lv.2 row: 200 %');
    assert.equal(skillCooldownMs(def, SkillService.level(c, 'crescent_slash')), 3250);
    const war = SKILL_DEFINITIONS.war_cry;
    assert.ok(war.kind === 'buff');
    if (war.kind === 'buff') assert.deepEqual([1, 5].map((l) => buffEffectPercent(war, l)), [5, 25]);
  });
});

test('training: one learned skill at a time; changing it keeps every skill\'s level and EXP', () => {
  withoutStorage(() => {
    const c = freshVanguard();
    assert.equal(SkillService.training(c), null, 'none until chosen');
    assert.equal(SkillService.setTraining(c, 'drifter_lv1'), false, 'not a Vanguard skill / not learned');
    c.skills = { learned: ['cleaving_strike'] };
    assert.equal(SkillService.setTraining(c, 'earthshatter'), false, 'not learned');
    c.skills = { learned: [...VANGUARD_SKILLS] };
    assert.ok(SkillService.setTraining(c, 'shield_bash'));
    SkillService.gainSkillExp(c, 'shield_bash', 20_000);
    assert.ok(SkillService.setTraining(c, 'iron_will'));
    SkillService.gainSkillExp(c, 'iron_will', 300);
    assert.deepEqual(SkillService.progress(c, 'shield_bash'), { level: 2, maxLevel: 5, exp: 4_000, toNext: 49_000, maxed: false }, 'kept');
    assert.deepEqual([SkillService.training(c), SkillService.progress(c, 'iron_will').exp], ['iron_will', 300]);
    assert.ok(SkillService.setTraining(c, 'shield_bash'));
    assert.equal(SkillService.progress(c, 'iron_will').exp, 300, 'kept too');
    assert.ok(SkillService.setTraining(c, null));
    assert.equal(trainingSkill(c.skills), null);
    assert.equal(withTraining({ learned: [] }, 'war_cry'), null);
  });
});

test('eligibility: an attack skill must have damaged the monster; a buff must be running; only the training skill', () => {
  const none = new Set<SkillId>();
  assert.equal(trainingEarns('cleaving_strike', new Set<SkillId>(['cleaving_strike']), noBuff), true);
  assert.equal(trainingEarns('cleaving_strike', none, noBuff), false, 'a kill without the skill - e.g. basic attacks only');
  assert.equal(trainingEarns('cleaving_strike', new Set<SkillId>(['crescent_slash']), noBuff), false, 'another skill did the damage');
  assert.equal(trainingEarns('war_cry', none, (b) => b === 'war_cry'), true, 'War Cry running');
  assert.equal(trainingEarns('war_cry', new Set<SkillId>(['war_cry']), (b) => b === 'iron_will'), false, 'only its own buff counts');
  assert.equal(trainingEarns('iron_will', none, (b) => b === 'iron_will'), true);
  assert.equal(trainingEarns(null, new Set<SkillId>(['cleaving_strike']), () => true), false, 'nothing trained');
  assert.equal(trainingEarns('drifter_lv1', new Set<SkillId>(['drifter_lv1']), noBuff), false, 'the Drifter has no Skill EXP');
  // 100 % of the monster's EXP, every monster by its own value
  for (const [id, exp] of Object.entries(MONSTER_EXP_REWARDS)) assert.equal(skillExpFor(monsterExpReward(id as never)), exp, id);
});

test('participation: once per death; another life, a healed monster or a defeat leaves nothing stale', () => {
  const r = new SkillParticipation();
  r.record('m1', 1, 'crescent_slash');
  r.record('m1', 1, 'cleaving_strike');
  r.record('m1', 1, 'crescent_slash');
  assert.deepEqual([...r.take('m1', 1)].sort(), ['cleaving_strike', 'crescent_slash']);
  assert.equal(r.take('m1', 1).size, 0, 'a second claim of the same death gets nothing');
  r.record('m2', 1, 'shield_bash');
  assert.equal(r.take('m2', 2).size, 0, 'another life of the monster: the old encounter does not count');
  r.record('m3', 4, 'shield_bash');
  r.record('m3', 5, 'sword_tempest');
  assert.deepEqual([...r.take('m3', 5)], ['sword_tempest'], 'a new life starts a new record');
  r.record('a', 1, 'shield_bash');
  r.record('b', 1, 'shield_bash');
  r.record('c', 1, 'shield_bash');
  r.prune((id) => id === 'b'); // 'a' went home healed, 'c' is gone
  assert.equal(r.size, 1);
  r.clear(); // the player was defeated
  assert.equal(r.size, 0);
});

test('kills: an area skill earns once per monster it damaged; a finishing basic attack is fine; never twice for a death', () => {
  withoutStorage(() => {
    const c = freshVanguard();
    SkillService.setTraining(c, 'crescent_slash');
    const ledger = new KillRewardLedger();
    const record = new SkillParticipation();
    // one Crescent Slash damages three mites; a basic attack finishes the third later
    for (const id of ['a', 'b', 'c']) record.record(id, 1, 'crescent_slash');
    for (const id of ['a', 'b', 'c']) assert.ok(kill(c, ledger, record, { id, life: 1, exp: MITE }));
    assert.equal(SkillService.progress(c, 'crescent_slash').exp, 3 * MITE, 'each qualifying death separately');
    // the same deaths claimed again (a late hit, a duplicate event): nothing more
    for (const id of ['a', 'b', 'c']) assert.equal(kill(c, ledger, record, { id, life: 1, exp: MITE }), false);
    assert.equal(SkillService.progress(c, 'crescent_slash').exp, 3 * MITE);
    // a monster killed with basic attacks only: no Skill EXP (and casting alone gives none - only deaths pay)
    assert.ok(kill(c, ledger, record, { id: 'd', life: 1, exp: BOAR }));
    assert.equal(SkillService.progress(c, 'crescent_slash').exp, 3 * MITE);
    // a respawned monster damaged again: its new death pays again
    record.record('a', 2, 'crescent_slash');
    assert.ok(kill(c, ledger, record, { id: 'a', life: 2, exp: MITE }));
    assert.equal(SkillService.progress(c, 'crescent_slash').exp, 4 * MITE);
    // other skills' levels are untouched
    for (const id of VANGUARD_SKILLS.filter((s) => s !== 'crescent_slash')) assert.equal(SkillService.progress(c, id).exp, 0, id);
  });
});

test('every one of the 8 Vanguard skills trains from Lv.1 to Lv.5 on kills alone (335,000 Skill EXP)', () => {
  withoutStorage(() => {
    for (const skill of VANGUARD_SKILLS) {
      const c = freshVanguard();
      SkillService.setTraining(c, skill);
      const ledger = new KillRewardLedger();
      const record = new SkillParticipation();
      const buff = SKILL_DEFINITIONS[skill].kind === 'buff' ? SKILL_DEFINITIONS[skill] : null;
      const levels: number[] = [];
      const off = SkillService.onLevelUp((x, id, level) => x === c && id === skill && levels.push(level));
      let kills = 0;
      while (!SkillService.progress(c, skill).maxed && kills < 10_000) {
        kills++;
        if (!buff) record.record(`boar${kills}`, 1, skill);
        kill(c, ledger, record, { id: `boar${kills}`, life: 1, exp: BOAR }, (b) => !!buff && buff.kind === 'buff' && b === buff.buffId);
      }
      off();
      assert.deepEqual(levels, [2, 3, 4, 5], `${skill}: each level announced once`);
      assert.equal(kills, Math.ceil(335_000 / BOAR), `${skill}: 335,000 Skill EXP`);
      // at Lv.5 more kills give nothing
      record.record('extra', 1, skill);
      kill(c, ledger, record, { id: 'extra', life: 1, exp: BOAR }, () => true);
      assert.deepEqual(SkillService.progress(c, skill), { level: 5, maxLevel: 5, exp: 0, toNext: null, maxed: true });
    }
  });
});

test('Character Lv.50: no Character EXP any more, Skill EXP still paid', () => {
  withoutStorage(() => {
    const c = freshVanguard(50);
    SkillService.setTraining(c, 'earthshatter');
    const record = new SkillParticipation();
    record.record('m', 1, 'earthshatter');
    const award = CharacterStatusService.awardExp(c, BOAR);
    assert.equal(award.gained, 0, 'at the class level cap');
    assert.ok(kill(c, new KillRewardLedger(), record, { id: 'm', life: 1, exp: BOAR }));
    assert.equal(SkillService.progress(c, 'earthshatter').exp, BOAR);
  });
});

test('Save / Load, weapon switches: levels, EXP and the training skill are kept; bad data is dropped', () => {
  withoutStorage(() => {
    const undo = installVanguardFixtures();
    try {
      const c = createVanguardTestCharacter({ level: 30, weapon: 'greatsword' });
      SkillService.setTraining(c, 'sword_tempest');
      SkillService.gainSkillExp(c, 'sword_tempest', 16_000 + 49_000 + 123);
      SkillService.gainSkillExp(c, 'war_cry', 7);
      holdTestWeapon(c, 'sword_shield');
      holdTestWeapon(c, null);
      const loaded = saveAndLoad(c);
      assert.deepEqual(loaded.skills, c.skills);
      assert.deepEqual(SkillService.progress(loaded, 'sword_tempest'), { level: 3, maxLevel: 5, exp: 123, toNext: 95_000, maxed: false });
      assert.equal(SkillService.training(loaded), 'sword_tempest');
    } finally {
      undo();
    }
  });
  // stored data is checked field by field
  const raw = {
    learned: ['cleaving_strike', 'war_cry', 'drifter_lv1'],
    levels: { cleaving_strike: 2 },
    exp: { cleaving_strike: 49_000, war_cry: 15_999, drifter_lv1: 50, iron_will: 10, crescent_slash: -1 },
    training: 'drifter_lv1',
  };
  const { state, dropped } = sanitizeSkills(raw);
  assert.deepEqual(state, { learned: ['cleaving_strike', 'war_cry', 'drifter_lv1'], levels: { cleaving_strike: 2 }, exp: { war_cry: 15_999 } });
  for (const d of ['skills.exp: cleaving_strike', 'skills.exp: drifter_lv1', 'skills.exp: iron_will', 'skills.exp: crescent_slash', 'skills.training']) assert.ok(dropped.includes(d), d);
  assert.deepEqual(sanitizeSkills({ learned: ['war_cry'], training: 'war_cry' }).state, { learned: ['war_cry'], training: 'war_cry' });
  assert.deepEqual(sanitizeSkills({ learned: ['drifter_lv1'] }).state, { learned: ['drifter_lv1'] }, 'older files load as they were');
});

test('Skill window: the Vanguard gets an EXP line, bar and TRAIN THIS SKILL inside its detail panel; the Drifter\'s is unchanged', () => {
  const drifter = skillWindowLayout(960, 540, 2);
  assert.equal(drifter.detail.training, null);
  assert.deepEqual(drifter, skillWindowLayout(960, 540, 2, false));
  const v = skillWindowLayout(960, 540, 8, true);
  const t = v.detail.training!;
  const [, dy, , dh] = v.panels.detail;
  const inside = ([x, y, w, h]: readonly number[]): boolean => x >= v.panels.detail[0] && x + w <= v.panels.detail[0] + v.panels.detail[2] && y >= dy && y + h <= dy + dh;
  for (const r of [t.bar, t.button, v.detail.button]) assert.ok(inside(r), JSON.stringify(r));
  assert.ok(t.expY > v.detail.cooldownY && t.bar[1] > t.expY && t.button[1] > t.bar[1]);
  assert.ok(t.button[0] + t.button[2] < v.detail.button[0], 'TRAIN left of ASSIGN, side by side');
  assert.equal(t.button[1], v.detail.button[1]);
  assert.ok(v.window[3] <= 540, 'fits a 540-px view');
});

test('texts in both languages: level-up notice, training, Skill EXP, MAX LEVEL', () => {
  withoutStorage(() => {
    initLanguage(null);
    setLanguage('en');
    assert.equal(translate('notifications.skillLevelUp', { skill: 'War Cry', level: 3 }), 'War Cry reached Skill Lv.3!');
    assert.equal(translate('skillWindow.skillExp', { exp: '1,200', need: '16,000', percent: 7 }), 'Skill EXP 1,200 / 16,000 (7%)');
    assert.equal(translate('skillWindow.maxLevel'), 'MAX LEVEL');
    setLanguage('th');
    assert.equal(translate('notifications.skillLevelUp', { skill: 'War Cry', level: 3 }), 'War Cry เลเวลสกิลเพิ่มเป็น Lv.3!');
    assert.equal(translate('skillWindow.setTraining'), 'ฝึกสกิลนี้');
    assert.deepEqual(findMissingTranslations(), { th: [], en: [] });
  });
});

test('wiring: skill damage is recorded before the kill credit; deaths pay once; defeats and old encounters are cleared', () => {
  const combat = read('src/combat/CombatSystem.ts');
  // the skill that struck is recorded only for a hit that took HP, before onKill can pay
  assert.match(combat, /if \(!target\.takeDamage\(result\.damage\)\) return 0;[^]*?\s*if \(skill && result\.damage > 0\) this\.skillParticipation\.record\(target\.id, target\.life, skill\);[^]*?if \(!target\.isAlive\(\)\) this\.onKill\(target\);/);
  assert.match(combat, /this\.strike\(target, \{ \.\.\.stats, atk: \(stats\.atk \* percent\) \/ 100 \}, ignoreDef, def\.id === 'crescent_slash' \? 'crescent' : 'skill', def\.id\)/, 'every target of a weapon skill, one by one');
  assert.match(combat, /'counter'\);/, 'a counter is no skill');
  // paid inside onKill after the once-per-life claim, from the monster's own EXP reward - Character EXP capped or not
  const kill = combat.slice(combat.indexOf('private onKill('), combat.indexOf('showGoldGain(gold: number)'));
  assert.match(kill, /if \(monster\.isAlive\(\) \|\| !this\.killRewards\.claim\(monster\.id, monster\.life\)\) return;\s*const exp = monsterExpReward\(monster\.definition\.id\);[^]*?this\.awardSkillExp\(monster, exp\);/);
  assert.match(kill, /const damagedBy = this\.skillParticipation\.take\(monster\.id, monster\.life\);\s*const training = SkillService\.training\(this\.character\);\s*if \(training && trainingEarns\(training, damagedBy, \(buff\) => BuffService\.has\(this\.character, buff\)\)\) SkillService\.gainSkillExp\(this\.character, training, skillExpFor\(monsterExp\)\);/);
  assert.match(combat, /for \(const m of this\.monsters\.getMonsters\(\)\) m\.disengage\(\);\s*this\.skillParticipation\.clear\(\);/, 'a defeat ends every encounter');
  assert.match(combat, /if \(this\.skillParticipation\.size\) this\.pruneParticipation\(\);/);
  assert.match(combat, /return !!m && m\.isAlive\(\) && m\.life === life && m\.getHp\(\) < m\.definition\.combat\.maxHp;/);
  // never from quests, never from casting
  assert.doesNotMatch(read('src/quests/QuestRewards.ts'), /gainSkillExp|SkillService/);
  assert.doesNotMatch(read('src/scenes/GameScene.ts'), /gainSkillExp/);
  const users = ['src/combat/CombatSystem.ts', 'src/scenes/GameScene.ts', 'src/scenes/GameUIScene.ts', 'src/autoplay/AutoPlayController.ts'].filter((f) => read(f).includes('gainSkillExp('));
  assert.deepEqual(users, ['src/combat/CombatSystem.ts'], 'the kill is the only source');
  // the window and the notices
  const ui = read('src/scenes/GameUIScene.ts');
  assert.match(ui, /SkillService\.onLevelUp\(\(c, skillId, level\) => \{\s*if \(c === character\) this\.itemNotifications\?\.showText\(t\('notifications\.skillLevelUp'/);
  assert.match(ui, /skills\.onTrainingSet = \(skillId\) => this\.itemNotifications\?\.showText\(t\('notifications\.trainingSet'/);
  assert.match(read('src/ui/skills/SkillWindow.ts'), /SkillService\.onProgress\(\(c\) => \{\s*if \(c === this\.character && this\.open\) this\.refresh\(\);/);
});
