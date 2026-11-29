import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { isApprovedCharacterSprite } from '../src/assets/CharacterSpriteManifest';
import { getCharacterSpriteId } from '../src/characters/CharacterAssetIds';
import { canChangeClass, changeClass, checkClassChange, CLASS_CHANGES, classChangeRule } from '../src/classes/ClassChange';
import { classDefinition } from '../src/classes/ClassDefinitions';
import { HAIR_COLORS, HAIRSTYLES } from '../src/data/AppearanceCatalog';
import { createCharacterData } from '../src/data/CharacterData';
import { CLASS_CHANGE_TALKS, classChangeTalkOf, offeredAnswers } from '../src/dialogue/ClassChangeTalks';
import { DIALOGUES } from '../src/dialogue/Dialogues';
import { gateTalkOf } from '../src/dialogue/GateTalks';
import { initLanguage, setLanguage, translate } from '../src/i18n';
import { IdleCycle } from '../src/npcs/IdleCycle';
import { NPC_DEFINITIONS, npcsOnMap } from '../src/npcs/NpcDefinition';
import { availablePoints, rankOf, spentPoints } from '../src/passives/PassiveProgress';
import { CLASS_CHANGE_PASSIVE_POINTS } from '../src/passives/PassiveTree';
import { CharacterStatusService } from '../src/status/CharacterStatusService';
import { MapLayout } from '../src/world/MapLayout';
import { DAWNKEEP } from '../src/world/maps/Dawnkeep';
import { withSavedObjects } from '../src/world/maps/SavedMapObjects';
import { readPng } from './helpers/png';
import { newCharacter, saveAndLoad, withoutStorage } from './helpers/session';

const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const npc = NPC_DEFINITIONS.vanguard_instructor;

function drifterAt(level: number) {
  const c = newCharacter('Ash');
  if (level > 1) CharacterStatusService.setLevel(c, level);
  return c;
}

test('class change rule: only a Drifter at Level 10 may become a Vanguard', () => {
  assert.deepEqual(CLASS_CHANGES, [{ from: 'drifter', to: 'vanguard', requiredLevel: 10, rewards: ['vanguard_wood_sword_shield', 'vanguard_iron_greatsword', 'vanguard_armor'] }]);
  assert.deepEqual(classChangeRule('vanguard'), CLASS_CHANGES[0]);
  assert.equal(classChangeRule('drifter'), null, 'nothing changes to Drifter');
  for (let level = 1; level <= 9; level++) assert.equal(checkClassChange(drifterAt(level), 'vanguard'), 'level', `Lv.${level}`);
  const ready = drifterAt(10);
  assert.equal(checkClassChange(ready, 'vanguard'), 'ok');
  assert.ok(canChangeClass(ready, 'vanguard'));
  assert.equal(checkClassChange(ready, 'drifter'), 'class');
  // a look the Vanguard has no art for is refused instead of breaking the character
  const odd = drifterAt(10);
  odd.appearance = { ...odd.appearance, hairstyleId: 'no_such_hair' };
  assert.equal(checkClassChange(odd, 'vanguard'), 'look');
  assert.equal(changeClass(odd, 'vanguard'), false);
  assert.equal(odd.classId, 'drifter');
});

test('class change: every look a player can create has its Vanguard art', () => {
  for (const gender of ['male', 'female'] as const) {
    for (const hair of HAIRSTYLES[gender]) {
      for (const colour of HAIR_COLORS) {
        const c = createCharacterData('Look', { gender, hairstyleId: hair.id, hairColorId: colour.id });
        CharacterStatusService.startNew(c);
        CharacterStatusService.setLevel(c, 10);
        assert.equal(checkClassChange(c, 'vanguard'), 'ok', `${gender} ${hair.id} ${colour.id}`);
        assert.ok(changeClass(c, 'vanguard'));
        assert.ok(isApprovedCharacterSprite(getCharacterSpriteId(c.appearance)));
      }
    }
  }
});

