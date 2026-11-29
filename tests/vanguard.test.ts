import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { CHARACTER_SPRITE_MANIFEST, isApprovedCharacterSprite } from '../src/assets/CharacterSpriteManifest';
import { VANGUARD_ASSETS, VANGUARD_VARIANTS, vanguardVariantOf } from '../src/assets/VanguardCharacters';
import { bodyMasterOf } from '../src/characters/CharacterBodyMetrics';
import { getCharacterSpriteId } from '../src/characters/CharacterAssetIds';
import { VANGUARD_CLIP_IDS, VANGUARD_CLIPS, VANGUARD_WEAPON_CLIPS, vanguardClipMs, vanguardCombatSetFor, vanguardImpactMs } from '../src/characters/combat/VanguardCombatArt';
import { AURA_IDS, auraParts, CRESCENT_HIT_VFX, FACINGS, VANGUARD_VFX_SHEETS, VANGUARD_VFX_VERSIONS, vanguardSkillVfx } from '../src/characters/combat/VanguardVfxArt';
import { CLASS_DEFINITIONS, classBaseAspd, classDefinition, classUsesWeapon, isClassId } from '../src/classes/ClassDefinitions';
import { applyBuff, buffDerivedBonus, hasBuff, tickBuffs } from '../src/combat/Buffs';
import { BuffService } from '../src/combat/BuffService';
import { playerImpactDelayMs, playerSwingMs, PLAYER_ATTACKS } from '../src/combat/PlayerAttacks';
import { counterAllowed, counterChance, counterDamagePercent, counterIcdMs, reduceIncomingDamage, RETALIATION, rollCounter, tilesApart, type CounterEvent } from '../src/combat/Retaliation';
import { FACING_STEP, footprintScale, frontBand, inFootprint, inFrontBand, inSquare, leapTo, squareAround, targetsIn, tileAt, tileCentre } from '../src/combat/SkillFootprint';
import { attackClipFor, isAttackClip } from '../src/combat/WeaponAttackClip';
import { STARTER_HAIRSTYLE_IDS, allStarterAppearances } from '../src/data/StarterCharacters';
import { createVanguardTestCharacter, holdTestWeapon, installVanguardFixtures, VANGUARD_TEST_WEAPONS } from '../src/dev/VanguardFixture';
import { findMissingTranslations, initLanguage, setLanguage, t } from '../src/i18n';
import { labels } from '../src/i18n/labels';
import { ITEM_CATALOG, itemDefinition } from '../src/items/ItemCatalog';
import { itemProblems } from '../src/items/ItemDefinition';
import { availablePoints, checkUpgrade, classTreePoints, passiveDerivedBonus, passiveMods, rankOf, sanitizePassiveProgress, spentPoints, upgradeNode, type PassiveProgress } from '../src/passives/PassiveProgress';
import { DRIFTER_TREE, PASSIVE_TREES } from '../src/passives/PassiveTree';
import { PassiveTreeService } from '../src/passives/PassiveTreeService';
import { VANGUARD_TREE, VANGUARD_TREE_GRID } from '../src/passives/VanguardTree';
import { classLevelCap } from '../src/progression/ClassLevelCaps';
import { expToNextLevel, totalExpBetween } from '../src/progression/ExpCurve';
import { characterMods } from '../src/skills/CharacterMods';
import { SKILL_DEFINITIONS, skillsOfClass, type SkillId } from '../src/skills/SkillDefinitions';
import { buffDurationMs, buffEffectPercent, skillArea, skillCastRange, skillCooldownMs, skillIgnoreDefPercent, skillSpCost, skillWeaponOk, weaponSkillDamagePercent } from '../src/skills/SkillMath';
import { combineMods, mod, MOD_KEYS, skillModKey, type ModMap } from '../src/skills/SkillMods';
import { SkillService } from '../src/skills/SkillService';
import { VANGUARD_SKILL_DEFINITIONS, VANGUARD_SKILLS, type WeaponSkillDefinition } from '../src/skills/VanguardSkillData';
import { CharacterStatusService, heldWeaponType } from '../src/status/CharacterStatusService';
import { computeDerivedStats, DRIFTER_STAT_BASE } from '../src/status/DerivedStats';
import { createStatBlock, STATUS_RULES } from '../src/status/StatTypes';
import { connectorRects, gridCenter, nodePlacement, TREE_GRID, TREE_UI } from '../src/ui/passiveTree/PassiveTreeLayout';
import { skillListColumns, skillWindowLayout } from '../src/ui/skills/SkillWindowLayout';
import { readPng } from './helpers/png';
import { saveAndLoad, withoutStorage } from './helpers/session';

const PUBLIC = path.join(process.cwd(), 'public');
const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const size = (rel: string): [number, number] => {
  const p = readPng(path.join(PUBLIC, rel));
  return [p.width, p.height];
};
const close = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
const COLOURS = ['blonde', 'black', 'silver', 'brown', 'red'];
const MALE_HAIR = ['mohawk', 'side_swept', 'middle_part', 'slicked_back', 'long_middle_part'];
const FEMALE_HAIR = ['straight_bangs', 'twin_buns', 'bob', 'ponytail', 'fluffy_curls', 'long_side_part'];
const WEAPON_SKILLS = VANGUARD_SKILLS.filter((id) => VANGUARD_SKILL_DEFINITIONS[id].kind === 'weapon').map((id) => VANGUARD_SKILL_DEFINITIONS[id] as WeaponSkillDefinition);

/** Every rank of every node of some groups, as a modifier map (as if the points were there). */
function fullMods(...groups: string[]): ModMap {
  return combineMods(...VANGUARD_TREE.nodes.filter((n) => groups.includes(n.group ?? '')).flatMap((n) => n.effects.flatMap((e) => (e.kind === 'mod' ? [{ [e.key]: e.amount * n.maxRank }] : []))));
}

/** Puts the ranks a node's prerequisite chain needs (root first), so the node itself can take its first rank. */
function reach(c: ReturnType<typeof createVanguardTestCharacter>, nodeId: string): void {
  const node = VANGUARD_TREE.nodes.find((n) => n.id === nodeId)!;
  if (!node.requires) return;
  reach(c, node.requires);
  const need = node.requiresRank ?? 1;
  const have = rankOf(c.passives!, node.requires);
  if (have < need) put(c, node.requires, need - have);
}

/** Spends points on a node until `ranks` (asserting every step is allowed). */
function put(c: ReturnType<typeof createVanguardTestCharacter>, nodeId: string, ranks = 1): void {
  for (let i = 0; i < ranks; i++) assert.equal(PassiveTreeService.upgrade(c, nodeId), null, `${nodeId} rank ${i + 1}`);
}

// ----------------------------------------------------------------------------------------------- assets

test('Vanguard assets: every approved hairstyle and colour, male and female - static, walk and 18 combat sheets on disk', () => {
  const expected = [
    ['male', 'bald', 'none'], ...MALE_HAIR.flatMap((h) => COLOURS.map((c) => ['male', h, c])),
    ['female', 'bald', 'none'], ...FEMALE_HAIR.flatMap((h) => COLOURS.map((c) => ['female', h, c])),
  ];
  assert.equal(VANGUARD_VARIANTS.length, 57, '26 male + 31 female looks');
  assert.deepEqual(VANGUARD_VARIANTS.map((v) => [v.gender, v.hairstyleId, v.hairColorId]), expected);
  // (4106 + the shared cast records: 208 male (26 looks) + 248 female (31 looks); tests/vanguardCast.test.ts) + the unarmed
  // set: 57 looks x 4 clips x 4 directions
  assert.equal(VANGUARD_ASSETS.source.manifestRecords, 4562 + 57 * 4 * 4);
  for (const v of VANGUARD_VARIANTS) {
    const id = getCharacterSpriteId({ gender: v.gender, hairstyleId: v.hairstyleId, hairColorId: v.hairColorId, outfitId: 'vanguard' });
    assert.equal(id, v.spriteId);
    assert.ok(isApprovedCharacterSprite(id), `${id} approved`);
    assert.deepEqual(CHARACTER_SPRITE_MANIFEST[id], { standing: v.standing, walk: v.walk });
    assert.equal(bodyMasterOf(id), `${v.gender.toUpperCase()}_MASTER`, 'sized by the body master, like every outfit');
    assert.deepEqual(size(v.standing), [256, 128], `${id} static 8 directions`);
    assert.deepEqual(size(v.walk), [384, 512], `${id} walk 6 x 8`);
    for (const clip of VANGUARD_CLIP_IDS) assert.deepEqual(size(v.combatPath + VANGUARD_CLIPS[clip].file), [VANGUARD_CLIPS[clip].frames * 64, 256], `${id} ${clip}`);
    for (const alias of v.aliasSpriteIds) assert.equal(vanguardVariantOf(alias), v);
    assert.equal(vanguardCombatSetFor(id)?.basePath, v.combatPath);
  }
  // bald: any catalog colour shows the same art
  assert.deepEqual(CHARACTER_SPRITE_MANIFEST.char_female_bald_red_vanguard, CHARACTER_SPRITE_MANIFEST.char_female_bald_none_vanguard);
  // the game's "mohawk" is the forge's "spike"
  assert.equal(vanguardVariantOf('char_male_mohawk_silver_vanguard')?.forgeHairstyle, 'spike');
  assert.equal(vanguardCombatSetFor('char_male_mohawk_blonde_drifter'), null, 'a Drifter sprite has no Vanguard set');
});

