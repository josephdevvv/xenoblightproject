import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { CHARACTER_SPRITE_MANIFEST, isApprovedCharacterSprite } from '../src/assets/CharacterSpriteManifest';
import { VANGUARD_VARIANTS } from '../src/assets/VanguardCharacters';
import { BASIC_ATTACK_SFX } from '../src/audio/SfxRules';
import { getCharacterSpriteId } from '../src/characters/CharacterAssetIds';
import { combatSetFor } from '../src/characters/combat/PlayerCombatArt';
import { VANGUARD_CLIP_IDS, VANGUARD_CLIPS, VANGUARD_WEAPON_CLIPS, vanguardClipMs, vanguardCombatSetFor, vanguardImpactMs } from '../src/characters/combat/VanguardCombatArt';
import { CLASS_DEFINITIONS, CLASS_IDS } from '../src/classes/ClassDefinitions';
import { PLAYER_ATTACKS, playerImpactDelayMs, playerSwingMs } from '../src/combat/PlayerAttacks';
import { attackClipFor, isAttackClip } from '../src/combat/WeaponAttackClip';
import type { Gender } from '../src/data/AppearanceCatalog';
import { allStarterAppearances, CLASS_OUTFIT_IDS, hairstyleForGender, STARTER_GENDERS, STARTER_HAIRSTYLE_IDS, TRIAL_OUTFIT_IDS, trialAppearance } from '../src/data/StarterCharacters';
import { readPng } from './helpers/png';

const PUBLIC = path.join(process.cwd(), 'public');
const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('gender switch: always a hairstyle the new gender offers - hair stays hair, male Bald becomes the first female hairstyle', () => {
  assert.ok(!STARTER_HAIRSTYLE_IDS.female.includes('bald') && STARTER_HAIRSTYLE_IDS.male.includes('bald'));
  for (const from of STARTER_GENDERS) {
    for (const to of STARTER_GENDERS) {
      for (const style of STARTER_HAIRSTYLE_IDS[from]) {
        const got = hairstyleForGender(style, from, to);
        assert.ok(STARTER_HAIRSTYLE_IDS[to].includes(got), `${from} ${style} -> ${to} ${got}`);
        if (from === to) assert.equal(got, style, 'the same gender keeps it');
        else if (style !== 'bald') assert.notEqual(got, 'bald', 'hair stays hair');
      }
    }
  }
  assert.equal(hairstyleForGender('bald', 'male', 'female'), 'straight_bangs');
  // the same place among the hairstyles with hair, both ways
  assert.equal(hairstyleForGender('mohawk', 'male', 'female'), 'straight_bangs');
  assert.equal(hairstyleForGender('long_middle_part', 'male', 'female'), 'fluffy_curls');
  assert.equal(hairstyleForGender('long_side_part', 'female', 'male'), 'long_middle_part', 'clamped to the last male hairstyle');
  assert.equal(hairstyleForGender('straight_bangs', 'female', 'male'), 'mohawk');
  // an old female Bald (a saved character) switching gender still lands on a valid hairstyle
  assert.equal(hairstyleForGender('bald', 'female', 'male'), 'bald');
  const scene = read('src/scenes/CharacterCreationScene.ts');
  assert.match(scene, /this\.choose\(gender, hairstyleForGender\(this\.appearance\.hairstyleId, this\.appearance\.gender, gender\)\);/);
});

test('female Bald: not offered any more, its master art kept in the project for later sprite production', () => {
  assert.ok(allStarterAppearances().every((a) => !(a.gender === 'female' && a.hairstyleId === 'bald')));
  for (const outfitId of ['drifter', 'basic', 'vanguard']) {
    const id = getCharacterSpriteId({ gender: 'female', hairstyleId: 'bald', hairColorId: 'none', outfitId });
    const entry = CHARACTER_SPRITE_MANIFEST[id];
    assert.ok(entry && isApprovedCharacterSprite(id), `${id} still registered`);
    assert.ok(fs.existsSync(path.join(PUBLIC, entry.standing)) && fs.existsSync(path.join(PUBLIC, entry.walk!)), `${id} files kept`);
  }
});

test('PROJECT RULE: every class has its outfit preview in Character Creation, with art for every starter look', () => {
  for (const id of CLASS_IDS) assert.ok(TRIAL_OUTFIT_IDS.includes(CLASS_DEFINITIONS[id].outfitId), `${id}: its outfit is a trial outfit`);
  assert.deepEqual(CLASS_OUTFIT_IDS, ['drifter', 'vanguard']);
  for (const look of allStarterAppearances()) {
    for (const outfitId of CLASS_OUTFIT_IDS) {
      const id = getCharacterSpriteId(trialAppearance(look, outfitId));
      assert.ok(isApprovedCharacterSprite(id), `${id}: approved art for the preview`);
    }
  }
  // written down for every later class
  assert.match(read('README.md'), /every newly implemented class must include its outfit preview in Character Creation/i);
});

