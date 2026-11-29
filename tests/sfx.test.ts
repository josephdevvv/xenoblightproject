import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  ATTACK_SKILL_SFX,
  BASIC_ATTACK_SFX,
  CAST_SFX,
  distanceGain,
  HEAL_SFX,
  HIT_REACTION_SFX,
  isSfxId,
  MONSTER_SFX,
  monsterAttackAlign,
  monsterImpactDelayMs,
  monsterSfx,
  NPC_FRAME_SFX,
  npcFrameSfx,
  PARTY_BUFF_SFX,
  SFX_ASSETS,
  SFX_DISTANCE,
  SFX_IDS,
  SFX_MAX_BOOST,
  SFX_MAX_TOTAL_VOICES,
  SFX_TARGET_PEAK,
  sfxBaseGain,
  sfxCue,
  sfxLimit,
  SfxVoices,
  WEAPON_SKILL_SFX,
  type SfxId,
} from '../src/audio/SfxRules';
import { VANGUARD_CAST_CLIP_IDS, VANGUARD_CASTS, VANGUARD_CLIPS, vanguardCastFrameMs, vanguardImpactMs } from '../src/characters/combat/VanguardCombatArt';
import { PLAYER_ATTACKS } from '../src/combat/PlayerAttacks';
import { WEAPON_ATTACK_CLIPS } from '../src/combat/WeaponAttackClip';
import { MONSTER_DEFINITIONS } from '../src/monsters/MonsterDefinition';
import { MONSTER_ART } from '../src/monsters/art/MonsterArt';
import { IdleCycle } from '../src/npcs/IdleCycle';
import { NPC_DEFINITIONS } from '../src/npcs/NpcDefinition';
import { SKILL_DEFINITIONS } from '../src/skills/SkillDefinitions';
import { VANGUARD_SKILLS } from '../src/skills/VanguardSkillData';
import { readPng } from './helpers/png';

const root = process.cwd();
const read = (file: string): string => fs.readFileSync(path.join(root, file), 'utf8');
const sha = (file: string): string => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
/** The sounds made for the game (ElevenLabs, OGG) - the rest are the supplied MP3 files. */
const GENERATED_IDS = SFX_IDS.filter((id) => SFX_ASSETS[id].file.endsWith('.ogg'));
const SUPPLIED_IDS = SFX_IDS.filter((id) => !GENERATED_IDS.includes(id));

test('sound assets: every supplied file imported unchanged under an English id; the sources are kept', () => {
  const sourceDir = path.join(root, 'art-source/audio/sfx/source');
  const supplied = fs.readdirSync(sourceDir).filter((f) => f.endsWith('.mp3'));
  // (the request counts 29; the pack and the request's own list hold 30 - all of them are in)
  assert.equal(supplied.length, 30);
  assert.equal(SUPPLIED_IDS.length, 30);
  assert.equal(SFX_IDS.length, 30 + GENERATED_IDS.length);
  assert.deepEqual(Object.keys(SFX_ASSETS).sort(), [...SFX_IDS].sort());
  const usedSources = new Set<string>();
  for (const id of SUPPLIED_IDS) {
    assert.match(id, /^[a-z0-9_]+$/, 'an English id');
    const a = SFX_ASSETS[id];
    assert.equal(a.file, `assets/audio/sfx/${id}.mp3`);
    const shipped = path.join(root, 'public', a.file);
    const source = path.join(sourceDir, a.source);
    assert.ok(fs.existsSync(source), `${id}: source ${a.source}`);
    assert.equal(sha(shipped), sha(source), `${id}: byte for byte the supplied file (not re-encoded)`);
    assert.equal(sha(shipped), a.sha256);
    assert.equal(fs.statSync(shipped).size, a.bytes);
    assert.ok(a.durationMs > 100 && a.onsetMs >= 0 && a.onsetMs <= a.peakMs && a.peakMs <= a.durationMs && a.peak > 0 && a.peak <= 1, `${id}: measured`);
    usedSources.add(a.source);
    assert.ok(isSfxId(id));
  }
  assert.equal(usedSources.size, 30, 'every supplied file has exactly one id');
  const shippedFiles = [...SUPPLIED_IDS.map((id) => `${id}.mp3`), ...GENERATED_IDS.flatMap((id) => [`${id}.ogg`, `${id}.m4a`])];
  assert.deepEqual(fs.readdirSync(path.join(root, 'public/assets/audio/sfx')).sort(), shippedFiles.sort(), 'nothing else is shipped');
  assert.ok(!isSfxId('nope') && !isSfxId(undefined));
});