test('Vanguard clips: frame counts, frame times, loops and impact / reaction frames exactly as approved; the same for both genders', () => {
  const expected: Record<string, [frames: number, ms: number, loop: boolean, impact?: number, reaction?: number]> = {
    greatsword_combat_stance: [1, 100, false], greatsword_combat_idle: [6, 150, true], greatsword_basic_attack: [8, 100, false, 5],
    cleaving_strike: [8, 100, false, 5], crescent_slash: [8, 100, false, 5], earthshatter: [8, 110, false, 6], greatsword_hit_reaction: [6, 100, false, undefined, 2],
    sword_shield_combat_stance: [1, 100, false], sword_shield_combat_idle: [6, 150, true], sword_shield_basic_attack: [8, 100, false, 5],
    shield_bash: [8, 100, false, 5], sword_tempest: [8, 100, false, 5], shield_shockwave: [10, 100, false, 6], sword_shield_hit_reaction: [6, 100, false, undefined, 2],
    unarmed_combat_stance: [1, 100, false], unarmed_combat_idle: [6, 150, true], unarmed_basic_attack: [8, 100, false, 5], unarmed_hit_reaction: [6, 100, false, undefined, 2],
  };
  assert.deepEqual([...VANGUARD_CLIP_IDS].sort(), Object.keys(expected).sort());
  for (const [id, [frames, ms, loop, impact, reaction]] of Object.entries(expected)) {
    const c = VANGUARD_CLIPS[id as keyof typeof VANGUARD_CLIPS];
    assert.deepEqual([c.frames, c.frameMs, c.loop, c.impactFrame, c.reactionFrame], [frames, ms, loop, impact, reaction], id);
    assert.deepEqual(c.rows, ['SE', 'SW', 'NE', 'NW']);
  }
  // the hit lands at the start of the approved impact frame; the lock is the whole clip
  assert.deepEqual([vanguardImpactMs('cleaving_strike'), vanguardClipMs('cleaving_strike')], [400, 800]);
  assert.deepEqual([vanguardImpactMs('earthshatter'), vanguardClipMs('earthshatter')], [550, 880]);
  assert.deepEqual([vanguardImpactMs('shield_shockwave'), vanguardClipMs('shield_shockwave')], [500, 1000]);
  // basic attacks follow the weapon in hand and their own impact frame (5), for any Vanguard appearance - the Drifter's stay on frame 4
  assert.deepEqual([attackClipFor('greatsword'), attackClipFor('sword_shield'), attackClipFor('dagger'), attackClipFor(null)], ['greatsword_basic_attack', 'sword_shield_basic_attack', 'dagger_thrust', 'unarmed_punch']);
  // empty hands: the class's own unarmed attack - the Vanguard's unarmed basic attack, the Drifter's Unarmed Punch
  assert.deepEqual([attackClipFor(null, 'vanguard'), attackClipFor(null, 'drifter'), attackClipFor('greatsword', 'vanguard')], ['unarmed_basic_attack', 'unarmed_punch', 'greatsword_basic_attack']);
  for (const sprite of ['char_male_bald_none_vanguard', 'char_female_ponytail_red_vanguard']) {
    for (const clip of ['greatsword_basic_attack', 'sword_shield_basic_attack'] as const) {
      assert.equal(playerImpactDelayMs(sprite, PLAYER_ATTACKS.basic, clip), 400);
      assert.equal(playerSwingMs(sprite, PLAYER_ATTACKS.basic, clip), 800);
    }
  }
  assert.equal(playerImpactDelayMs('char_male_mohawk_blonde_drifter', PLAYER_ATTACKS.basic, 'dagger_thrust'), 300, 'the Drifter is unchanged');
  for (const clip of ['greatsword_basic_attack', 'cleaving_strike', 'crescent_slash', 'earthshatter', 'sword_shield_basic_attack', 'shield_bash', 'sword_tempest', 'shield_shockwave']) assert.ok(isAttackClip(clip), clip);
  assert.ok(!isAttackClip('greatsword_combat_idle') && !isAttackClip('sword_shield_hit_reaction'));
  assert.deepEqual(VANGUARD_WEAPON_CLIPS.greatsword, { stance: 'greatsword_combat_stance', idle: 'greatsword_combat_idle', basic: 'greatsword_basic_attack', hit: 'greatsword_hit_reaction' });
});

test('Vanguard VFX: the latest approved sheets on disk; each effect starts on its approved frame at its approved place', () => {
  assert.deepEqual(VANGUARD_VFX_VERSIONS, {
    vfx_vanguard_cleaving_strike: 1, vfx_vanguard_crescent_slash_trail: 1, vfx_vanguard_crescent_slash_hit: 1, vfx_vanguard_earthshatter: 2,
    vfx_vanguard_shield_bash: 1, vfx_vanguard_sword_tempest: 1, vfx_vanguard_shield_shockwave: 1, vfx_vanguard_war_cry_aura: 1, vfx_vanguard_iron_will_aura: 1,
  }, 'Earthshatter: revision 2 (stone spikes)');
  assert.equal(VANGUARD_VFX_SHEETS.length, 18);
  for (const s of VANGUARD_VFX_SHEETS) {
    const [w, h] = size(s.url);
    assert.equal(w % s.frameWidth, 0, s.key);
    assert.equal(h % s.frameHeight, 0, s.key);
    const frames = (w / s.frameWidth) * (h / s.frameHeight);
    for (const a of s.animations) assert.ok(a.start >= 0 && a.end < frames && a.end >= a.start, `${a.key} inside its sheet`);
  }
  const ctx = (deep: number, across = 3) => ({ gender: 'male' as const, facing: 'SE' as const, area: { across, deep } });
  // start = (approved start frame - 1) x the clip's frame time
  const delays = Object.fromEntries(['cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave'].map((id) => [id, vanguardSkillVfx(id, ctx(id === 'earthshatter' || id === 'shield_shockwave' ? 3 : 1))!.delayMs]));
  assert.deepEqual(delays, { cleaving_strike: 300, crescent_slash: 300, earthshatter: 550, shield_bash: 400, sword_tempest: 300, shield_shockwave: 500 });
  // Earthshatter and Shield Shockwave start exactly on their impact frame; the others one frame before (their peak on the hit)
  assert.equal(delays.earthshatter, vanguardImpactMs('earthshatter'));
  assert.equal(delays.shield_shockwave, vanguardImpactMs('shield_shockwave'));
  assert.equal(delays.cleaving_strike, vanguardImpactMs('cleaving_strike') - 100);
  // forge attach rule: frame top-left = character frame top-left + offset -> origin (root - offset) / frame
  const cleave = vanguardSkillVfx('cleaving_strike', ctx(1))!.parts[0]!;
  assert.deepEqual([cleave.originX, cleave.originY, cleave.follow, cleave.order, cleave.scale], [(32 + 8) / 80, (57 + 8) / 80, true, 'over', 1]);
  const bashM = vanguardSkillVfx('shield_bash', { gender: 'male', facing: 'SE', area: { across: 1, deep: 1 } })!.parts[0]!;
  const bashF = vanguardSkillVfx('shield_bash', { gender: 'female', facing: 'SE', area: { across: 1, deep: 1 } })!.parts[0]!;
  assert.deepEqual([bashM.originX, bashM.originY], [(32 - 37) / 48, (57 - 10) / 48], 'male shield hit point');
  assert.deepEqual([bashF.originX, bashF.originY], [(32 - 34) / 48, (57 - 7) / 48], 'female shield hit point (her own approved offset)');
  // draw order by facing: the trails are over the caster facing south, under it facing north
  for (const id of ['crescent_slash', 'sword_tempest']) {
    assert.deepEqual(FACINGS.map((f) => vanguardSkillVfx(id, { gender: 'male', facing: f, area: { across: 3, deep: 1 } })!.parts[0]!.order), ['over', 'over', 'under', 'under'], id);
  }
  // anchored effects: behind under the caster, front over it, fixed where they start
  const quake = vanguardSkillVfx('earthshatter', ctx(3))!.parts;
  assert.deepEqual(quake.map((p) => [p.order, p.follow, p.scale]), [['under', false, 1], ['over', false, 1]]);
  assert.deepEqual([quake[0]!.originX, quake[0]!.originY], [64 / 128, 66 / 96], 'scaled about the slam-point anchor');
  assert.deepEqual([quake[0]!.offsetX, quake[0]!.offsetY], [-13 + 64 - 32, -10 + 66 - 57], 'the male slam point (51, 56) from the root');
  const quakeF = vanguardSkillVfx('earthshatter', { gender: 'female', facing: 'NE', area: { across: 3, deep: 3 } })!.parts[0]!;
  assert.deepEqual([quakeF.offsetX, quakeF.offsetY], [51 - 32, 48 - 57], 'the female slam point (51, 48)');
  assert.equal(CRESCENT_HIT_VFX.texture, 'vfx.vanguard.crescent_slash_hit');
  assert.equal(vanguardSkillVfx('war_cry', ctx(1)), null);
});

// ----------------------------------------------------------------------------------------------- class, stats, levels

test('class foundation: Vanguard is a registered Class 1 (Lv.10-50, Greatsword / Sword & Shield); the Drifter is untouched', () => {
  assert.deepEqual(Object.keys(CLASS_DEFINITIONS), ['drifter', 'vanguard']);
  const v = classDefinition('vanguard');
  assert.deepEqual([v.tier, v.startingLevel, v.outfitId, v.passiveTreeId, v.weaponTypes], [1, 10, 'vanguard', 'vanguard', ['greatsword', 'sword_shield']]);
  assert.deepEqual([classLevelCap('drifter'), classLevelCap('vanguard')], [10, 50]);
  assert.ok(isClassId('vanguard') && !isClassId('wizard') && !isClassId('__proto__'));
  assert.equal(classDefinition('no_such_class').id, 'drifter', 'unknown = the starter class');
  assert.ok(classUsesWeapon('vanguard', 'greatsword') && classUsesWeapon('vanguard', 'sword_shield') && !classUsesWeapon('vanguard', 'dagger') && !classUsesWeapon('vanguard', null));
  // Base Status from the design (page 1), through the global formulas: every main stat at 1 gives exactly these
  const base = { ...v.base, aspd: classBaseAspd('vanguard', 'greatsword') };
  const d = computeDerivedStats(1, createStatBlock(1), base);
  assert.deepEqual(
    { maxHp: d.maxHp, maxSp: d.maxSp, meleeAtk: d.meleeAtk, rangedAtk: d.rangedAtk, matk: d.matk, def: d.def, mdef: d.mdef, hit: d.hit, flee: d.flee, critRate: d.critRate, critDamage: d.critDamage, materialFindBonus: d.materialFindBonus, aspd: d.aspd },
    { maxHp: 480, maxSp: 75, meleeAtk: 30, rangedAtk: 18, matk: 18, def: 15, mdef: 6, hit: 106, flee: 103, critRate: 5, critDamage: 150, materialFindBonus: 0, aspd: 12 },
  );
  assert.deepEqual([classBaseAspd('vanguard', 'greatsword'), classBaseAspd('vanguard', 'sword_shield'), classBaseAspd('vanguard', null), classBaseAspd('drifter', 'dagger'), classBaseAspd('drifter', null)], [12, 15, 12, 11, 11]);
  // the same formulas: main stats add what they add for every class, HIT / FLEE grow +2 per level, nothing else grows by level
  const strong = computeDerivedStats(10, { ...createStatBlock(1), str: 11, vit: 5 }, base);
  assert.deepEqual([strong.meleeAtk, strong.maxHp, strong.def, strong.hit, strong.flee, strong.maxSp], [35, 504, 16, 124, 121, 75]);
  // the Drifter's numbers are what they always were (the default base)
  const drifter = computeDerivedStats(1, createStatBlock(1));
  assert.deepEqual([drifter.meleeAtk, drifter.maxHp, drifter.maxSp, drifter.def, drifter.mdef, drifter.hit, drifter.flee, drifter.aspd], [6, 100, 20, 1, 0.5, 104, 103, 11]);
  assert.deepEqual(computeDerivedStats(7, createStatBlock(3)), computeDerivedStats(7, createStatBlock(3), DRIFTER_STAT_BASE));
});