test('class change: Drifter Lv.10 -> Vanguard keeps the character and switches class, outfit, base status, cap and tree', () => {
  withoutStorage(() => {
    const c = drifterAt(10);
    const before = { level: c.status.level, exp: c.status.exp, status: JSON.stringify(c.status), equipment: JSON.stringify(c.inventory!.equipment), bag: c.inventory!.bag.filter(Boolean).length, skills: JSON.stringify(c.skills), quests: JSON.stringify(c.quests), gold: c.gold, hair: [c.appearance.gender, c.appearance.hairstyleId, c.appearance.hairColorId], drifterSpent: spentPoints(c.passives!, 'drifter'), drifterCentre: rankOf(c.passives!, 'drifters_resolve', 'drifter') };
    assert.equal(CharacterStatusService.levelCap(c), 10);
    let notified = 0;
    const off = CharacterStatusService.onChange(() => notified++);
    assert.equal(changeClass(c, 'vanguard'), true);
    off();
    assert.ok(notified > 0, 'the HUD and windows hear about it');
    assert.equal(c.classId, 'vanguard');
    assert.equal(c.appearance.outfitId, classDefinition('vanguard').outfitId);
    assert.deepEqual([c.appearance.gender, c.appearance.hairstyleId, c.appearance.hairColorId], before.hair, 'the same person');
    // kept as it was
    assert.deepEqual([c.status.level, c.status.exp, JSON.stringify(c.status), JSON.stringify(c.inventory!.equipment), JSON.stringify(c.skills), JSON.stringify(c.quests), c.gold], [before.level, before.exp, before.status, before.equipment, before.skills, before.quests, before.gold]);
    // (the bag only gained the starter equipment - tests/vanguardStarterItems.test.ts)
    assert.equal(c.inventory!.bag.filter(Boolean).length, before.bag + 3);
    // the class decides these
    assert.equal(CharacterStatusService.levelCap(c), 50);
    assert.equal(CharacterStatusService.isAtLevelCap(c), false, 'Lv.10 of 50: EXP counts again');
    assert.equal(c.passives!.activeTree, 'vanguard');
    assert.equal(availablePoints(c.passives!), CLASS_CHANGE_PASSIVE_POINTS, '10 Vanguard points at Lv.10');
    assert.equal(c.passives!.tutorial, 'done', 'no first-point tutorial on the class tree');
    assert.deepEqual([spentPoints(c.passives!, 'drifter'), rankOf(c.passives!, 'drifters_resolve', 'drifter')], [before.drifterSpent, before.drifterCentre], 'the Drifter tree stays saved');
    // once: a Vanguard is not a Drifter any more
    assert.equal(checkClassChange(c, 'vanguard'), 'class');
    assert.equal(changeClass(c, 'vanguard'), false);
    assert.equal(availablePoints(c.passives!), CLASS_CHANGE_PASSIVE_POINTS, 'never granted twice');
    // levels go on, a point each
    CharacterStatusService.awardExp(c, 10_000_000);
    assert.ok(c.status.level > 10);
    assert.equal(availablePoints(c.passives!), CLASS_CHANGE_PASSIVE_POINTS + (c.status.level - 10));
    // and it survives Save / Load
    const loaded = saveAndLoad(c);
    assert.deepEqual([loaded.classId, loaded.appearance.outfitId, loaded.passives!.activeTree, loaded.status.level], ['vanguard', 'vanguard', 'vanguard', c.status.level]);
  });
});

test('class change: nothing changes below Level 10', () => {
  const c = drifterAt(9);
  const snapshot = JSON.stringify([c.classId, c.appearance, c.passives, c.status, c.inventory]);
  assert.equal(changeClass(c, 'vanguard'), false);
  assert.equal(JSON.stringify([c.classId, c.appearance, c.passives, c.status, c.inventory]), snapshot, 'no class, no items');
});

test('Vanguard Instructor: stands in Dawnkeep by the fountain on open ground, one picture used as supplied', () => {
  assert.deepEqual([npc.id, npc.mapId, npc.tile, npc.facing], ['vanguard_instructor', 'dawnkeep', { col: 47, row: 51 }, 'SE']);
  assert.deepEqual(npcsOnMap('dawnkeep').map((n) => n.id), ['vanguard_instructor', 'vanguard_master', 'potion_merchant']);
  // beside the fountain (3 x 3 from (46, 47)): in its middle column, two tiles in front of its near-left side
  const played = withSavedObjects(DAWNKEEP);
  const fountain = played.objects.find((o) => o.type === 'dk2_fountain')!;
  assert.deepEqual([fountain.col, fountain.row], [46, 47]);
  assert.deepEqual([npc.tile.col - (fountain.col + 1), npc.tile.row - (fountain.row + 2)], [0, 2]);
  for (const def of [DAWNKEEP, played]) {
    const map = new MapLayout(def);
    for (const r of [0.22, 0.45]) {
      const c = { x: npc.tile.col + 0.5, y: npc.tile.row + 0.5 };
      assert.ok(map.isAreaFree({ minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r }), 'open ground, room to stand next to');
    }
    assert.equal(map.structureAt(npc.tile.col, npc.tile.row), -1);
    assert.ok(!def.objects.some((o) => o.col === npc.tile.col && o.row === npc.tile.row), 'no object on its tile');
  }
  // the art: the supplied 64 x 64 picture, byte for byte, anchored on its feet
  const meta = npc.art.meta;
  const shipped = path.join(process.cwd(), 'public', npc.art.url);
  assert.ok(fs.readFileSync(shipped).equals(fs.readFileSync(path.join(process.cwd(), 'art-source/npcs/vanguard_instructor/VanguardInstructor.png'))));
  const img = readPng(shipped);
  assert.deepEqual([img.width, img.height, meta.frameWidth, meta.frameHeight, meta.columns, meta.standFrame, meta.playFrames], [64, 64, 64, 64, 1, 0, []]);
  let top = 64;
  let bottom = -1;
  let left = 64;
  let right = -1;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const a = img.data[(y * 64 + x) * 4 + 3]!;
      assert.ok(a === 0 || a === 255, 'alpha as supplied: hard edges');
      if (a === 0) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  assert.deepEqual([top, bottom + 1], [meta.anchor.top, meta.anchor.y], 'head row and feet row');
  assert.ok(meta.anchor.x > left && meta.anchor.x < right);
  assert.equal(npc.head.top, top);
  // a single picture: it stands, whatever the clock says
  const cycle = new IdleCycle(npc.idle.stillMs, npc.idle.frameMs, meta.standFrame, meta.playFrames);
  for (const ms of [1, 14999, 1, 150, 40000, 16]) assert.equal(cycle.update(ms), 0);
});