test('generated sounds (Ashen Forest 1): WAV masters kept as sources, OGG Vorbis in the game + an AAC fallback', () => {
  assert.deepEqual(GENERATED_IDS, ['mutant_deer', 'undead_farmer', 'mutated_soldier', 'giant_land_jellyfish', 'mutant_crocodile'].flatMap((m) => ['attack', 'hit', 'death'].map((s) => `monster_${m}_${s}`)));
  const masters = path.join(root, 'art-source/audio/sfx/generated/masters');
  assert.deepEqual(fs.readdirSync(masters).sort(), GENERATED_IDS.map((id) => `${id}.wav`).sort(), 'one master per sound, nothing else');
  for (const id of GENERATED_IDS) {
    const a = SFX_ASSETS[id];
    assert.equal(a.file, `assets/audio/sfx/${id}.ogg`);
    assert.equal(a.fallbackFile, `assets/audio/sfx/${id}.m4a`);
    assert.equal(a.source, `generated/masters/${id}.wav`);
    const master = fs.readFileSync(path.join(masters, `${id}.wav`));
    assert.equal(master.toString('latin1', 0, 4), 'RIFF', `${id}: a WAV master`);
    assert.equal(master.toString('latin1', 8, 12), 'WAVE');
    const ogg = fs.readFileSync(path.join(root, 'public', a.file));
    assert.equal(ogg.toString('latin1', 0, 4), 'OggS', `${id}.ogg`);
    assert.ok(ogg.subarray(0, 64).includes(Buffer.from('\x01vorbis', 'latin1')), `${id}.ogg is Vorbis`);
    assert.equal(sha(path.join(root, 'public', a.file)), a.sha256);
    assert.equal(fs.readFileSync(path.join(root, 'public', a.fallbackFile!)).toString('latin1', 4, 8), 'ftyp', `${id}.m4a`);
    // trimmed to the sound itself with faded edges: the whole file plays (no lead-in skipped, no tail cut)
    assert.equal(a.onsetMs, 0);
    assert.equal(a.endMs, a.durationMs);
    const death = id.endsWith('_death');
    assert.ok(death ? a.durationMs >= 800 && a.durationMs <= 1500 : a.durationMs >= 300 && a.durationMs <= 800, `${id}: ${a.durationMs} ms`);
    assert.ok(a.peakMs < a.durationMs && a.peak > 0 && a.peak <= 1);
  }
  // how each one was made: the ElevenLabs layers as delivered, the prompts, and the mix
  for (const m of ['mutant_deer', 'undead_farmer', 'mutated_soldier', 'giant_land_jellyfish', 'mutant_crocodile']) {
    const dir = path.join(root, 'art-source/audio/sfx/generated', m);
    const generation = JSON.parse(fs.readFileSync(path.join(dir, 'generation.json'), 'utf8')) as { model: string; layers: { prompt: string }[] };
    assert.equal(generation.model, 'eleven_text_to_sound_v3');
    assert.ok(generation.layers.length >= 3 && generation.layers.every((l) => l.prompt.length > 10));
    const recipe = JSON.parse(fs.readFileSync(path.join(dir, 'recipe.json'), 'utf8')) as Record<string, { layers?: { file: string }[] }>;
    for (const sound of ['attack', 'hit', 'death']) {
      const layers = recipe[`monster_${m}_${sound}`]?.layers ?? [];
      assert.ok(layers.length > 0, `${m} ${sound}: its recipe`);
      for (const l of layers) assert.ok(fs.existsSync(path.join(dir, l.file)), `${m} ${sound}: ${l.file} is kept`);
    }
  }
  // the player: the AAC copy only when the OGG cannot be fetched or decoded
  const player = read('src/audio/Sfx.ts');
  assert.match(player, /for \(const url of fallbackFile \? \[file, fallbackFile\] : \[file\]\) \{/);
  // the importer encodes them from the masters, and leaves the supplied files untouched
  const importer = read('tools/import-sfx.mjs');
  assert.match(importer, /encode\(\['-i', from, '-map_metadata', '-1', '-fflags', '\+bitexact', '-flags:a', '\+bitexact', '-c:a', 'libvorbis', '-q:a', '6', ogg\]\);/, 'q6 OGG Vorbis, the same bytes on every import');
  assert.match(importer, /fs\.copyFileSync\(from, to\);/);
});

test('loudness: every sound is brought to about the same peak - never boosted past x2.5, never into clipping', () => {
  for (const id of SFX_IDS) {
    const gain = sfxBaseGain(id);
    const peak = SFX_ASSETS[id].peak;
    assert.ok(gain > 0 && gain <= SFX_MAX_BOOST, `${id}: gain ${gain}`);
    assert.ok(peak * gain <= SFX_TARGET_PEAK + 0.01, `${id}: peak ${peak} x ${gain} stays at or under the target`);
    assert.ok(peak * gain < 1, `${id}: no clipping`);
  }
  // loud files are lowered, quiet ones raised
  assert.ok(sfxBaseGain('monster_wolf_attack') < 1);
  assert.ok(sfxBaseGain('heal') > 1);
  assert.equal(sfxBaseGain('heal'), SFX_MAX_BOOST, 'the quietest file: the largest boost allowed');
});

test('monster sounds: every monster has its attack, hit and death sound', () => {
  assert.deepEqual(Object.keys(MONSTER_SFX).sort(), Object.keys(MONSTER_DEFINITIONS).sort(), 'every monster of the game, nothing else');
  for (const m of ['mutant_deer', 'undead_farmer', 'mutated_soldier', 'giant_land_jellyfish', 'mutant_crocodile']) {
    assert.deepEqual(MONSTER_SFX[m], { attack: `monster_${m}_attack`, hit: `monster_${m}_hit`, death: `monster_${m}_death` });
  }
  assert.deepEqual(MONSTER_SFX.voidmite, { attack: 'monster_voidmite_attack', hit: 'monster_voidmite_hit', death: 'monster_voidmite_death' });
  assert.deepEqual(MONSTER_SFX.dark_avian, { attack: 'monster_avian_attack', hit: 'monster_avian_hit', death: 'monster_avian_death' });
  assert.deepEqual(MONSTER_SFX.mutant_wolf, { attack: 'monster_wolf_attack', hit: 'monster_wolf_hit', death: 'monster_wolf_death' });
  assert.deepEqual(MONSTER_SFX.mutant_boar, { attack: 'monster_boar_attack', hit: 'monster_boar_hit', death: 'monster_boar_death' });
  assert.equal(monsterSfx('voidmite', 'death'), 'monster_voidmite_death');
  assert.equal(monsterSfx('unknown_beast', 'attack'), null, 'a monster without sounds is silent, not an error');
  assert.equal(monsterSfx('constructor', 'hit'), null);
  // the supplied files, as named in the request
  const source = (id: SfxId): string => SFX_ASSETS[id].source;
  assert.deepEqual([source('monster_voidmite_attack'), source('monster_voidmite_hit'), source('monster_voidmite_death')], ['เสียงแมลงโจมตี.mp3', 'เสียงแมลงโดนโจมตี.mp3', 'เสียงแมลงตาย.mp3']);
  assert.deepEqual([source('monster_avian_attack'), source('monster_avian_hit'), source('monster_avian_death')], ['เสียงนกโจมตี.mp3', 'เสียงนกโดนตี.mp3', 'เสียงนกตาย.mp3']);
  assert.deepEqual([source('monster_wolf_attack'), source('monster_wolf_hit'), source('monster_wolf_death')], ['เสียงMutantWolfโจมตี.mp3', 'เสียงMutantWolfโดนโจมตี.mp3', 'เสียงMutantWolfตาย.mp3']);
  assert.deepEqual([source('monster_boar_attack'), source('monster_boar_hit'), source('monster_boar_death')], ['เสียงหมูป่าโจมตี.mp3', 'เสียงหมูป่าโดนโจมตี.mp3', 'เสียงหมูป่าตาย.mp3']);
  // wired on the monster's own events: attack animation start, damage taken, death - each once
  const monster = read('src/monsters/MonsterEntity.ts');
  assert.match(monster, /this\.animator\.attack\(undefined, \(\) => ctx\.onAttackContact\(this\)\);\s*this\.onSound\?\.\('attack'\);/);
  assert.match(monster, /if \(this\.hp === 0\) \{\s*this\.die\(\);\s*return true;\s*\}\s*(?:\/\/[^\n]*\n\s*)?if \(amount > 0\) this\.onSound\?\.\('hit'\);/, 'hit: damaged and alive (a miss makes no sound; the killing blow plays the death sound instead)');
  assert.match(monster, /private die\(\): void \{\s*this\.mode = 'dying';\s*this\.onSound\?\.\('death'\);/);
  assert.match(monster, /takeDamage\(amount: number\): boolean \{\s*if \(!this\.isAlive\(\)\) return false;/, 'a dying monster cannot be damaged again: one death, one death sound');
  assert.equal(monster.split("this.onSound?.('death')").length - 1, 1);
});

test('player attack sounds: by the attack clip of the weapon in hand; the skills by their own id', () => {
  assert.deepEqual(BASIC_ATTACK_SFX, { unarmed_punch: 'attack_unarmed', unarmed_basic_attack: 'attack_unarmed', dagger_thrust: 'attack_dagger', greatsword_basic_attack: 'attack_greatsword', sword_shield_basic_attack: 'attack_sword_shield' });
  // every weapon type's basic attack clip has a sound
  for (const clip of ['unarmed_punch', ...Object.values(WEAPON_ATTACK_CLIPS)]) assert.ok(BASIC_ATTACK_SFX[clip], clip);
  const source = (id: SfxId): string => SFX_ASSETS[id].source;
  assert.deepEqual([source('attack_unarmed'), source('attack_dagger'), source('attack_greatsword'), source('attack_sword_shield')], ['เสียงต่อย.mp3', 'เสียงโจมตีDrifter.mp3', 'เสียงโจมตีดาบใหญ่.mp3', 'เสียงโจมตีดาบโล่.mp3']);
  // Power Thrust replaces the basic sound of its swing
  assert.deepEqual(ATTACK_SKILL_SFX, { drifter_lv1: 'skill_power_thrust' });
  assert.ok(PLAYER_ATTACKS.drifter_lv1 && SKILL_DEFINITIONS.drifter_lv1, 'Power Thrust\'s attack id');
  assert.equal(source('skill_power_thrust'), 'เสียงท่าสกิลโจมตีDrifter.mp3');
  // hit reaction by gender; the shared heal sound; the reserved party buff sound
  assert.deepEqual(HIT_REACTION_SFX, { male: 'hit_male', female: 'hit_female' });
  assert.deepEqual([source('hit_male'), source('hit_female')], ['เสียงผู้ชายโดนโจมตี.mp3', 'เสียงผู้หญิงโดนโจมตี.mp3']);
  assert.deepEqual([HEAL_SFX, source(HEAL_SFX)], ['heal', 'เสียงเอฟเฟคฮิล.mp3']);
  assert.deepEqual([PARTY_BUFF_SFX, source(PARTY_BUFF_SFX)], ['party_buff', 'เสียงสกิลบัพ.mp3']);
});

test('Vanguard skill sounds: one per attack skill on its impact frame; Shield Shockwave has two separate events; casts by the shared clip', () => {
  assert.deepEqual(WEAPON_SKILL_SFX, {
    cleaving_strike: { impact: 'skill_cleaving_strike' },
    crescent_slash: { impact: 'skill_crescent_slash' },
    earthshatter: { impact: 'skill_earthshatter' },
    shield_bash: { impact: 'skill_shield_bash' },
    sword_tempest: { impact: 'skill_sword_tempest' },
    shield_shockwave: { impact: 'skill_shield_shockwave_slam', vfx: 'skill_shield_shockwave_lightning' },
  });
  // every Vanguard attack skill has its sound; the buffs have none of their own (they use the cast clip's)
  for (const id of VANGUARD_SKILLS) {
    const def = SKILL_DEFINITIONS[id];
    if (def.kind === 'weapon') assert.ok(WEAPON_SKILL_SFX[id]?.impact, id);
    else assert.equal(WEAPON_SKILL_SFX[id], undefined, `${id}: no skill sound`);
  }
  const source = (id: SfxId): string => SFX_ASSETS[id].source;
  assert.deepEqual(
    ['skill_cleaving_strike', 'skill_crescent_slash', 'skill_earthshatter', 'skill_shield_bash', 'skill_sword_tempest', 'skill_shield_shockwave_slam', 'skill_shield_shockwave_lightning'].map((id) => source(id as SfxId)),
    ['เสียงท่าสกิลCleaving Strike.mp3', 'เสียงสกิลCrescent Slash.mp3', 'เสียงสกิลEarthshatter.mp3', 'เสียงสกิลShieldBash.mp3', 'เสียงสกิลSword Tempest.mp3', 'เสียงสกิลShield Shockwave.mp3', 'เสียงสกิลสายฟ้าShield Shockwave.mp3'],
  );
  // shared casts: the stomp with the Greatsword clip, the shield tap with the Sword & Shield clip
  assert.deepEqual(CAST_SFX, { greatsword_cast: 'cast_stomp', sword_shield_cast: 'shield_tap' });
  assert.deepEqual(Object.keys(CAST_SFX).sort(), [...VANGUARD_CAST_CLIP_IDS].sort());
  assert.deepEqual([source('cast_stomp'), source('shield_tap')], ['เสียงกระทืบพื้น.mp3', 'เสียงเคาะโล่.mp3']);
  // War Cry and Iron Will carry no sound of their own - the clip of the weapon in hand decides
  for (const id of ['war_cry', 'iron_will']) assert.ok(!Object.values(CAST_SFX).includes(id as SfxId) && WEAPON_SKILL_SFX[id] === undefined);
  // the party buff sound is reserved: no map plays it
  const maps = JSON.stringify([MONSTER_SFX, BASIC_ATTACK_SFX, ATTACK_SKILL_SFX, WEAPON_SKILL_SFX, CAST_SFX, HIT_REACTION_SFX, NPC_FRAME_SFX]);
  assert.ok(!maps.includes('party_buff'));
  for (const file of ['src/combat/CombatSystem.ts', 'src/scenes/GameScene.ts', 'src/scenes/GameUIScene.ts']) assert.doesNotMatch(read(file), /PARTY_BUFF_SFX|party_buff/, `${file}: nothing plays it yet`);
});

test('sync: the impact of a sound lands on the animation frame; a lead-in longer than the time left is trimmed, never the animation', () => {
  // a sound with a swoosh before its hit: it starts early so the peak is on the frame
  const cleave = SFX_ASSETS.skill_cleaving_strike;
  const lead = cleave.peakMs - cleave.onsetMs;
  const impact = vanguardImpactMs('cleaving_strike');
  assert.equal(impact, (VANGUARD_CLIPS.cleaving_strike.impactFrame! - 1) * VANGUARD_CLIPS.cleaving_strike.frameMs, 'the approved impact frame');
  const cue = sfxCue('skill_cleaving_strike', 'peak', impact);
  assert.deepEqual(cue, { delayMs: impact - lead, offsetMs: cleave.onsetMs });
  assert.equal(cue.delayMs + (cleave.peakMs - cue.offsetMs), impact, 'peak exactly on the impact frame');
  // every attack skill and basic attack: the peak lands on the frame, the sound never starts before "now"
  const anchors: [SfxId, number][] = [
    ...Object.entries(WEAPON_SKILL_SFX).map(([skill, s]) => [s.impact!, vanguardImpactMs(skill as keyof typeof VANGUARD_CLIPS)] as [SfxId, number]),
    ['attack_greatsword', vanguardImpactMs('greatsword_basic_attack')],
    ['attack_sword_shield', vanguardImpactMs('sword_shield_basic_attack')],
    ['attack_dagger', 300],
    ['attack_unarmed', 200],
    ['skill_power_thrust', 300],
    ...VANGUARD_CAST_CLIP_IDS.map((id) => [CAST_SFX[id]!, vanguardCastFrameMs(VANGUARD_CASTS[id]!)] as [SfxId, number]),
  ];
  for (const [id, until] of anchors) {
    const c = sfxCue(id, 'peak', until);
    const a = SFX_ASSETS[id];
    assert.ok(c.delayMs >= 0 && c.offsetMs >= a.onsetMs && c.offsetMs <= a.peakMs, `${id}: ${JSON.stringify(c)}`);
    assert.equal(c.delayMs + (a.peakMs - c.offsetMs), until, `${id}: its peak ${until} ms after the swing starts`);
  }
  // not enough time for the whole lead-in (a fast swing): the start of the swoosh is skipped, the peak stays on the frame
  const tight = sfxCue('attack_dagger', 'peak', 50);
  assert.deepEqual(tight, { delayMs: 0, offsetMs: SFX_ASSETS.attack_dagger.peakMs - 50 });
  // the cast frame: the stomp / the tap exactly 400 ms into the 8 x 100 ms clip (frame 5)
  assert.equal(vanguardCastFrameMs(VANGUARD_CASTS.greatsword_cast!), 400);
  const stomp = sfxCue('cast_stomp', 'peak', 400);
  assert.equal(stomp.delayMs + (SFX_ASSETS.cast_stomp.peakMs - stomp.offsetMs), 400);
  // onset alignment (cries, VFX): starts on the event, silence skipped
  assert.deepEqual(sfxCue('skill_shield_shockwave_lightning', 'onset', 0), { delayMs: 0, offsetMs: SFX_ASSETS.skill_shield_shockwave_lightning.onsetMs });
  assert.deepEqual(sfxCue('hit_female', 'onset', 120), { delayMs: 120, offsetMs: SFX_ASSETS.hit_female.onsetMs });
  assert.deepEqual(sfxCue('heal', 'onset', -5), { delayMs: 0, offsetMs: SFX_ASSETS.heal.onsetMs });
});

test('monster attack sync: the Ashen Forest 1 hits land on their approved impact frames, the whole sound plays', () => {
  // the first four keep their supplied timing: from the first frame of the attack
  for (const m of ['voidmite', 'dark_avian', 'mutant_wolf', 'mutant_boar', 'unknown_beast', 'constructor']) assert.equal(monsterAttackAlign(m), 'onset', m);
  assert.equal(monsterImpactDelayMs(6, 10), 500);
  assert.equal(monsterImpactDelayMs(6, 8), 625);
  assert.equal(monsterImpactDelayMs(1, 10), 0);
  assert.equal(monsterImpactDelayMs(6, 0), 0);
  const impacts: Record<string, number> = { mutant_deer: 500, undead_farmer: 500, mutated_soldier: 500, giant_land_jellyfish: 625, mutant_crocodile: 625 };
  for (const [m, expected] of Object.entries(impacts)) {
    assert.equal(monsterAttackAlign(m), 'peak', m);
    const art = MONSTER_ART[MONSTER_DEFINITIONS[m as keyof typeof MONSTER_DEFINITIONS].art];
    const impact = monsterImpactDelayMs(art.impactFrame, art.timing.attack.frameRate);
    assert.equal(impact, expected, `${m}: impact frame ${art.impactFrame}`);
    const id = monsterSfx(m, 'attack')!;
    const cue = sfxCue(id, 'peak', impact);
    assert.equal(cue.offsetMs, 0, `${m}: the lead-in fits before the impact - nothing is cut`);
    assert.equal(cue.delayMs + SFX_ASSETS[id].peakMs, impact, `${m}: the hit lands on the impact frame`);
  }
});

test('NPC shield taps: Jack and Sonny, exactly two per sequence, on the frames where the weapon touches the shield', () => {
  assert.deepEqual(Object.keys(NPC_FRAME_SFX).sort(), ['city_guard_jack', 'city_guard_sonny']);
  assert.deepEqual(NPC_FRAME_SFX.city_guard_jack, [{ frame: 3, sound: 'shield_tap' }, { frame: 8, sound: 'shield_tap' }]);
  assert.deepEqual(NPC_FRAME_SFX.city_guard_sonny, [{ frame: 2, sound: 'shield_tap' }, { frame: 7, sound: 'shield_tap' }]);
  // one flam per contact: the whole file (grace click at its onset, main strike ~43 ms later), from its onset
  const file = SFX_ASSETS.shield_tap;
  assert.ok(file.onsetMs < 15 && file.peakMs - file.onsetMs >= 30 && file.peakMs - file.onsetMs <= 60, 'grace note then the main strike, flam spacing');
  // the Vanguard's Sword & Shield cast is unchanged: the same file
  assert.equal(CAST_SFX.sword_shield_cast, 'shield_tap');
  for (const id of ['city_guard_01', 'roland_01', 'vanguard_instructor']) for (let f = 0; f < 25; f++) assert.equal(npcFrameSfx(id, f), null, `${id}: silent`);
  for (const id of ['city_guard_jack', 'city_guard_sonny'] as const) {
    const def = NPC_DEFINITIONS[id];
    const meta = def.art.meta;
    const taps = NPC_FRAME_SFX[id]!.map((t) => t.frame);
    // the contact frames are play frames of the idle animation (never the standing frame)
    for (const f of taps) assert.ok(meta.playFrames.includes(f) && f !== meta.standFrame, `${id} frame ${f}`);
    // the art: each contact frame is where the white contact flash appears - brighter than the frame before it
    const img = readPng(path.join(root, 'public', def.art.url));
    const flash = (frame: number): number => {
      const cx = (frame % meta.columns) * 64;
      const cy = Math.floor(frame / meta.columns) * 64;
      let n = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const i = ((cy + y) * img.width + cx + x) * 4;
        if (img.data[i + 3] && img.data[i]! > 225 && img.data[i + 1]! > 190) n++;
      }
      return n;
    };
    for (const f of taps) assert.ok(flash(f) > flash(f - 1) + 5, `${id} frame ${f + 1}: the flash starts here (${flash(f - 1)} -> ${flash(f)})`);
    // one whole idle sequence, frame by frame: a tap when the animation ARRIVES on a contact frame - twice, no third
    const cycle = new IdleCycle(def.idle.stillMs, def.idle.frameMs, meta.standFrame, meta.playFrames);
    let heard = -1;
    const played: number[] = [];
    const step = (ms: number): void => {
      const frame = cycle.update(ms);
      if (frame === heard) return;
      heard = frame;
      if (npcFrameSfx(id, frame)) played.push(frame);
    };
    for (let t = 0; t < def.idle.stillMs + meta.playFrames.length * def.idle.frameMs + 2000; t += 16) step(16);
    assert.deepEqual(played, taps, `${id}: two taps in one sequence, in order`);
    // ...and the next sequence taps twice again
    for (let t = 0; t < def.idle.stillMs + meta.playFrames.length * def.idle.frameMs; t += 16) step(16);
    assert.equal(played.length, 4);
  }
  const npc = read('src/npcs/NpcEntity.ts');
  assert.match(npc, /if \(frame !== this\.heardFrame\) \{\s*this\.heardFrame = frame;\s*const sound = npcFrameSfx\(this\.definition\.id, frame\);\s*if \(sound\) this\.onSound\?\.\(sound\);\s*\}\s*this\.showFrame\(frame\);/, 'once, on arriving at the frame; the animation itself is untouched');
});

test('distance: full nearby, fading with distance, silent beyond the screen', () => {
  assert.deepEqual(SFX_DISTANCE, { near: 3, far: 13 });
  assert.deepEqual([distanceGain(0), distanceGain(3)], [1, 1]);
  assert.equal(distanceGain(13), 0);
  assert.equal(distanceGain(40), 0);
  let last = 1;
  for (let d = 3; d <= 13; d += 0.5) {
    const g = distanceGain(d);
    assert.ok(g <= last && g >= 0 && g <= 1, `${d}: ${g}`);
    last = g;
  }
  assert.ok(distanceGain(8) < 0.3, 'half way out it is already faint');
  assert.equal(distanceGain(Number.NaN), 1, 'no distance given: the player\'s own sound');
});

test('polyphony: per-sound voice limits, a repeat guard per source, a total cap; dropped plays are never queued', () => {
  const v = new SfxVoices();
  // the same source cannot double a sound within its gap...
  assert.equal(v.tryStart('monster_wolf_hit', 0, 500, 'm1'), true);
  assert.equal(v.tryStart('monster_wolf_hit', 30, 500, 'm1'), false, 'the same monster, 30 ms later: one event heard twice');
  // ...but another monster may sound at the same moment (an AoE hitting several)
  assert.equal(v.tryStart('monster_wolf_hit', 30, 500, 'm2'), true);
  assert.equal(v.tryStart('monster_wolf_hit', 31, 500, 'm3'), true);
  assert.equal(v.tryStart('monster_wolf_hit', 32, 500, 'm4'), false, `at most ${sfxLimit('monster_wolf_hit').maxVoices} voices of one sound`);
  // voices end: room again
  assert.equal(v.tryStart('monster_wolf_hit', 600, 500, 'm4'), true);
  // the player's own voice: one at a time, never a stutter
  const p = new SfxVoices();
  assert.deepEqual(sfxLimit('hit_male'), { maxVoices: 1, minGapMs: 350 });
  assert.equal(p.tryStart('hit_male', 0, 300), true);
  assert.equal(p.tryStart('hit_male', 200, 300), false);
  assert.equal(p.tryStart('hit_male', 349, 300), false);
  assert.equal(p.tryStart('hit_male', 350, 300), true);
  // different sounds play together (a fight); the total is capped
  const t = new SfxVoices();
  let started = 0;
  for (let i = 0; i < SFX_IDS.length; i++) if (t.tryStart(SFX_IDS[i]!, 1000 + i, 2000, `s${i}`)) started++;
  assert.equal(started, SFX_MAX_TOTAL_VOICES);
  assert.equal(t.active(1100), SFX_MAX_TOTAL_VOICES);
  assert.equal(t.active(5000), 0);
  // limits exist for every sound
  for (const id of SFX_IDS) assert.ok(sfxLimit(id).maxVoices >= 1 && sfxLimit(id).minGapMs >= 40, id);
});

test('wiring: every sound has its event; cancelled swings take their sounds with them; SFX has its own channel under the master stage', () => {
  const combat = read('src/combat/CombatSystem.ts');
  // sounds wait on the combat clock with the swing's other effects - death (dropSwing) clears them
  assert.match(combat, /private cueSfx\(id: SfxId \| null \| undefined, align: SfxAlign, untilEventMs: number\): void \{\s*if \(!id\) return;\s*const cue = sfxCue\(id, align, untilEventMs\);\s*if \(cue\.delayMs <= 0\) this\.sfx\?\.\(id, cue\.offsetMs\);\s*else this\.pendingFx\.push\(\{ at: this\.elapsed \+ cue\.delayMs, run: \(\) => this\.sfx\?\.\(id, cue\.offsetMs\) \}\);/);
  assert.match(combat, /private dropSwing\(\): void \{[\s\S]*?this\.pendingFx = \[\];/);
  // basic attack / Power Thrust: by the clip of the weapon in hand, on the hit frame (ASPD-scaled like the hit)
  assert.match(combat, /this\.cueSfx\(ATTACK_SKILL_SFX\[attack\.id\] \?\? BASIC_ATTACK_SFX\[clip\], 'peak', impactMs\);/);
  // Retaliation: only when its counter swing plays
  const counter = combat.slice(combat.indexOf('  private tryCounter('), combat.indexOf('  private resolveCounterHit('));
  assert.match(counter, /const clip = 'sword_shield_basic_attack' as const;[\s\S]*?this\.cueSfx\(BASIC_ATTACK_SFX\[clip\], 'peak', vanguardImpactMs\(clip\)\);/);
  assert.ok(counter.indexOf('this.cueSfx(') > counter.indexOf('this.resolveCounterHit(monster);\n      return;'), 'a counter without its animation makes no swing sound');
  // the player's hit reaction: when damage was really taken, by gender
  assert.match(combat, /this\.flashPlayer\(\);\s*this\.sfx\?\.\(HIT_REACTION_SFX\[this\.character\.appearance\.gender\]\);/);
  const hit = combat.slice(combat.indexOf('  private resolveMonsterHit('), combat.indexOf('  private flashPlayer('));
  assert.ok(hit.indexOf('HIT_REACTION_SFX') > hit.indexOf("'MISS', 'miss');\n      return;"), 'a miss makes no hit sound');
  // weapon skills: the impact sound on the impact frame; the effect-layer sound when the effect layer starts
  const swing = combat.slice(combat.indexOf('  private startSkillSwing('), combat.indexOf('  private updateLeap('));
  assert.match(swing, /const sounds = WEAPON_SKILL_SFX\[def\.id\];\s*this\.cueSfx\(sounds\?\.impact, 'peak', impactMs\);\s*const vfxSound = sounds\?\.vfx;\s*if \(vfx && vfxSound\) this\.pendingFx\.push\(\{ at: this\.elapsed \+ vfx\.delayMs, run: \(\) => this\.sfx\?\.\(vfxSound\) \}\);/);
  // nothing sounds before the swing really starts: a refused / unpaid cast returns before these lines
  const queue = combat.slice(combat.indexOf('  private processQueuedCast('), combat.indexOf('  private startSkillSwing('));
  assert.doesNotMatch(queue, /cueSfx|this\.sfx/);
  assert.ok(queue.indexOf('if (!q.activate()) return;') < queue.indexOf('this.startSkillSwing('));
  // casts: the clip's sound on its cast frame, queued only once the clip plays
  const buff = combat.slice(combat.indexOf('  private processQueuedBuff('), combat.indexOf('  /** Every frame: the queued weapon skill starts'));
  assert.match(buff, /this\.cueSfx\(CAST_SFX\[art\.id\], 'peak', vanguardCastFrameMs\(art\)\);/);
  assert.ok(buff.indexOf('this.cueSfx(') > buff.indexOf("this.player.actions.play('cast'"), 'no clip, no cast sound');
  // once per cast - on the cast frame with the clip, or at the moment of a cast that has no clip (no approved cast
  // art for the character yet); nothing loops it with the aura
  assert.equal(combat.split('CAST_SFX[').length - 1, 2);
  assert.match(combat, /private castSoundWithoutClip\(\): void \{\s*const clip = vanguardCastClipOf\(this\.weapon\(\)\);\s*if \(clip\) this\.sfx\?\.\(CAST_SFX\[clip\]!\);/);
  assert.match(buff, /if \(!art \|\| !this\.player\.actions\.play\('cast', this\.currentFacing\(\), 1, art\.id\)\) \{\s*this\.applyBuff\(q\.def, q\.level\);\s*this\.castSoundWithoutClip\(\);\s*return;/);
  assert.doesNotMatch(read('src/combat/vfx/BuffAuraLayer.ts'), /sfx|Sfx/, 'the aura makes no sound');
  // the scene: the player's sounds at full level; monsters and NPCs by distance, each its own source
  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /this\.combat\.sfx = \(id, offsetMs\) => void playSfx\(id, \{ offsetMs \}\);/);
  assert.match(scene, /const play = \(offsetMs\?: number\): boolean => this\.ready && playSfx\(id, \{ offsetMs, distance: heardFrom\(m\.position\), source: `monster\$\{i\}` \}\);/);
  // a monster's attack sound: with the animation (the first four), or its hit on the impact frame (Ashen Forest 1) -
  // scheduled once per swing, dropped when the monster is dead or no longer swinging when it is due
  assert.match(scene, /if \(sound !== 'attack' \|\| monsterAttackAlign\(m\.definition\.id\) === 'onset'\) \{\s*play\(\);\s*return;\s*\}/);
  assert.match(scene, /const cue = sfxCue\(id, 'peak', monsterImpactDelayMs\(art\.impactFrame, art\.timing\.attack\.frameRate\)\);/);
  assert.match(scene, /else this\.time\.delayedCall\(cue\.delayMs, \(\) => m\.isAlive\(\) && m\.animator\.isAttacking\(\) && play\(cue\.offsetMs\)\);/);
  assert.match(scene, /for \(const n of this\.npcs\) n\.onSound = \(id\) => this\.ready && playSfx\(id, \{ distance: heardFrom\(n\.position\), source: n\.definition\.id \}\);/);
  // the heal sound: with the heal SKILL only - not with potions or regeneration
  assert.equal(scene.split('HEAL_SFX').length - 1, 2, 'imported and played once');
  assert.match(scene, /const healed = this\.combat\.healPlayer\(skillHealAmount\(def, maxHp, passiveSkillModifiers\(this\.character\.passives\)\)\);\s*playSfx\(HEAL_SFX\);/);
  for (const file of ['src/combat/CombatSystem.ts', 'src/hotbar/PotionSlots.ts', 'src/inventory/InventoryService.ts']) assert.doesNotMatch(read(file), /HEAL_SFX/, file);
  // the player: its own channel (SFX Volume) into the shared master stage (Master Volume, Mute); a limiter against clipping
  const sfx = read('src/audio/Sfx.ts');
  assert.match(sfx, /this\.channel\.connect\(this\.limiter\);\s*this\.limiter\.connect\(manager\.destination\);/);
  assert.match(sfx, /this\.channel\.gain\.value = sfxGain\(getAudioLevels\(\)\);/);
  assert.match(sfx, /const target = sfxGain\(levels\);[\s\S]*?this\.channel\.gain\.setTargetAtTime\(target, now, LEVEL_TIME_CONSTANT\);[\s\S]*?this\.channel\.gain\.value = target;/, 'SFX Volume: a glide while something sounds, set outright in silence');
  assert.doesNotMatch(sfx, /musicGain|masterVolumeNode/, 'never touches the music channel or the master stage');
  // browser autoplay rules: nothing plays (or is queued) before sound is allowed
  assert.match(sfx, /if \(!buffer \|\| this\.manager\.locked \|\| this\.context\.state !== 'running' \|\| far <= 0\) return this\.drop\(\);/);
  assert.doesNotMatch(sfx, /\.loop = true/, 'no sound effect loops');
  assert.match(read('src/main.ts'), /installBgm\(game\);[\s\S]*?installSfx\(game\);/);
  // the music is untouched
  assert.doesNotMatch(read('src/audio/Bgm.ts'), /Sfx|sfx/);
});