test('a Vanguard test character: Lv.10 with 10 passive points; +1 per level; 50 at Lv.50; nothing beyond the cap', () => {
  withoutStorage(() => {
    const undo = installVanguardFixtures();
    try {
      const c = createVanguardTestCharacter({ gender: 'female', hairstyleId: 'bob', hairColorId: 'red', weapon: 'greatsword' });
      assert.deepEqual([c.classId, c.status.level, c.appearance], ['vanguard', 10, { gender: 'female', hairstyleId: 'bob', hairColorId: 'red', outfitId: 'vanguard' }]);
      assert.equal(c.passives!.activeTree, 'vanguard');
      assert.deepEqual([availablePoints(c.passives!), spentPoints(c.passives!)], [10, 0], 'a budget of 10 at Lv.10');
      assert.equal(c.status.statPoints, 9 * STATUS_RULES.pointsPerLevel, 'stat points as every level-up gives them');
      const d = CharacterStatusService.derived(c);
      assert.deepEqual([d.maxHp, d.maxSp, d.meleeAtk, d.def, d.mdef, d.hit, d.flee, d.aspd], [480, 75, 30, 15, 6, 124, 121, 12]);
      // one level: one passive point, three stat points - no stat grows by itself
      assert.equal(CharacterStatusService.gainExp(c, expToNextLevel(10)), 1);
      assert.deepEqual([c.status.level, availablePoints(c.passives!), c.status.statPoints], [11, 11, 30]);
      const after = CharacterStatusService.derived(c);
      assert.deepEqual([after.maxHp, after.meleeAtk, after.def, after.hit - d.hit, after.flee - d.flee], [480, 30, 15, 2, 2], 'only HIT / FLEE follow the level');
      // to the cap and far past it
      CharacterStatusService.gainExp(c, totalExpBetween(11, 50) + 5_000_000);
      assert.deepEqual([c.status.level, c.status.exp, availablePoints(c.passives!), CharacterStatusService.isAtLevelCap(c)], [50, 0, 50, true]);
      const capped = JSON.stringify([c.status, c.passives]);
      assert.equal(CharacterStatusService.gainExp(c, 9_999_999), 0);
      assert.equal(JSON.stringify([c.status, c.passives]), capped, 'no EXP, level, stat point or passive point beyond Lv.50');
      // directly at Lv.50 and in between
      for (const [level, points] of [[10, 10], [11, 11], [30, 30], [49, 49], [50, 50], [99, 50], [3, 10]] as const) {
        const t = createVanguardTestCharacter({ level });
        assert.equal(availablePoints(t.passives!), points, `Lv.${level}`);
        assert.equal(classTreePoints(t.passives!, VANGUARD_TREE, level), points);
      }
      assert.equal(createVanguardTestCharacter({ level: 99 }).status.level, 50, 'never above the cap');
      // the Drifter tree and its points are not involved
      assert.equal(DRIFTER_TREE.levelRewardsUntil, 10);
      assert.deepEqual(Object.keys(PASSIVE_TREES), ['drifter', 'vanguard']);
    } finally {
      undo();
    }
  });
});

// ----------------------------------------------------------------------------------------------- passive tree

test('Vanguard passive tree: 64 nodes with the design\'s names, ranks and one icon each; no level requirements', () => {
  const nodes = VANGUARD_TREE.nodes;
  assert.equal(nodes.length, 64);
  assert.equal(new Set(nodes.map((n) => n.id)).size, 64);
  // one supplied icon per node, none used twice
  const frames = nodes.map((n) => (typeof n.icon === 'object' ? n.icon.frame : -1));
  assert.deepEqual([...frames].sort((a, b) => a - b), Array.from({ length: 64 }, (_, i) => i));
  assert.deepEqual(size('assets/ui/passive_tree/vanguard/vanguard_v3_passive_atlas_256x256.png'), [256, 256]);
  const icons = JSON.parse(read('src/passives/vanguardNodeIcons.json')) as { nodes: { id: string; name: string }[] };
  assert.equal(icons.nodes.length, 64);
  initLanguage({ getItem: () => null, setItem: () => undefined });
  setLanguage('en');
  for (const icon of icons.nodes) {
    const id = icon.id === 'precision' ? 'martial_precision' : icon.id;
    assert.ok(nodes.some((n) => n.id === id), `${icon.id} is a node`);
    assert.equal(labels.passiveNode(id), icon.name, `${id}: the name on its icon`);
  }
  setLanguage('th');
  assert.deepEqual(findMissingTranslations(), { th: [], en: [] });
  // max rank per node, as in the design tables (pages 2, 4-7)
  const table: Record<string, number[]> = {
    base: [1, 5, 5],
    cleaving_strike: [5, 5, 5, 5, 5, 4, 1],
    crescent_slash: [5, 5, 5, 5, 5, 4, 1],
    earthshatter: [5, 5, 5, 5, 5, 3, 1, 1],
    shield_bash: [5, 5, 5, 5, 5, 4, 1],
    sword_tempest: [5, 5, 5, 5, 5, 4, 1],
    shield_shockwave: [5, 5, 5, 5, 5, 4, 1],
    retaliation: [5, 5, 5, 5, 5, 4, 1],
    martial_mastery: [5, 5, 5, 5, 5, 4, 1],
    war_cry: [5, 5],
    iron_will: [5, 5],
  };
  for (const [group, rows] of Object.entries(table)) assert.deepEqual(nodes.filter((n) => n.group === group).map((n) => n.maxRank), rows, group);
  // no node - capstones included - asks for a character level
  for (const n of nodes) assert.ok(!('levelRequired' in n), `${n.id} has no level requirement`);
  // 30 points fill each skill / basic / counter branch, 10 each buff, 5 each mastery, 1 the root
  const total = (g: string): number => nodes.filter((n) => n.group === g).reduce((s, n) => s + n.maxRank, 0);
  for (const g of ['cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave', 'retaliation', 'martial_mastery']) assert.equal(total(g), 30, g);
  assert.deepEqual([total('war_cry'), total('iron_will'), total('base')], [10, 10, 11]);
  // weapon sides: Greatsword nodes need a Greatsword, Sword & Shield nodes (Retaliation included) a Sword & Shield; shared ones none
  const weaponOf = (g: string): (string | undefined)[] => [...new Set(nodes.filter((n) => n.group === g).map((n) => n.weapon))];
  for (const g of ['cleaving_strike', 'crescent_slash', 'earthshatter']) assert.deepEqual(weaponOf(g), ['greatsword'], g);
  for (const g of ['shield_bash', 'sword_tempest', 'shield_shockwave', 'retaliation']) assert.deepEqual(weaponOf(g), ['sword_shield'], g);
  for (const g of ['martial_mastery', 'war_cry', 'iron_will']) assert.deepEqual(weaponOf(g), [undefined], g);
  assert.deepEqual(nodes.filter((n) => n.group === 'base').map((n) => n.weapon), [undefined, 'greatsword', 'sword_shield']);
  // prerequisites: the root first; every other node needs its preceding connected node (its line) at rank 3, or at
  // every rank when that node has fewer than 3
  assert.equal(VANGUARD_TREE.centerId, 'vanguard');
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) {
    if (n.id === 'vanguard') {
      assert.deepEqual([n.requires, n.requiresRank], [null, undefined], 'the root has no prerequisite');
      continue;
    }
    assert.equal(n.requires, n.drawFrom, `${n.id}: its prerequisite is the node its line comes from`);
    assert.equal(n.requiresRank, Math.min(3, byId.get(n.requires!)!.maxRank), `${n.id} requires rank`);
  }
  const rule = (id: string): [string | null, number | undefined] => [byId.get(id)!.requires, byId.get(id)!.requiresRank];
  const expected: Record<string, [string, number]> = {
    greatsword_mastery: ['vanguard', 1],
    sword_shield_mastery: ['vanguard', 1],
    focused_cleave: ['greatsword_mastery', 3],
    heavy_cleave: ['focused_cleave', 3],
    executioner: ['brutal_strike', 3],
    crescent_mastery: ['greatsword_mastery', 3],
    grand_crescent: ['sweeping_force', 3],
    crushing_impact: ['greatsword_mastery', 3],
    titans_leap: ['earthshatter_mastery', 3],
    cataclysm: ['earthshatter_mastery', 3],
    shield_impact: ['sword_shield_mastery', 3],
    juggernaut: ['shield_expert', 3],
    tempest_training: ['sword_shield_mastery', 3],
    grand_tempest: ['rapid_sweep', 3],
    shockwave_training: ['sword_shield_mastery', 3],
    grand_shockwave: ['crushing_force', 3],
    retaliation: ['sword_shield_mastery', 3],
    fortified_shield: ['retaliation', 3],
    unbreakable_guardian: ['vengeance', 3],
    weapon_training: ['vanguard', 1],
    martial_proficiency: ['weapon_training', 3],
    battle_rhythm: ['martial_proficiency', 3],
    martial_precision: ['martial_proficiency', 3],
    relentless_assault: ['battle_rhythm', 3],
    martial_expert: ['martial_precision', 3],
    weapon_grandmaster: ['martial_proficiency', 3],
    lasting_fury: ['vanguard', 1],
    enhanced_fury: ['lasting_fury', 3],
    lasting_defense: ['vanguard', 1],
    enhanced_defense: ['lasting_defense', 3],
  };
  for (const [id, want] of Object.entries(expected)) assert.deepEqual(rule(id), want, id);
});

test('Vanguard passive effects: the full branches add up to the design\'s totals', () => {
  const gs = { weapon: 'greatsword' as const };
  void gs;
  const cleave = fullMods('cleaving_strike');
  assert.deepEqual([mod(cleave, skillModKey('cleaving_strike', 'damagePercent')), mod(cleave, skillModKey('cleaving_strike', 'spCostPercent')), mod(cleave, skillModKey('cleaving_strike', 'ignoreDefPercent'))], [60, -25, 10]);
  for (const id of ['crescent_slash', 'sword_tempest', 'shield_shockwave']) {
    const m = fullMods(id);
    assert.deepEqual([mod(m, skillModKey(id, 'damagePercent')), mod(m, skillModKey(id, 'crowdDamagePercent')), mod(m, skillModKey(id, 'spCostPercent')), mod(m, skillModKey(id, 'aoeUpgrade'))], [50, 10, -25, 1], id);
  }
  const quake = fullMods('earthshatter');
  assert.deepEqual([mod(quake, skillModKey('earthshatter', 'damagePercent')), mod(quake, skillModKey('earthshatter', 'crowdDamagePercent')), mod(quake, skillModKey('earthshatter', 'castRange')), mod(quake, skillModKey('earthshatter', 'aoeUpgrade'))], [45, 10, 1, 1]);
  const bash = fullMods('shield_bash');
  assert.deepEqual([mod(bash, skillModKey('shield_bash', 'damagePercent')), mod(bash, skillModKey('shield_bash', 'ignoreDefPercent'))], [60, 10]);
  // Martial Mastery: Basic DMG +50 %, Flat ASPD +5, Basic Crit +5 pp
  const martial = fullMods('martial_mastery');
  assert.deepEqual([mod(martial, MOD_KEYS.basicDamagePercent), mod(martial, MOD_KEYS.basicCritRate)], [50, 5]);
  assert.equal(VANGUARD_TREE.nodes.find((n) => n.id === 'battle_rhythm')!.effects[0]!.kind, 'flat');
  // Retaliation: chance 20 %, counter 165 %, ICD 1 s, damage reduction 5 %
  const counter = fullMods('retaliation');
  assert.deepEqual([counterChance(counter), counterDamagePercent(counter), counterIcdMs(counter), mod(counter, MOD_KEYS.incomingDamageReductionPercent)], [20, 165, 1000, 5]);
  assert.deepEqual([counterChance(), counterDamagePercent(), counterIcdMs()], [0, 100, 1500], 'without ranks: no counter at all');
  // buffs: +60 s and +50 % of the buff's value
  const buffs = fullMods('war_cry', 'iron_will');
  assert.deepEqual([buffDurationMs(VANGUARD_SKILL_DEFINITIONS.war_cry as never, buffs), buffEffectPercent(VANGUARD_SKILL_DEFINITIONS.war_cry as never, 5, buffs), buffEffectPercent(VANGUARD_SKILL_DEFINITIONS.iron_will as never, 5, buffs)], [180_000, 37.5, 45]);
});