test('Vanguard unarmed set: stance, idle, basic attack, hit reaction for every look (male + female, every hairstyle, colour and Bald), 4 facings', () => {
  const unarmed = VANGUARD_WEAPON_CLIPS.unarmed;
  assert.deepEqual(unarmed, { stance: 'unarmed_combat_stance', idle: 'unarmed_combat_idle', basic: 'unarmed_basic_attack', hit: 'unarmed_hit_reaction' });
  assert.equal(VANGUARD_VARIANTS.length, 57, '26 male (Bald + 5 hairstyles x 5 colours) + 31 female (Bald + 6 x 5)');
  for (const v of VANGUARD_VARIANTS) {
    for (const clip of Object.values(unarmed)) {
      const art = VANGUARD_CLIPS[clip];
      const png = readPng(path.join(PUBLIC, v.combatPath + art.file));
      assert.deepEqual([png.width, png.height], [art.frames * 64, 256], `${v.key} ${clip}: ${art.frames} frames x rows SE SW NE NW`);
    }
  }
  // approved timing, impact and reaction frames (the same for both genders - the export refuses anything else)
  assert.deepEqual([VANGUARD_CLIPS.unarmed_basic_attack.frames, VANGUARD_CLIPS.unarmed_basic_attack.frameMs, VANGUARD_CLIPS.unarmed_basic_attack.impactFrame], [8, 100, 5]);
  assert.deepEqual([VANGUARD_CLIPS.unarmed_hit_reaction.frames, VANGUARD_CLIPS.unarmed_hit_reaction.reactionFrame], [6, 2]);
  assert.deepEqual([VANGUARD_CLIPS.unarmed_combat_idle.frames, VANGUARD_CLIPS.unarmed_combat_idle.frameMs, VANGUARD_CLIPS.unarmed_combat_idle.loop], [6, 150, true]);
  assert.deepEqual([vanguardImpactMs('unarmed_basic_attack'), vanguardClipMs('unarmed_basic_attack')], [400, 800]);
});

test('Vanguard with empty hands: the unarmed swing on its own impact frame, the punch sound; weapons switch the set back', () => {
  assert.equal(attackClipFor(null, 'vanguard'), 'unarmed_basic_attack');
  assert.equal(attackClipFor(null, 'drifter'), 'unarmed_punch', 'the Drifter keeps its Unarmed Punch');
  assert.equal(attackClipFor('greatsword', 'vanguard'), 'greatsword_basic_attack');
  assert.equal(attackClipFor('sword_shield', 'vanguard'), 'sword_shield_basic_attack');
  for (const sprite of ['char_male_bald_none_vanguard', 'char_female_bob_red_vanguard']) {
    assert.equal(playerImpactDelayMs(sprite, PLAYER_ATTACKS.basic, 'unarmed_basic_attack'), 400, `${sprite}: hit at the start of frame 5`);
    assert.equal(playerSwingMs(sprite, PLAYER_ATTACKS.basic, 'unarmed_basic_attack'), 800, 'the animation lock: the whole clip');
  }
  assert.ok(isAttackClip('unarmed_basic_attack'), 'a swing: skill effects and the lock treat it like any attack');
  assert.equal(BASIC_ATTACK_SFX.unarmed_basic_attack, BASIC_ATTACK_SFX.unarmed_punch, 'the existing punch sound');
  // the animator: the set in hand, the unarmed one with neither weapon
  const animator = read('src/characters/combat/VanguardCombatAnimator.ts');
  assert.match(animator, /private stanceSet\(\): VanguardStanceSet \{\s*return this\.weapon\(\) \?\? 'unarmed';/);
  assert.match(animator, /if \(action === 'attack'\) clip = isVanguardAttackClip\(attackClip\) \? attackClip : VANGUARD_WEAPON_CLIPS\[set\]\.basic;/);
  assert.match(animator, /else if \(action === 'hit'\) clip = VANGUARD_WEAPON_CLIPS\[set\]\.hit;/);
  assert.match(animator, /const want = inCombat \? this\.stanceSet\(\) : null;/, 'equipping / unequipping switches the idle at once');
  // the loader brings every clip id, unarmed included
  assert.match(read('src/characters/combat/PlayerCombatAssets.ts'), /\.\.\.VANGUARD_CLIP_IDS\.map\(\(clip\) => VANGUARD_CLIPS\[clip\]\)/);
  assert.equal(VANGUARD_CLIP_IDS.length, 18);
});

test('Male Bald: the Vanguard has every clip a hairstyle has; the Drifter dagger set the Sprite Forge has not approved is reported, not invented', () => {
  const bald = vanguardCombatSetFor('char_male_bald_none_vanguard')!;
  const haired = vanguardCombatSetFor('char_male_mohawk_blonde_vanguard')!;
  const files = (base: string): string[] => fs.readdirSync(path.join(PUBLIC, base)).sort();
  assert.deepEqual(files(bald.basePath), files(haired.basePath), 'the same sheets: weapon sets, skills, casts, unarmed');
  const baldStatic = CHARACTER_SPRITE_MANIFEST.char_male_bald_none_vanguard!;
  assert.ok(fs.existsSync(path.join(PUBLIC, baldStatic.standing)) && fs.existsSync(path.join(PUBLIC, baldStatic.walk!)));
  // Male Bald Drifter: static + walk are in; its combat set is not - the Sprite Forge has only SE / NE of the dagger
  // clips approved for Bald + Drifter (no SW / NW mirrors, no combined sheets) - see PROJECT_STATUS.md
  const drifter = CHARACTER_SPRITE_MANIFEST.char_male_bald_none_drifter!;
  assert.ok(fs.existsSync(path.join(PUBLIC, drifter.standing)) && fs.existsSync(path.join(PUBLIC, drifter.walk!)));
  assert.equal(combatSetFor('char_male_bald_none_drifter'), null, 'no combat sheets were made up');
  assert.ok(!fs.existsSync(path.join(PUBLIC, 'assets/characters/male/bald/drifter/combat')));
});

test('every gender keeps a selectable look', () => {
  for (const g of STARTER_GENDERS as readonly Gender[]) assert.ok(allStarterAppearances().some((a) => a.gender === g));
});