test('Vanguard Instructor talk: the greeting, two answers, one reply each - the Vanguard answer only for a Lv.10 Drifter', () => {
  const talk = classChangeTalkOf('vanguard_instructor')!;
  assert.equal(CLASS_CHANGE_TALKS.length, 1);
  assert.equal(classChangeTalkOf('roland_01'), null);
  assert.equal(gateTalkOf('vanguard_instructor'), null);
  assert.deepEqual([DIALOGUES[talk.greeting].length, talk.questionStep], [1, 0], 'the question is the greeting itself');
  assert.deepEqual(talk.answers.map((a) => [a.label, a.reply, a.changesTo ?? null]), [
    ['dialogueChoices.becomeVanguard', 'vanguard_instructor_accept', 'vanguard'],
    ['dialogueChoices.niceSky', 'vanguard_instructor_sky', null],
  ]);
  for (const a of talk.answers) assert.equal(DIALOGUES[a.reply].length, 1, 'one reply, then the talk ends');
  const offered = (level: number, vanguard = false): string[] => {
    const c = drifterAt(level);
    if (vanguard) changeClass(c, 'vanguard');
    return offeredAnswers(talk, (id) => canChangeClass(c, id)).map((a) => a.label);
  };
  assert.deepEqual(offered(10), ['dialogueChoices.becomeVanguard', 'dialogueChoices.niceSky']);
  assert.deepEqual(offered(9), ['dialogueChoices.niceSky'], 'not Level 10 yet');
  assert.deepEqual(offered(10, true), ['dialogueChoices.niceSky'], 'already a Vanguard');
  // the texts, Thai exactly as written
  withoutStorage(() => {
    initLanguage();
    setLanguage('th');
    assert.deepEqual([translate(DIALOGUES[talk.greeting][0]!), ...talk.answers.flatMap((a) => [translate(a.label), translate(DIALOGUES[a.reply][0]!)])], [
      'สวัสดี มีอะไรให้ข้าช่วย',
      'ข้าอยากเป็น Vanguard',
      'ได้สิ เจ้าได้เป็น Vanguard แล้ว',
      'วันนี้ท้องฟ้าสวยดี',
      'ข้าไม่เห็นว่ามันจะสวยตรงไหน',
    ]);
    setLanguage('en');
    for (const key of [DIALOGUES[talk.greeting][0]!, ...talk.answers.flatMap((a) => [a.label, DIALOGUES[a.reply][0]!])]) assert.notEqual(translate(key), key, `${key} has an English text`);
  });
});

test('class change wiring: the NPC is talkable, its reply changes the class, the map is entered again on the same spot', () => {
  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /return npc === this\.questNpc\(\) \|\| gateTalkOf\(id\) !== null \|\| classChangeTalkOf\(id\) !== null \|\| shopOfNpc\(id\) !== null;/);
  assert.match(scene, /const classChange = classChangeTalkOf\(npc\.definition\.id\);\s*if \(classChange\) \{\s*this\.classChangeTalk\(ui, name, classChange\);/);
  const talk = scene.slice(scene.indexOf('private classChangeTalk('), scene.indexOf('private enterPortal('));
  assert.match(talk, /const mayChange = \(classId: ClassId\): boolean => \['ok', 'bagFull'\]\.includes\(checkClassChange\(this\.character, classId\)\);\s*const answers = offeredAnswers\(talk, mayChange\);/);
  assert.match(talk, /if \(answer\.changesTo && checkClassChange\(this\.character, answer\.changesTo\) === 'bagFull'\) \{\s*ui\.notifications\?\.showText\(t\('notifications\.bagFull'\)\);\s*return end\(\);/, 'a full bag: said before the NPC agrees, nothing changes');
  assert.match(talk, /this\.beginConversation\(ui\);/);
  assert.match(talk, /options: answers\.map\(\(a\) => a\.label\)/);
  assert.match(talk, /dialogue\.open\(name, DIALOGUES\[answer\.reply\], \(\) => \{\s*end\(\);\s*if \(answer\.changesTo && changeClass\(this\.character, answer\.changesTo\)\) this\.reenterMap\(\);/, 'the class changes when the reply ends');
  assert.match(talk, /this\.scene\.restart\(\{ mapId: this\.mapId, arrival: this\.player\.getTilePosition\(\) \} satisfies GameSceneData\);/);
  // the rules stay out of the scene and out of Phaser
  for (const file of ['src/classes/ClassChange.ts', 'src/dialogue/ClassChangeTalks.ts']) assert.doesNotMatch(read(file), /from 'phaser'/);
  assert.doesNotMatch(read('src/classes/ClassChange.ts'), /dev\/VanguardFixture/);
});