test('Vanguard passive allocation: any branch at any level; rank 3 of the node before; root and points enforced; stats follow at once', () => {
  withoutStorage(() => {
    const undo = installVanguardFixtures();
    try {
      // every one of the 64 nodes takes its full ranks once its chain holds the ranks it needs (Lv.50: 50 points)
      for (const node of VANGUARD_TREE.nodes) {
        const c = createVanguardTestCharacter({ level: 50, weapon: node.weapon === 'sword_shield' ? 'sword_shield' : 'greatsword' });
        reach(c, node.id);
        put(c, node.id, node.maxRank - rankOf(c.passives!, node.id));
        assert.equal(rankOf(c.passives!, node.id), node.maxRank, node.id);
        assert.equal(PassiveTreeService.upgrade(c, node.id), 'maxRank');
      }
      // a fresh Lv.10 Vanguard: the root first
      const c = createVanguardTestCharacter({ level: 10, weapon: 'greatsword' });
      const before = CharacterStatusService.derived(c);
      for (const id of ['greatsword_mastery', 'weapon_training', 'focused_cleave', 'lasting_fury']) assert.equal(PassiveTreeService.upgrade(c, id), 'requires', id);
      put(c, 'vanguard');
      assert.equal(CharacterStatusService.derived(c).maxHp, Math.floor(before.maxHp * 1.01), 'Vanguard: Max HP +1 %, at once');
      // the Greatsword side: its Mastery needs the root (1/1); the branch needs the Mastery at 3, not 1 or 2
      assert.equal(PassiveTreeService.upgrade(c, 'shield_impact'), 'requires');
      put(c, 'greatsword_mastery', 2);
      assert.equal(PassiveTreeService.upgrade(c, 'focused_cleave'), 'requires', 'Mastery 2/5 is not enough');
      put(c, 'greatsword_mastery');
      assert.ok(close(CharacterStatusService.derived(c).meleeAtk, 30 * 1.03), 'Greatsword Mastery: Melee ATK +3 % with the Greatsword');
      put(c, 'focused_cleave', 2);
      assert.equal(PassiveTreeService.upgrade(c, 'heavy_cleave'), 'requires', 'Focused Cleave 2/5 is not enough');
      put(c, 'focused_cleave');
      // no level gate: a node the design placed at Lv.15 opens on a Lv.10 character
      put(c, 'heavy_cleave');
      // the buffs open from the root at any level
      put(c, 'lasting_fury');
      assert.equal(PassiveTreeService.upgrade(c, 'enhanced_fury'), 'requires', 'Lasting Fury 1/5 is not enough');
      put(c, 'weapon_training');
      assert.equal(PassiveTreeService.upgrade(c, 'focused_cleave'), 'noPoints', '10 points spent: 1 + 3 + 3 + 1 + 1 + 1');
      assert.deepEqual([availablePoints(c.passives!), spentPoints(c.passives!)], [0, 10]);
      assert.equal(mod(characterMods(c), skillModKey('cleaving_strike', 'damagePercent')), 3 + 2, 'skill modifiers follow at once');
      // levels give points (1 each), nothing else
      CharacterStatusService.gainExp(c, totalExpBetween(10, 15));
      assert.deepEqual([c.status.level, availablePoints(c.passives!)], [15, 5]);
      put(c, 'lasting_fury', 2);
      assert.equal(checkUpgrade(c.passives!, 'enhanced_fury', 'vanguard'), null, 'Lasting Fury 3/5 opens Enhanced Fury');
      put(c, 'enhanced_fury');

      // weapon nodes act only with their weapon; the ranks stay through every switch
      const ranks = JSON.stringify(c.passives);
      const withGs = { atk: CharacterStatusService.derived(c).meleeAtk, mods: characterMods(c) };
      holdTestWeapon(c, 'sword_shield');
      assert.equal(JSON.stringify(c.passives), ranks, 'allocations untouched by a weapon switch');
      assert.ok(close(CharacterStatusService.derived(c).meleeAtk, 30), 'no Greatsword: its Mastery gives nothing');
      assert.equal(mod(characterMods(c), skillModKey('cleaving_strike', 'damagePercent')), 0);
      assert.equal(mod(characterMods(c), MOD_KEYS.basicDamagePercent), 1, 'shared nodes keep working');
      assert.equal(CharacterStatusService.derived(c).aspd, 15, 'Sword & Shield base ASPD');
      holdTestWeapon(c, null);
      assert.ok(close(CharacterStatusService.derived(c).meleeAtk, 30));
      holdTestWeapon(c, 'greatsword');
      assert.ok(close(CharacterStatusService.derived(c).meleeAtk, withGs.atk));
      assert.deepEqual(characterMods(c), withGs.mods, 'the Greatsword back: the same effects again');

      // rules are data: the pure check agrees, an unknown node is refused, another tree's node is not this tree's
      assert.equal(upgradeNode(c.passives!, 'no_such_node').ok, false);
      assert.equal(checkUpgrade(c.passives!, 'drifters_resolve', 'drifter'), 'inactiveTree');

      // a capstone (the design's Lv.50 node) on a Lv.23 character: 1 + 3 + 6 x 3 = 22 points open it, the 23rd buys it
      const early = createVanguardTestCharacter({ level: 23, weapon: 'greatsword' });
      reach(early, 'executioner');
      assert.equal(spentPoints(early.passives!), 22);
      put(early, 'executioner');
      assert.equal(availablePoints(early.passives!), 0);
      // Earthshatter Mastery has 3 ranks: both final nodes need all 3
      const quake = createVanguardTestCharacter({ level: 50, weapon: 'greatsword' });
      reach(quake, 'earthshatter_mastery');
      put(quake, 'earthshatter_mastery', 2);
      assert.equal(PassiveTreeService.upgrade(quake, 'titans_leap'), 'requires');
      assert.equal(PassiveTreeService.upgrade(quake, 'cataclysm'), 'requires');
      put(quake, 'earthshatter_mastery');
      put(quake, 'titans_leap');
      put(quake, 'cataclysm');

      // Battle Rhythm: flat ASPD - 12 + 5 = 17 with the Greatsword, 15 + 5 = 20 with the Sword & Shield
      const fast = createVanguardTestCharacter({ level: 50, weapon: 'greatsword' });
      reach(fast, 'battle_rhythm');
      put(fast, 'battle_rhythm', 5);
      assert.equal(CharacterStatusService.derived(fast).aspd, 17);
      holdTestWeapon(fast, 'sword_shield');
      assert.equal(CharacterStatusService.derived(fast).aspd, 20);
      // Fortified Shield: DEF / MDEF +5 % with the Sword & Shield only (its Mastery 3/5 adds no DEF)
      reach(fast, 'fortified_shield');
      put(fast, 'fortified_shield', 5);
      assert.ok(close(CharacterStatusService.derived(fast).def, 15 * 1.05) && close(CharacterStatusService.derived(fast).mdef, 6 * 1.05));
      holdTestWeapon(fast, 'greatsword');
      assert.ok(close(CharacterStatusService.derived(fast).def, 15));
    } finally {
      undo();
    }
  });
});

test('Vanguard passive reset: every optional point back, the root kept, the chain must be built again', () => {
  withoutStorage(() => {
    const c = createVanguardTestCharacter({ level: 30 });
    reach(c, 'grand_crescent');
    put(c, 'grand_crescent');
    reach(c, 'enhanced_defense');
    const spent = spentPoints(c.passives!);
    assert.equal(PassiveTreeService.resetOptional(c), spent - 1, 'all but the root refunded');
    assert.deepEqual(c.passives!.trees.vanguard!.ranks, { vanguard: 1 });
    assert.equal(availablePoints(c.passives!), 29);
    for (const id of ['focused_cleave', 'crescent_mastery', 'enhanced_defense', 'martial_proficiency']) assert.equal(PassiveTreeService.upgrade(c, id), 'requires', id);
    reach(c, 'heavy_cleave');
    put(c, 'heavy_cleave');
  });
});

test('Vanguard passive data: loading refunds ranks whose prerequisite is not met (old rules included), unknown nodes and overspending', () => {
  const level = 20;
  const base = createVanguardTestCharacter({ level }).passives!;
  const tampered: PassiveProgress = JSON.parse(JSON.stringify(base));
  tampered.trees.vanguard = { earned: 999, ranks: { vanguard: 1, greatsword_mastery: 9, executioner: 1, focused_cleave: 5, no_such: 3 } };
  const { progress, repaired } = sanitizePassiveProgress(tampered, level);
  assert.equal(progress.trees.vanguard!.earned, 20, 'points are what the level gives, never what the file says');
  assert.deepEqual(progress.trees.vanguard!.ranks, { vanguard: 1, greatsword_mastery: 5, focused_cleave: 5 }, 'rank cap, Executioner without its chain refunded, unknown node dropped');
  assert.ok(repaired.some((r) => r.includes('executioner (prerequisite)')) && repaired.some((r) => r.includes('earned')));
  // points spent under the old rules (Mastery 1, a branch node skipped) are refunded, with everything after them;
  // nodes that meet today's rule stay
  const old: PassiveProgress = JSON.parse(JSON.stringify(base));
  old.trees.vanguard = { earned: 20, ranks: { vanguard: 1, sword_shield_mastery: 1, shield_impact: 2, efficient_bash: 1, greatsword_mastery: 3, focused_cleave: 3, heavy_cleave: 2, crescent_mastery: 1, efficient_sweep: 4 } };
  const fixed = sanitizePassiveProgress(old, level);
  assert.deepEqual(fixed.progress.trees.vanguard!.ranks, { vanguard: 1, sword_shield_mastery: 1, greatsword_mastery: 3, focused_cleave: 3, heavy_cleave: 2, crescent_mastery: 1 });
  for (const id of ['shield_impact', 'efficient_bash', 'efficient_sweep']) assert.ok(fixed.repaired.includes(`vanguard.${id} (prerequisite)`), id);
  assert.equal(availablePoints(fixed.progress), 20 - 11, 'the refunded points are free to spend again');
  assert.equal(checkUpgrade(fixed.progress, 'shield_impact'), 'requires', 'the Mastery at 3 first');
  // a chain listed out of order is still followed to its end
  const tail: PassiveProgress = JSON.parse(JSON.stringify(base));
  tail.trees.vanguard = { earned: 20, ranks: { vanguard: 1, armor_breaker: 1, efficient_strike: 3, heavy_cleave: 3, focused_cleave: 3 } };
  assert.deepEqual(sanitizePassiveProgress(tail, level).progress.trees.vanguard!.ranks, { vanguard: 1 }, 'no Mastery: the whole branch is refunded');
  // more spent than earned is still reset (the root kept)
  const over: PassiveProgress = JSON.parse(JSON.stringify(base));
  over.trees.vanguard = { earned: 20, ranks: { vanguard: 1, greatsword_mastery: 5, focused_cleave: 5, heavy_cleave: 5, efficient_strike: 5, armor_breaker: 5 } };
  assert.deepEqual(sanitizePassiveProgress(over, level).progress.trees.vanguard!.ranks, { vanguard: 1 });
  // a clean one is unchanged; a Drifter never gets a Vanguard tree; the Drifter tree still refunds an orphan rank
  assert.deepEqual(sanitizePassiveProgress(JSON.parse(JSON.stringify(base)), level).progress, base);
  assert.deepEqual(Object.keys(sanitizePassiveProgress(null, 5).progress.trees), ['drifter']);
  const drifter = sanitizePassiveProgress({ activeTree: 'drifter', rewardedLevel: 5, trees: { drifter: { earned: 5, ranks: { drifters_resolve: 1, precision: 1 } } } }, 5).progress;
  assert.deepEqual(drifter.trees.drifter!.ranks, { drifters_resolve: 1 }, 'Drifter: Precision without Combat Training is refunded, as before');
  assert.deepEqual(passiveDerivedBonus(base, { weapon: 'greatsword' }), { flat: {}, maxHpPercent: 0 });
  assert.deepEqual(passiveMods(base, { weapon: 'greatsword' }), {});
});

test('Vanguard passives survive Save / Load exactly, and the rule still applies after loading', () => {
  withoutStorage(() => {
    const c = createVanguardTestCharacter({ level: 25 });
    reach(c, 'armor_breaker');
    put(c, 'armor_breaker', 2);
    reach(c, 'enhanced_fury');
    const loaded = saveAndLoad(c);
    assert.deepEqual(loaded.passives, c.passives);
    assert.equal(availablePoints(loaded.passives!), availablePoints(c.passives!));
    assert.equal(PassiveTreeService.upgrade(loaded, 'execution_mastery'), 'requires', 'Armor Breaker 2/5');
    put(loaded, 'armor_breaker');
    put(loaded, 'execution_mastery');
  });
});

test('Passive Tree window layout: 64 nodes on a 19 x 7 grid, none overlapping, the root on the panel\'s middle; sides as in the concept', () => {
  assert.deepEqual(VANGUARD_TREE_GRID, { columns: 19, rows: 7 });
  const cells = new Set<string>();
  const [px, py, pw, ph] = TREE_UI.treePanel;
  // (the tree is larger than the panel and is zoomed / panned: tests/passiveTreeView.test.ts)
  for (const n of VANGUARD_TREE.nodes) {
    assert.ok(n.grid, n.id);
    const { col, row } = n.grid!;
    assert.ok(col >= 0 && col < 19 && row >= 0 && row < 7, `${n.id} in the grid`);
    assert.ok(!cells.has(`${col},${row}`), `${n.id}: its own cell`);
    cells.add(`${col},${row}`);
    const p = nodePlacement(n);
    assert.deepEqual([p.size, p.x, p.y], [TREE_GRID.size, gridCenter(n.grid!).x, gridCenter(n.grid!).y]);
  }
  assert.ok(TREE_GRID.pitchX > TREE_GRID.size && TREE_GRID.pitchY > TREE_GRID.size, 'frames never touch');
  assert.deepEqual(gridCenter(VANGUARD_TREE.nodes.find((n) => n.id === 'vanguard')!.grid!), { x: px + Math.floor(pw / 2), y: py + Math.floor(ph / 2) }, 'the root on the middle of the panel');
  const col = (id: string): number => VANGUARD_TREE.nodes.find((n) => n.id === id)!.grid!.col;
  const row = (id: string): number => VANGUARD_TREE.nodes.find((n) => n.id === id)!.grid!.row;
  const centre = col('vanguard');
  assert.equal(centre, 9, 'the root in the middle column');
  for (const n of VANGUARD_TREE.nodes) {
    if (n.weapon === 'greatsword') assert.ok(n.grid!.col < centre, `${n.id}: Greatsword on the left`);
    if (n.weapon === 'sword_shield') assert.ok(n.grid!.col > centre, `${n.id}: Sword & Shield on the right (Retaliation with it)`);
    if (n.group === 'martial_mastery') assert.ok(Math.abs(n.grid!.col - centre) <= 1 && n.grid!.row < row('vanguard'), `${n.id}: basic attack above the root, centre`);
    if (n.group === 'war_cry' || n.group === 'iron_will') assert.ok(Math.abs(n.grid!.col - centre) <= 1 && n.grid!.row > row('vanguard'), `${n.id}: buffs in the lower centre`);
  }
  // every connector starts at a real node and is a 1-px line
  for (const n of VANGUARD_TREE.nodes) {
    const from = n.drawFrom ?? null;
    if (!from) continue;
    const parent = VANGUARD_TREE.nodes.find((m) => m.id === from);
    assert.ok(parent, `${n.id} drawn from ${from}`);
    for (const [x, y, w, h] of connectorRects(nodePlacement(parent!), nodePlacement(n))) {
      assert.ok(w >= 1 && h >= 1 && (w === 1 || h === 1), 'a 1-px line');
      assert.ok(Number.isInteger(x) && Number.isInteger(y));
    }
  }
  // the Drifter tree keeps its own placement
  assert.deepEqual(nodePlacement(DRIFTER_TREE.nodes[0]!), { x: 444, y: 110, size: 45, cut: 13 });
  // the Skill window: 8 skills in two columns - no taller than with 4 rows
  assert.deepEqual([skillListColumns(2), skillListColumns(4), skillListColumns(8)], [1, 1, 2]);
  const eight = skillWindowLayout(960, 480, 8);
  assert.equal(eight.rows.length, 8);
  assert.equal(eight.window[3], skillWindowLayout(960, 480, 4).window[3]);
  assert.ok(eight.window[3] <= 480, 'fits the desktop view');
  assert.ok(eight.rows[4]![0] > eight.rows[0]![0] && eight.rows[4]![1] === eight.rows[0]![1], 'the second column starts at the top');
  assert.deepEqual(skillWindowLayout(960, 480, 2), skillWindowLayout(960, 480, 2));
});

// ----------------------------------------------------------------------------------------------- skills

test('Vanguard skills: the exact Lv.1-5 tables, SP, weapons and areas of the design', () => {
  assert.deepEqual(skillsOfClass('vanguard'), ['cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave', 'war_cry', 'iron_will']);
  assert.deepEqual(skillsOfClass('drifter'), ['drifter_lv1', 'drifter_heal']);
  const table: Record<string, { weapon: string; sp: number; dmg: number[]; cd: number[]; shape: string; area: [number, number]; grown?: [number, number] }> = {
    cleaving_strike: { weapon: 'greatsword', sp: 8, dmg: [210, 280, 350, 425, 500], cd: [3, 2.75, 2.5, 2.25, 2], shape: 'single', area: [1, 1] },
    crescent_slash: { weapon: 'greatsword', sp: 12, dmg: [150, 200, 250, 300, 350], cd: [3.5, 3.25, 3, 2.75, 2.5], shape: 'front', area: [3, 1], grown: [3, 2] },
    earthshatter: { weapon: 'greatsword', sp: 18, dmg: [200, 260, 320, 385, 450], cd: [5, 4.6, 4.2, 3.8, 3.5], shape: 'leap', area: [3, 3], grown: [5, 5] },
    shield_bash: { weapon: 'sword_shield', sp: 7, dmg: [190, 235, 280, 330, 380], cd: [3, 2.75, 2.5, 2.25, 2], shape: 'single', area: [1, 1] },
    sword_tempest: { weapon: 'sword_shield', sp: 10, dmg: [130, 165, 200, 235, 270], cd: [3, 2.75, 2.5, 2.25, 2], shape: 'front', area: [3, 1], grown: [3, 2] },
    shield_shockwave: { weapon: 'sword_shield', sp: 14, dmg: [150, 190, 230, 270, 310], cd: [4.5, 4.1, 3.7, 3.3, 3], shape: 'around', area: [3, 3], grown: [5, 5] },
  };
  assert.equal(WEAPON_SKILLS.length, 6);
  for (const def of WEAPON_SKILLS) {
    const row = table[def.id]!;
    assert.deepEqual([def.weapon, def.spCost, def.shape, def.clip], [row.weapon, row.sp, row.shape, def.id], def.id);
    for (let level = 1; level <= 5; level++) {
      assert.equal(weaponSkillDamagePercent(def, level, undefined), row.dmg[level - 1], `${def.id} Lv.${level} damage`);
      assert.equal(skillCooldownMs(def, level), Math.round(row.cd[level - 1]! * 1000), `${def.id} Lv.${level} cooldown`);
      // skill level never changes area, range or SP
      assert.deepEqual([skillArea(def).across, skillArea(def).deep, skillSpCost(def)], [...row.area, row.sp]);
    }
    assert.equal(weaponSkillDamagePercent(def, 0, undefined), row.dmg[0], 'levels are clamped 1..5');
    assert.equal(weaponSkillDamagePercent(def, 9, undefined), row.dmg[4]);
    // the final node enlarges the area; nothing else does
    const grown = skillArea(def, { [skillModKey(def.id, 'aoeUpgrade')]: 1 });
    assert.deepEqual([grown.across, grown.deep], row.grown ?? row.area, `${def.id} with its final node`);
    assert.ok(skillWeaponOk(def, def.weapon) && !skillWeaponOk(def, null) && !skillWeaponOk(def, def.weapon === 'greatsword' ? 'sword_shield' : 'greatsword') && !skillWeaponOk(def, 'dagger'));
    assert.equal(SKILL_DEFINITIONS[def.id].scrollItemId, `tome_${def.id}`, 'its skill tome teaches it');
    assert.ok(VANGUARD_CLIPS[def.clip].impactFrame, 'its clip has an approved impact frame');
  }
  // buffs: 15 SP, 120 s, 30 s cooldown; either weapon (or none)
  const war = VANGUARD_SKILL_DEFINITIONS.war_cry;
  const iron = VANGUARD_SKILL_DEFINITIONS.iron_will;
  assert.ok(war.kind === 'buff' && iron.kind === 'buff');
  if (war.kind === 'buff' && iron.kind === 'buff') {
    assert.deepEqual([1, 2, 3, 4, 5].map((l) => buffEffectPercent(war, l)), [5, 10, 15, 20, 25]);
    assert.deepEqual([1, 2, 3, 4, 5].map((l) => buffEffectPercent(iron, l)), [10, 15, 20, 25, 30]);
    for (const b of [war, iron]) {
      assert.deepEqual([skillSpCost(b), buffDurationMs(b), skillCooldownMs(b, 1), skillCooldownMs(b, 5)], [15, 120_000, 30_000, 30_000]);
      for (const w of ['greatsword', 'sword_shield', null] as const) assert.ok(skillWeaponOk(b, w));
    }
  }
  // cast range: Earthshatter 3 tiles (4 with Titan's Leap - the area stays 3x3); a front band reaches 0.5 + its depth
  const quake = VANGUARD_SKILL_DEFINITIONS.earthshatter as WeaponSkillDefinition;
  const titan = { [skillModKey('earthshatter', 'castRange')]: 1 };
  assert.deepEqual([skillCastRange(quake), skillCastRange(quake, titan), skillArea(quake, titan).across], [3, 4, 3], 'range alone never grows the area');
  const cata = { [skillModKey('earthshatter', 'aoeUpgrade')]: 1 };
  assert.deepEqual([skillCastRange(quake, cata), skillArea(quake, cata).across], [3, 5], 'area alone never grows the range');
  assert.deepEqual([skillCastRange(SKILL_DEFINITIONS.crescent_slash), skillCastRange(SKILL_DEFINITIONS.crescent_slash, { [skillModKey('crescent_slash', 'aoeUpgrade')]: 1 })], [1.5, 2.5]);
  assert.equal(skillCastRange(SKILL_DEFINITIONS.cleaving_strike), undefined, 'single target: delivered in weapon reach');
  assert.equal(skillCastRange(SKILL_DEFINITIONS.drifter_lv1), undefined);
});

test('Vanguard skills at Lv.5 with their branch full: the design\'s build table (page 8)', () => {
  const at = (id: string, hit = 1): number => weaponSkillDamagePercent(VANGUARD_SKILL_DEFINITIONS[id as 'cleaving_strike'] as WeaponSkillDefinition, 5, fullMods(id), hit);
  const sp = (id: string): number => skillSpCost(SKILL_DEFINITIONS[id as SkillId], fullMods(id));
  assert.ok(close(at('cleaving_strike'), 800));
  assert.ok(close(at('crescent_slash', 1), 525) && close(at('crescent_slash', 2), 560) && close(at('crescent_slash', 6), 560));
  assert.ok(close(at('earthshatter', 2), 652.5) && close(at('earthshatter', 3), 697.5), 'the crowd bonus needs 3');
  assert.ok(close(at('shield_bash'), 608));
  assert.ok(close(at('sword_tempest', 1), 405) && close(at('sword_tempest', 2), 432));
  assert.ok(close(at('shield_shockwave', 2), 465) && close(at('shield_shockwave', 3), 496));
  assert.deepEqual(['cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave'].map(sp), [6, 9, 13.5, 5.25, 7.5, 10.5], 'SP is not rounded (not decided in the design)');
  assert.deepEqual(['cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave'].map((id) => skillCooldownMs(SKILL_DEFINITIONS[id as SkillId], 5)), [2000, 2500, 3500, 2000, 2000, 3000]);
  assert.equal(skillIgnoreDefPercent(SKILL_DEFINITIONS.cleaving_strike, fullMods('cleaving_strike')), 10);
  assert.equal(skillIgnoreDefPercent(SKILL_DEFINITIONS.crescent_slash, fullMods('crescent_slash')), 0);
  // bonuses of one skill never reach another, and never the basic attack or the counter
  assert.ok(close(at('cleaving_strike'), 800) && close(weaponSkillDamagePercent(VANGUARD_SKILL_DEFINITIONS.crescent_slash as WeaponSkillDefinition, 5, fullMods('cleaving_strike')), 350));
  assert.equal(mod(fullMods('cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave'), MOD_KEYS.basicDamagePercent), 0);
  assert.equal(counterDamagePercent(fullMods('martial_mastery')), 100, 'Martial Mastery does not raise counters');
  // the modifier table is open: an unknown source adds a key and the rules read it (a future cooldown / hit count modifier)
  const future = combineMods(fullMods('cleaving_strike'), { [skillModKey('cleaving_strike', 'cooldownPercent')]: -10, [skillModKey('cleaving_strike', 'damagePercent')]: 5 });
  assert.equal(skillCooldownMs(SKILL_DEFINITIONS.cleaving_strike, 5, future), 1800);
  assert.ok(close(weaponSkillDamagePercent(VANGUARD_SKILL_DEFINITIONS.cleaving_strike as WeaponSkillDefinition, 5, future), 500 * 1.65));
});

test('skill levels: 1 until set, 1..5 only, kept in the save data; nothing unlocks a Vanguard skill for a normal character', () => {
  withoutStorage(() => {
    const c = createVanguardTestCharacter({ skillLevel: { cleaving_strike: 5, war_cry: 3 } });
    assert.deepEqual(VANGUARD_SKILLS.map((id) => SkillService.level(c, id)), [5, 1, 1, 1, 1, 1, 3, 1]);
    assert.deepEqual(c.skills!.levels, { cleaving_strike: 5, war_cry: 3 }, 'level 1 is not stored');
    for (const bad of [0, 6, 2.5, Number.NaN]) assert.equal(SkillService.setLevel(c, 'earthshatter', bad), false, String(bad));
    assert.equal(SkillService.setLevel(c, 'earthshatter', 4), true);
    assert.equal(SkillService.setLevel(c, 'earthshatter', 1), true);
    assert.equal(c.skills!.levels!.earthshatter, undefined);
    const all = createVanguardTestCharacter({ skillLevel: 5 });
    assert.ok(VANGUARD_SKILLS.every((id) => SkillService.level(all, id) === 5 && SkillService.isLearned(all, id)));
  });
  // no item teaches a Vanguard skill; the only Vanguard weapons are the two starter items of the class change
  assert.deepEqual([...ITEM_CATALOG.values()].filter((d) => d.weaponType === 'greatsword' || d.weaponType === 'sword_shield').map((d) => d.id), ['vanguard_wood_sword_shield', 'vanguard_iron_greatsword']);
  for (const def of ITEM_CATALOG.values()) {
    assert.ok(!def.teaches || !(VANGUARD_SKILLS as readonly string[]).includes(def.teaches), `${def.id}: no Vanguard skill scroll exists`);
  }
  // character creation still offers the Drifter only
  assert.ok(allStarterAppearances().every((a) => a.outfitId === 'drifter'));
  assert.deepEqual(Object.keys(STARTER_HAIRSTYLE_IDS), ['male', 'female']);
});

// ----------------------------------------------------------------------------------------------- areas

test('skill areas in tiles: front bands by facing, squares around a tile; a monster is hit when it stands inside', () => {
  assert.deepEqual(FACING_STEP, { SE: { x: 1, y: 0 }, SW: { x: 0, y: 1 }, NE: { x: 0, y: -1 }, NW: { x: -1, y: 0 } });
  const me = { x: 10, y: 10 };
  assert.deepEqual(frontBand(me, 'SE', 3, 1), [{ x: 11, y: 9 }, { x: 11, y: 10 }, { x: 11, y: 11 }]);
  assert.deepEqual(frontBand(me, 'NW', 3, 1).map((t) => t.x), [9, 9, 9]);
  assert.deepEqual(frontBand(me, 'SW', 3, 1).map((t) => t.y), [11, 11, 11]);
  assert.deepEqual(frontBand(me, 'NE', 3, 1).map((t) => t.y), [9, 9, 9]);
  for (const f of ['SE', 'SW', 'NE', 'NW'] as const) {
    assert.equal(frontBand(me, f, 3, 1).length, 3);
    assert.equal(frontBand(me, f, 3, 2).length, 6, 'Grand Crescent / Grand Tempest: 3 x 2');
    assert.ok(!inFootprint(frontBand(me, f, 3, 2), { x: 10.5, y: 10.5 }), 'never the caster\'s own tile');
  }
  assert.equal(squareAround(me, 3).length, 9);
  assert.equal(squareAround(me, 5).length, 25, 'Cataclysm / Grand Shockwave: 5 x 5');
  assert.ok(inFootprint(squareAround(me, 3), { x: 11.9, y: 9.1 }) && !inFootprint(squareAround(me, 3), { x: 12.1, y: 10.5 }));
  assert.ok(inFootprint(squareAround(me, 5), { x: 12.1, y: 8.0 }) && !inFootprint(squareAround(me, 5), { x: 13.0, y: 10.5 }));
  const mobs = [{ id: 'a', position: { x: 11.5, y: 10.5 } }, { id: 'b', position: { x: 12.5, y: 10.5 } }, { id: 'c', position: { x: 9.5, y: 10.5 } }];
  assert.deepEqual(targetsIn(frontBand(me, 'SE', 3, 1), mobs).map((m) => m.id), ['a']);
  assert.deepEqual(targetsIn(frontBand(me, 'SE', 3, 2), mobs).map((m) => m.id), ['a', 'b']);
  assert.deepEqual(targetsIn(squareAround(me, 3), mobs).map((m) => m.id), ['a', 'c']);
  assert.deepEqual([tileAt({ x: 4.99, y: 7.01 }), tileCentre({ x: 4, y: 7 })], [{ x: 4, y: 7 }, { x: 4.5, y: 7.5 }]);
  // measured from where the caster really stands (what the effect shows): 0.5 + depth ahead, half the width to each side
  const p = { x: 10.5, y: 10.5 };
  assert.ok(inFrontBand(p, 'SE', 3, 1, { x: 11.9, y: 10.5 }) && !inFrontBand(p, 'SE', 3, 1, { x: 12.1, y: 10.5 }), '1.5 tiles ahead');
  assert.ok(inFrontBand(p, 'SE', 3, 2, { x: 12.9, y: 10.5 }) && !inFrontBand(p, 'SE', 3, 2, { x: 13.1, y: 10.5 }), '2.5 with the enlarged band');
  assert.ok(inFrontBand(p, 'SE', 3, 1, { x: 11.5, y: 11.9 }) && !inFrontBand(p, 'SE', 3, 1, { x: 11.5, y: 12.1 }), '1.5 tiles to each side');
  assert.ok(!inFrontBand(p, 'SE', 3, 2, { x: 10.2, y: 10.5 }) && !inFrontBand(p, 'SE', 3, 2, { x: 10.5, y: 11.5 }), 'nothing behind or exactly beside');
  assert.ok(inFrontBand(p, 'NW', 3, 1, { x: 9.2, y: 10.5 }) && inFrontBand(p, 'SW', 3, 1, { x: 10.5, y: 11.7 }) && inFrontBand(p, 'NE', 3, 1, { x: 10.5, y: 9.3 }));
  assert.ok(inSquare(p, 3, { x: 12.0, y: 9.0 }) && !inSquare(p, 3, { x: 12.1, y: 10.5 }) && inSquare(p, 5, { x: 13.0, y: 8.0 }) && !inSquare(p, 5, { x: 13.1, y: 10.5 }));
  // VFX follow the footprint: 3 -> 5 tiles is x 5/3; the band's depth doubles, its width stays
  assert.deepEqual(footprintScale({ across: 3, deep: 3 }, { across: 5, deep: 5 }), { across: 5 / 3, deep: 5 / 3 });
  assert.deepEqual(footprintScale({ across: 3, deep: 1 }, { across: 3, deep: 2 }), { across: 1, deep: 2 });
});

test('Earthshatter\'s leap: within cast range, never through or into collision; range from Titan\'s Leap', () => {
  const free = (): boolean => true;
  const from = { x: 10.5, y: 10.5 };
  assert.deepEqual(leapTo(from, { x: 13, y: 10 }, 3, free), { ok: true, landing: { x: 13.5, y: 10.5 }, tile: { x: 13, y: 10 } });
  assert.deepEqual(leapTo(from, { x: 14, y: 10 }, 3, free), { ok: false, problem: 'outOfRange' });
  assert.equal(leapTo(from, { x: 14, y: 10 }, 4, free).ok, true, 'Titan\'s Leap: 4 tiles');
  assert.equal(leapTo(from, { x: 12, y: 12 }, 3, free).ok, true, 'diagonal 2.83 tiles');
  assert.deepEqual(leapTo(from, { x: 13, y: 13 }, 4, free), { ok: false, problem: 'outOfRange' }, 'diagonal 4.24 tiles');
  // a wall across the way (x 12..12.4): blocked - even though the landing tile itself is free
  const wall = (p: { x: number; y: number }): boolean => !(p.x >= 12 && p.x <= 12.4);
  assert.deepEqual(leapTo(from, { x: 13, y: 10 }, 3, wall), { ok: false, problem: 'blocked' });
  assert.equal(leapTo(from, { x: 11, y: 10 }, 3, wall).ok, true, 'this side of the wall is fine');
  // a blocked landing tile
  assert.deepEqual(leapTo(from, { x: 12, y: 10 }, 3, (p) => !(p.x >= 12 && p.x < 13)), { ok: false, problem: 'blocked' });
  // the VFX grows with the area only: range never changes it
  const three = vanguardSkillVfx('earthshatter', { gender: 'male', facing: 'SE', area: { across: 3, deep: 3 } })!;
  const five = vanguardSkillVfx('earthshatter', { gender: 'male', facing: 'SE', area: { across: 5, deep: 5 } })!;
  assert.deepEqual(three.parts.map((p) => p.scale), [1, 1]);
  assert.deepEqual(five.parts.map((p) => p.scale), [5 / 3, 5 / 3], 'Cataclysm: the approved effect x 5/3 about its anchor');
  assert.deepEqual(five.parts.map((p) => [p.originX, p.originY, p.offsetX, p.offsetY]), three.parts.map((p) => [p.originX, p.originY, p.offsetX, p.offsetY]), 'same anchor: the landing point');
  // Sword Tempest and Shield Shockwave switch to their own approved larger sheets (no scaling); Crescent Slash draws its trail on both rows
  assert.deepEqual(vanguardSkillVfx('sword_tempest', { gender: 'male', facing: 'SE', area: { across: 3, deep: 1 } })!.parts.map((p) => [p.texture, p.scale]), [['vfx.vanguard.sword_tempest.3x1', 1]]);
  assert.deepEqual(vanguardSkillVfx('sword_tempest', { gender: 'male', facing: 'SE', area: { across: 3, deep: 2 } })!.parts.map((p) => [p.texture, p.scale]), [['vfx.vanguard.sword_tempest.3x2', 1]]);
  assert.deepEqual(vanguardSkillVfx('shield_shockwave', { gender: 'female', facing: 'NW', area: { across: 5, deep: 5 } })!.parts.map((p) => [p.texture, p.scale]), [['vfx.vanguard.shield_shockwave.5x5.behind', 1], ['vfx.vanguard.shield_shockwave.5x5.front', 1]]);
  assert.deepEqual(vanguardSkillVfx('crescent_slash', { gender: 'male', facing: 'SE', area: { across: 3, deep: 2 } })!.parts.map((p) => [p.tilesForward, p.scale]), [[0, 1], [1, 1]]);
  assert.equal(vanguardSkillVfx('crescent_slash', { gender: 'male', facing: 'SE', area: { across: 3, deep: 1 } })!.parts.length, 1);
});

// ----------------------------------------------------------------------------------------------- buffs, counter

test('War Cry and Iron Will: timed, never stacked with themselves, side by side, kept through weapon switches', () => {
  let buffs = applyBuff([], 'war_cry', 25, 120_000);
  buffs = applyBuff(buffs, 'war_cry', 37.5, 180_000);
  assert.deepEqual(buffs, [{ id: 'war_cry', effectPercent: 37.5, durationMs: 180_000, remainingMs: 180_000 }], 'the same buff again replaces it');
  buffs = applyBuff(buffs, 'iron_will', 30, 120_000);
  assert.deepEqual(buffDerivedBonus(buffs), { flat: {}, maxHpPercent: 0, percent: { meleeAtk: 37.5, def: 30, mdef: 30 } }, 'both at once');
  let step = tickBuffs(buffs, 119_999);
  assert.deepEqual([step.buffs.length, step.expired], [2, []]);
  step = tickBuffs(step.buffs, 1);
  assert.deepEqual([step.buffs.map((b) => b.id), step.expired], [['war_cry'], ['iron_will']]);
  step = tickBuffs(step.buffs, 1_000_000);
  assert.deepEqual([step.buffs, step.expired], [[], ['war_cry']], 'always ends');
  assert.deepEqual(tickBuffs(buffs, Number.NaN).buffs, buffs);
  assert.deepEqual(applyBuff([], 'war_cry', 25, 0), []);
  assert.ok(hasBuff(buffs, 'iron_will') && !hasBuff([], 'war_cry'));

  withoutStorage(() => {
    const undo = installVanguardFixtures();
    try {
      const c = createVanguardTestCharacter({ level: 50, weapon: 'greatsword', skillLevel: 5 });
      const events: string[] = [];
      const off = BuffService.onChange((who, change) => void (who === c && events.push(change.started ? `+${change.started}` : `-${(change.ended ?? []).join(',')}`)));
      try {
        const base = CharacterStatusService.derived(c);
        BuffService.apply(c, 'war_cry', 25, 120_000);
        assert.ok(close(CharacterStatusService.derived(c).meleeAtk, base.meleeAtk * 1.25), 'War Cry Lv.5: Melee ATK +25 %');
        assert.equal(CharacterStatusService.derived(c).def, base.def);
        BuffService.apply(c, 'iron_will', 30, 120_000);
        const both = CharacterStatusService.derived(c);
        assert.ok(close(both.def, base.def * 1.3) && close(both.mdef, base.mdef * 1.3) && close(both.meleeAtk, base.meleeAtk * 1.25));
        // percent sources add up: Greatsword Mastery 5 % + War Cry 25 % = +30 %
        put(c, 'vanguard');
        put(c, 'greatsword_mastery', 5);
        assert.ok(close(CharacterStatusService.derived(c).meleeAtk, 30 * 1.3));
        // switching weapons keeps both buffs (the Mastery follows the weapon)
        holdTestWeapon(c, 'sword_shield');
        assert.deepEqual(BuffService.active(c).map((b) => b.id), ['war_cry', 'iron_will']);
        assert.ok(close(CharacterStatusService.derived(c).meleeAtk, 30 * 1.25));
        // the same buff again: replaced, not doubled
        BuffService.apply(c, 'war_cry', 37.5, 180_000);
        assert.equal(BuffService.active(c).filter((b) => b.id === 'war_cry').length, 1);
        assert.ok(close(CharacterStatusService.derived(c).meleeAtk, 30 * 1.375));
        // time: Iron Will ends first and takes its bonus with it
        assert.deepEqual(BuffService.update(c, 120_000), ['iron_will']);
        assert.equal(CharacterStatusService.derived(c).def, 15);
        assert.deepEqual(BuffService.update(c, 60_000), ['war_cry']);
        assert.ok(close(CharacterStatusService.derived(c).meleeAtk, 30));
        assert.deepEqual(BuffService.update(c, 1000), []);
        assert.deepEqual(events, ['+war_cry', '+iron_will', '+war_cry', '-iron_will', '-war_cry']);
        // not part of a save: a loaded character starts without buffs
        BuffService.apply(c, 'war_cry', 25, 120_000);
        holdTestWeapon(c, null);
        assert.deepEqual(BuffService.active(saveAndLoad(c)), []);
        BuffService.clear(c);
      } finally {
        off();
      }
    } finally {
      undo();
    }
  });
});

test('buff auras: three layered pieces per aura with approved offsets for all 16 stances', () => {
  assert.deepEqual(AURA_IDS, ['war_cry', 'iron_will']);
  for (const id of AURA_IDS) {
    for (const gender of ['male', 'female'] as const) {
      for (const weapon of ['greatsword', 'sword_shield'] as const) {
        for (const facing of FACINGS) {
          const parts = auraParts(id, gender, weapon, facing);
          assert.deepEqual(parts.map((p) => [p.piece, p.layer]), [['bodyBehind', -2], ['ground', -1], ['bodyFront', 1]], 'behind everything, ground under the character, front over it');
          assert.deepEqual([parts[0]!.originX, parts[0]!.originY], [parts[2]!.originX, parts[2]!.originY], 'the two body pieces share the head-centre placement');
          for (const p of parts) assert.ok(Number.isFinite(p.originX) && Number.isFinite(p.originY) && p.texture.startsWith(`vfx.vanguard.${id}_aura.`));
        }
      }
    }
  }
  // the design stance (male Greatsword SE): body piece 2 px left / 1 px down of the character frame, ground piece 4 left / 5 down
  const ref = auraParts('war_cry', 'male', 'greatsword', 'SE');
  assert.deepEqual([ref[0]!.originX, ref[0]!.originY, ref[1]!.originX, ref[1]!.originY], [(32 + 2) / 64, (57 - 1) / 64, (32 + 4) / 64, (57 - 5) / 64]);
  // loops for as long as the buff runs
  for (const s of VANGUARD_VFX_SHEETS.filter((s) => s.key.includes('_aura.'))) assert.ok(s.animations.every((a) => a.loop && a.end - a.start === 7), s.key);
  assert.deepEqual(VANGUARD_VFX_SHEETS.filter((s) => s.key.includes('_aura.')).map((s) => s.animations[0]!.frameMs), [100, 100, 100, 125, 125, 125]);
});

test('Retaliation: Sword & Shield only, a real direct non-lethal hit, attacker within one tile, shared cooldown, the chance roll', () => {
  const full = fullMods('retaliation');
  const event: CounterEvent = { weapon: 'sword_shield', damage: 12, direct: true, lethal: false, fromCounter: false, player: { x: 10.5, y: 10.5 }, attacker: { x: 11.2, y: 11.4 }, attackerAlive: true, icdRemainingMs: 0 };
  assert.equal(counterAllowed(event, full), true);
  const refused: [string, Partial<CounterEvent>][] = [
    ['Greatsword', { weapon: 'greatsword' }], ['no weapon', { weapon: null }], ['a miss / zero damage', { damage: 0 }], ['damage over time', { direct: false }],
    ['the lethal hit', { lethal: true }], ['a counter', { fromCounter: true }], ['a dead attacker', { attackerAlive: false }], ['cooldown running', { icdRemainingMs: 1 }],
    ['two tiles away', { attacker: { x: 12.5, y: 10.5 } }],
  ];
  for (const [why, change] of refused) assert.equal(counterAllowed({ ...event, ...change }, full), false, why);
  assert.equal(counterAllowed(event, undefined), false, 'no ranks: 0 % - never');
  assert.deepEqual([tilesApart({ x: 10.5, y: 10.5 }, { x: 11.9, y: 9.1 }), tilesApart({ x: 10.5, y: 10.5 }, { x: 12, y: 10.5 }), RETALIATION.rangeTiles], [1, 2, 1], 'diagonal neighbours count');
  // 20 %: a roll below 0.2 counters, at 0.2 not; a refused hit never uses the roll
  assert.equal(rollCounter(event, full, () => 0.1999), true);
  assert.equal(rollCounter(event, full, () => 0.2), false);
  let rolls = 0;
  rollCounter({ ...event, lethal: true }, full, () => (rolls++, 0));
  assert.equal(rolls, 0);
  const oneRank = { [MOD_KEYS.counterChance]: 1 };
  assert.equal(rollCounter(event, oneRank, () => 0.0099), true);
  assert.equal(rollCounter(event, oneRank, () => 0.01), false);
  // Iron Fortress: incoming direct damage -5 % after DEF, never below 1
  assert.deepEqual([reduceIncomingDamage(100, full), reduceIncomingDamage(40, full), reduceIncomingDamage(1, full), reduceIncomingDamage(0, full), reduceIncomingDamage(100, undefined)], [95, 38, 1, 0, 100]);
});

// ----------------------------------------------------------------------------------------------- save / load, wiring

test('save / load: a Vanguard test character comes back as it was; Drifter saves are untouched', () => {
  withoutStorage(() => {
    const c = createVanguardTestCharacter({ gender: 'male', hairstyleId: 'long_middle_part', hairColorId: 'silver', level: 37, skillLevel: { earthshatter: 4, iron_will: 2 } });
    put(c, 'vanguard');
    put(c, 'weapon_training', 5);
    put(c, 'lasting_fury', 2);
    const loaded = saveAndLoad(c);
    assert.deepEqual([loaded.classId, loaded.appearance, loaded.status], [c.classId, c.appearance, c.status]);
    assert.deepEqual(loaded.passives, c.passives);
    assert.deepEqual(loaded.skills, c.skills);
    assert.deepEqual([availablePoints(loaded.passives!), spentPoints(loaded.passives!)], [29, 8]);
    assert.equal(CharacterStatusService.levelCap(loaded), 50);
    assert.deepEqual(CharacterStatusService.derived(loaded), CharacterStatusService.derived(c));
    assert.equal(heldWeaponType(loaded), null);
    // every Vanguard look is a valid save
    for (const v of VANGUARD_VARIANTS) {
      const look = createVanguardTestCharacter({ gender: v.gender, hairstyleId: v.hairstyleId, hairColorId: v.hairColorId === 'none' ? undefined : v.hairColorId });
      assert.deepEqual(saveAndLoad(look).appearance, look.appearance, v.key);
    }
  });
});

test('the test fixtures are isolated: nothing in the game imports them, their weapons never join the catalog', () => {
  const users: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.ts') && /from '[^']*dev\/VanguardFixture'|registerItemFixtures\(/.test(fs.readFileSync(p, 'utf8'))) users.push(path.relative(path.join(process.cwd(), 'src'), p).split(path.sep).join('/'));
    }
  };
  walk(path.join(process.cwd(), 'src'));
  assert.deepEqual(users.sort(), ['dev/VanguardFixture.ts', 'items/ItemCatalog.ts'], 'only the fixture itself and the lookup overlay');
  for (const def of VANGUARD_TEST_WEAPONS) {
    assert.deepEqual(itemProblems(def), [], def.id);
    assert.equal(itemDefinition(def.id), undefined, 'unknown until installed');
    assert.ok(!ITEM_CATALOG.has(def.id));
    assert.deepEqual([def.bonuses, def.additionalStats], [{ physicalAtk: 0, magicAtk: 0 }, {}], 'bare: no stats of its own');
  }
  const undo = installVanguardFixtures();
  assert.deepEqual(VANGUARD_TEST_WEAPONS.map((d) => itemDefinition(d.id)?.weaponType), ['greatsword', 'sword_shield']);
  undo();
  assert.equal(itemDefinition(VANGUARD_TEST_WEAPONS[0]!.id), undefined, 'gone again');
  // no scroll, no weapon item, no debug command came with it; the game never uses the fixture (the real class
  // change is classes/ClassChange, offered by the Vanguard Instructor - tests/classChange.test.ts)
  for (const file of ['src/scenes/GameScene.ts', 'src/scenes/GameUIScene.ts', 'src/scenes/CharacterCreationScene.ts', 'src/main.ts', 'src/classes/ClassChange.ts']) assert.doesNotMatch(read(file), /VanguardFixture|createVanguardTestCharacter/, file);
  // the creation screen may preview the Vanguard outfit (TRIAL_OUTFIT_IDS), but a new character is always a Drifter
  assert.doesNotMatch(read('src/data/StarterCharacters.ts'), /VanguardFixture|createVanguardTestCharacter/);
  assert.match(read('src/data/StarterCharacters.ts'), /export const STARTER_CLASS_ID = 'drifter';\s*export const STARTER_OUTFIT_ID = 'drifter';/);
});

test('wiring: skills swing through the animation lock on the combat clock; buffs, counters and auras are where the rules say', () => {
  const combat = read('src/combat/CombatSystem.ts');
  const swing = combat.slice(combat.indexOf('private startSkillSwing('), combat.indexOf('private updateLeap('));
  const order = ['const lockMs = vanguardClipMs(def.clip);', 'const impactMs = vanguardImpactMs(def.clip);', 'this.attackLock.lock(lockMs);', 'this.player.hold(true);', "this.player.actions.play('attack', facing, 1, def.clip);", 'at: this.elapsed + impactMs, skill:'].map((s) => swing.indexOf(s));
  assert.ok(order.every((x) => x >= 0) && order.every((x, k) => k === 0 || x > order[k - 1]!), `order ${order}`);
  assert.match(swing, /this\.pendingFx\.push\(\{ at: this\.elapsed \+ vfx\.delayMs, run: \(\) => void this\.vanguardVfx\?\.play\(vfx, facing, 1\) \}\);/, 'the effect on its approved frame, same clock');
  assert.match(swing, /this\.leap = \{ from: this\.player\.getTilePosition\(\), to: landing, startAt: .*?, endAt: this\.elapsed \+ impactMs \};/, 'landed exactly on the impact frame');
  // nothing is paid before the swing starts; an invalid cast is refused first
  const queue = combat.slice(combat.indexOf('private processQueuedCast('), combat.indexOf('private startSkillSwing('));
  assert.ok(queue.indexOf('if (!q.activate()) return;') > queue.indexOf('leapTo(me, q.tile'), 'range / path checked before paying');
  assert.match(queue, /if \(!q \|\| this\.attackLock\.locked \|\| this\.actionLocked\) return;/, 'never cuts a swing or a cast');
  const cast = combat.slice(combat.indexOf('castWeaponSkill('), combat.indexOf('getQueuedCast('));
  assert.match(cast, /if \(def\.weapon !== this\.weapon\(\)\) return 'wrongWeapon';/);
  assert.match(cast, /const jump = leapTo\(this\.player\.getTilePosition\(\), tile, skillCastRange\(def, this\.mods\(\)\) \?\? 0, this\.canStandAt\);\s*if \(!jump\.ok\) return jump\.problem;/);
  assert.doesNotMatch(cast, /activate\(\)/, 'asking never pays');
  // areas: the tiles fixed when the swing started (the previewed ones), hit on the impact frame
  const hit = combat.slice(combat.indexOf('private resolveSkillHit('), combat.indexOf('private strike('));
  assert.match(hit, /\} else targets = targetsIn\(tiles, alive\);/);
  assert.doesNotMatch(hit, /inFrontBand|inSquare|skillArea/, 'no second area calculation');
  assert.match(hit, /const percent = weaponSkillDamagePercent\(def, level, mods, targets\.length\);/, 'the crowd bonus by how many it hits');
  // the counter: after the hit took HP and did not kill; its own damage; never inside another swing
  const monsterHit = combat.slice(combat.indexOf('private resolveMonsterHit('), combat.indexOf('private flashPlayer('));
  assert.ok(monsterHit.indexOf('this.tryCounter(monster, taken);') > monsterHit.indexOf('this.defeat();'));
  assert.match(monsterHit, /const taken = reduceIncomingDamage\(result\.damage, this\.mods\(\)\);/);
  const counter = combat.slice(combat.indexOf('private tryCounter('), combat.indexOf('private resolveCounterHit('));
  assert.match(counter, /if \(this\.attackLock\.locked \|\| this\.actionLocked \|\| this\.leap\) \{\s*this\.resolveCounterHit\(monster\);\s*return;/, 'no clip while another plays');
  assert.match(counter, /this\.counterReadyAt = this\.elapsed \+ counterIcdMs\(mods\);/);
  assert.match(combat, /counterDamagePercent\(this\.mods\(\)\)/);
  // basic attacks only get the basic-attack passives
  assert.match(combat, /const mods = h\.attack\.id === 'basic' \? this\.mods\(\) : null;/);
  // buffs tick on the combat clock; death / respawn drop a queued skill, a leap and the effects
  assert.match(combat, /if \(BuffService\.update\(this\.character, deltaMs\)\.length\) CharacterStatusService\.refresh\(this\.character\);/);
  assert.match(combat, /this\.pendingFx = \[\];\s*this\.queuedCast = null;\s*this\.queuedBuff = null;\s*this\.leap = null;\s*this\.vanguardVfx\?\.clear\(\);/);

  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /loadVanguardCombatAssets\(this, spriteId, PLAYER_ART_OWNER\)\.then\(\(set\) => \(this\.vanguardSet = set\)\)/);
  assert.match(scene, /this\.playerCombat = this\.combatSet \? new PlayerCombatAnimator\(view, this\.combatSet\) : vanguardAnimator;/);
  assert.match(scene, /this\.combat\.canStandAt = \(p\) => this\.map\.isAreaFree\(/);
  assert.match(scene, /if \(change\.started\) this\.auras\.play\(change\.started\);\s*this\.auras\.sync\(BuffService\.active\(this\.character\)\.map\(\(b\) => b\.id\)\);/);
  assert.match(scene, /return this\.combat\.castWeaponSkill\(def, SkillService\.level\(this\.character, id\), aim, \(\) => this\.activateSkill\(id\)\);/, 'manual and Auto Combat share it');
  assert.match(scene, /if \(def\.kind === 'weapon' && !skillWeaponOk\(def, heldWeaponType\(this\.character\)\)\) \{\s*notify\('notifications\.wrongWeapon'/);
  assert.match(scene, /if \(!this\.skillReady\(id\) \|\| !this\.combat\.spendSp\(skillSpCost\(def, mods\)\)\) return false;/);
  const layer = read('src/combat/vfx/BuffAuraLayer.ts');
  assert.match(layer, /play\(id: string\): void \{\s*if \(!isAuraId\(id\)\) return;\s*this\.stop\(id\);\s*this\.start\(id\);/, 'never doubled: a recast replaces the one showing');
  assert.match(layer, /for \(const id of \[\.\.\.this\.running\.keys\(\)\]\) if \(!active\.includes\(id\)\) this\.stop\(id\);/, 'removed when the buff ends');
  assert.match(layer, /\.setDepth\(body\.depth \+ r\.parts\[i\]!\.layer \* 0\.1\)/, 'behind / ground under the character, front over it');
  const vfx = read('src/combat/vfx/VanguardVfxLayer.ts');
  assert.match(vfx, /const scale = Math\.abs\(body\.scaleX\) \* part\.scale;/, 'only the effect is scaled, at the character\'s own scale');
  assert.doesNotMatch(vfx, /setInteractive|body\.setScale/);
  // texts
  initLanguage({ getItem: () => null, setItem: () => undefined });
  setLanguage('en');
  assert.deepEqual(VANGUARD_SKILLS.map((id) => labels.skillName(id)), ['Cleaving Strike', 'Crescent Slash', 'Earthshatter', 'Shield Bash', 'Sword Tempest', 'Shield Shockwave', 'War Cry', 'Iron Will']);
  assert.equal(t('itemInfo.weaponTypes.sword_shield'), 'Sword & Shield');
  setLanguage('th');
});
