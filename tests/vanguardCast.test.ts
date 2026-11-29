import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { VANGUARD_ASSETS, VANGUARD_VARIANTS } from '../src/assets/VanguardCharacters';
import {
  isVanguardCastClip,
  VANGUARD_CAST_CLIP_IDS,
  VANGUARD_CASTS,
  VANGUARD_CLIP_IDS,
  VANGUARD_CLIPS,
  VANGUARD_MISSING_CASTS,
  vanguardCastFor,
  vanguardCastFrameMs,
  vanguardCastMs,
  vanguardCastsOf,
  vanguardCombatSetFor,
} from '../src/characters/combat/VanguardCombatArt';
import { getCharacterSpriteId } from '../src/characters/CharacterAssetIds';
import { HAIR_COLORS, HAIRSTYLES } from '../src/data/AppearanceCatalog';
import { createCharacterData } from '../src/data/CharacterData';
import { SKILL_DEFINITIONS } from '../src/skills/SkillDefinitions';
import { readPng } from './helpers/png';

const PUBLIC = path.join(process.cwd(), 'public');
const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const DIR4 = ['SE', 'SW', 'NE', 'NW'];

test('shared cast clips: one per weapon set, timing and cast frame from the approved Sprite Forge metadata', () => {
  assert.deepEqual(VANGUARD_CAST_CLIP_IDS, ['greatsword_cast', 'sword_shield_cast']);
  const gs = VANGUARD_CASTS.greatsword_cast!;
  const ss = VANGUARD_CASTS.sword_shield_cast!;
  assert.ok(gs && ss, 'both clips are in the export');
  // Greatsword: the approved War Cry stomp. Sword & Shield: the approved sword-to-shield tap.
  assert.deepEqual([gs.forgeAnimation, gs.weapon, gs.file], ['war_cry', 'greatsword', 'greatsword_cast.png']);
  assert.deepEqual([ss.forgeAnimation, ss.weapon, ss.file], ['sword_shield_cast', 'sword_shield', 'sword_shield_cast.png']);
  for (const c of [gs, ss]) {
    assert.deepEqual([c.frames, c.frameMs, c.loop, c.castFrame, c.frameWidth, c.frameHeight], [8, 100, false, 5, 64, 64], `${c.id}: 8 x 100 ms, once, cast frame 5`);
    assert.deepEqual(c.rows, DIR4, 'rows SE SW NE NW, like every combat sheet');
    assert.equal(vanguardCastMs(c), 800, 'the animation lock: the whole clip');
    assert.equal(vanguardCastFrameMs(c), 400, 'the effect: at the start of frame 5');
    assert.ok(isVanguardCastClip(c.id));
  }
  // the existing clips are untouched: the cast clips are a separate set
  assert.equal(VANGUARD_CLIP_IDS.length, 18, '14 weapon-set clips + the 4 unarmed ones');
  for (const id of VANGUARD_CAST_CLIP_IDS) assert.ok(!(VANGUARD_CLIP_IDS as readonly string[]).includes(id) && !(id in VANGUARD_CLIPS));
});

test('shared cast clips: chosen by the weapon in hand and the gender; no clip without a Vanguard weapon or an approved set', () => {
  assert.equal(vanguardCastFor('greatsword', 'male')?.id, 'greatsword_cast');
  assert.equal(vanguardCastFor('sword_shield', 'male')?.id, 'sword_shield_cast');
  for (const weapon of [null, undefined, 'dagger']) assert.equal(vanguardCastFor(weapon, 'male'), null, `${weapon}: no cast clip`);
  // every gender named by a clip gets it; a gender not named gets none (it casts without a clip)
  for (const id of VANGUARD_CAST_CLIP_IDS) {
    const art = VANGUARD_CASTS[id]!;
    for (const gender of ['male', 'female'] as const) assert.equal(vanguardCastFor(art.weapon, gender)?.id ?? null, art.genders.includes(gender) ? id : null, `${id} ${gender}`);
  }
  // both buffs are cast skills on the caster: they take whichever clip the weapon gives (nothing skill-specific)
  for (const id of ['war_cry', 'iron_will'] as const) {
    const def = SKILL_DEFINITIONS[id];
    assert.deepEqual([def.kind, def.targeting], ['buff', 'self']);
    assert.ok(!('clip' in def), `${id} has no clip of its own`);
  }
});

test('shared cast sheets: on disk for every look of an approved gender - 8 frames x 4 directions, binary alpha, mirrors exact, F1 = F8 = the stance', () => {
  let sheets = 0;
  for (const v of VANGUARD_VARIANTS) {
    const set = vanguardCombatSetFor(v.spriteId)!;
    for (const art of vanguardCastsOf(set)) {
      const file = path.join(PUBLIC, v.combatPath + art.file);
      assert.ok(fs.existsSync(file), `${v.key}: ${art.file}`);
      const png = readPng(file);
      assert.deepEqual([png.width, png.height], [art.frames * 64, 4 * 64], `${v.key} ${art.id}`);
      const px = (frame: number, row: number, x: number, y: number): number[] => {
        const i = ((row * 64 + y) * png.width + frame * 64 + x) * 4;
        return [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!, png.data[i + 3]!];
      };
      const stance = readPng(path.join(PUBLIC, v.combatPath + VANGUARD_CLIPS[art.weapon === 'greatsword' ? 'greatsword_combat_stance' : 'sword_shield_combat_stance'].file));
      for (let row = 0; row < 4; row++) {
        let opaque = 0;
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            for (let f = 0; f < art.frames; f++) {
              const a = px(f, row, x, y)[3]!;
              assert.ok(a === 0 || a === 255, `${v.key} ${art.id} row ${row}: binary alpha`);
              if (a) opaque++;
            }
            // first and last frame: the weapon's approved stance, pixel for pixel (no pop when the clip starts or ends)
            const i = ((row * 64 + y) * stance.width + x) * 4;
            const s = [stance.data[i], stance.data[i + 1], stance.data[i + 2], stance.data[i + 3]];
            if (s[3]) {
              assert.deepEqual(px(0, row, x, y), s, `${v.key} ${art.id} ${DIR4[row]}: F1 is the stance`);
              assert.deepEqual(px(art.frames - 1, row, x, y), s, `${v.key} ${art.id} ${DIR4[row]}: F8 is the stance`);
            } else assert.equal(px(0, row, x, y)[3], 0);
          }
        }
        assert.ok(opaque > 8 * 400, `${v.key} ${art.id} ${DIR4[row]}: a character on every frame`);
      }
      // SW is the exact mirror of SE, NW of NE (the approved direction mapping)
      for (const [a, b] of [[0, 1], [2, 3]] as const) {
        for (let f = 0; f < art.frames; f++) for (let y = 0; y < 64; y += 3) for (let x = 0; x < 64; x++) assert.deepEqual(px(f, b, 63 - x, y), px(f, a, x, y), `${v.key} ${art.id} frame ${f + 1}: ${DIR4[b]} mirrors ${DIR4[a]}`);
      }
      sheets++;
    }
  }
  const expected = VANGUARD_VARIANTS.reduce((n, v) => n + VANGUARD_CAST_CLIP_IDS.filter((id) => VANGUARD_CASTS[id]?.genders.includes(v.gender)).length, 0);
  assert.equal(sheets, expected);
  assert.ok(sheets >= 52, 'at least the 26 male looks x 2 weapons');
});

test('coverage: every creatable male and female look has both cast sheets; the sets the Sprite Forge has not approved yet are reported, not invented', () => {
  // male: bald + 5 hairstyles x 5 colours, female: bald + 6 hairstyles x 5 colours (bald has one sheet for every colour)
  const LOOKS = { male: 26, female: 31 } as const;
  for (const gender of ['male', 'female'] as const) {
    assert.equal(VANGUARD_VARIANTS.filter((v) => v.gender === gender).length, LOOKS[gender], gender);
    for (const hair of HAIRSTYLES[gender]) {
      for (const colour of HAIR_COLORS) {
        // (the look a new character really gets: an unfinished catalog hairstyle is replaced by a starter one)
        const look = createCharacterData('Look', { gender, hairstyleId: hair.id, hairColorId: colour.id }).appearance;
        const spriteId = getCharacterSpriteId({ ...look, outfitId: 'vanguard' });
        const set = vanguardCombatSetFor(spriteId);
        assert.ok(set, spriteId);
        assert.deepEqual(vanguardCastsOf(set!).map((a) => a.id), ['greatsword_cast', 'sword_shield_cast'], spriteId);
      }
    }
  }
  // what is missing is exactly what the export reported: a clip is absent for a gender only when it is listed
  for (const id of VANGUARD_CAST_CLIP_IDS) {
    for (const gender of ['male', 'female'] as const) {
      const has = VANGUARD_CASTS[id]?.genders.includes(gender) ?? false;
      const reported = VANGUARD_MISSING_CASTS.some((m) => m.clip === id && m.gender === gender);
      assert.equal(has, !reported, `${id} ${gender}: either exported or reported missing`);
    }
  }
  // (both genders are approved and exported since 2026-11-29: the list is empty; a set the Sprite Forge has not
  // approved would be listed here and simply have no clip in the game)
  assert.deepEqual(VANGUARD_MISSING_CASTS, []);
  for (const m of VANGUARD_MISSING_CASTS) {
    assert.ok(['greatsword_cast', 'sword_shield_cast'].includes(m.clip) && m.reason.length > 0);
    const female = VANGUARD_VARIANTS.find((v) => v.gender === m.gender)!;
    assert.ok(!fs.existsSync(path.join(PUBLIC, female.combatPath + `${m.clip}.png`)), 'nothing was made up for a missing set');
  }
  // the manifest count: the earlier 4106 records + (that gender's looks) x 4 directions for each clip and approved gender
  const castRecords = VANGUARD_CAST_CLIP_IDS.reduce((n, id) => n + (VANGUARD_CASTS[id]?.genders ?? []).reduce((k, g) => k + LOOKS[g] * 4, 0), 0);
  // (+ the unarmed set: every look x 4 clips x 4 directions)
  assert.equal(VANGUARD_ASSETS.source.manifestRecords, 4106 + castRecords + (LOOKS.male + LOOKS.female) * 4 * 4);
});

test('wiring: a buff is cast with the weapon\'s shared clip - after the swing in progress, under the animation lock, effect and aura on the cast frame', () => {
  const combat = read('src/combat/CombatSystem.ts');
  const cast = combat.slice(combat.indexOf('  castBuff('), combat.indexOf('  private applyBuff('));
  assert.match(cast, /if \(this\.isDefeated\(\) \|\| this\.suspended\) return false;/);
  assert.match(cast, /if \(vanguardCastFor\(this\.weapon\(\), this\.character\.appearance\.gender\)\) \{\s*this\.queuedBuff = \{ def, level, activate \};\s*return true;\s*\}\s*if \(!activate\(\)\) return false;\s*this\.applyBuff\(def, level\);/, 'with a clip: queued; without: at once, as before');
  assert.doesNotMatch(cast.slice(0, cast.indexOf('if (!activate())')), /activate\(\)/, 'asking for a clip cast never pays');
  const run = combat.slice(combat.indexOf('  private processQueuedBuff('), combat.indexOf('  /** Every frame: the queued weapon skill starts'));
  // never cuts a swing or a cast; pays only when its clip starts
  assert.match(run, /if \(!q \|\| this\.attackLock\.locked \|\| this\.actionLocked\) return;\s*this\.queuedBuff = null;\s*if \(!q\.activate\(\)\) return;/);
  // the clip of the weapon in hand, in the facing the character has
  assert.match(run, /const art = vanguardCastFor\(this\.weapon\(\), this\.character\.appearance\.gender\);/);
  assert.match(run, /if \(!art \|\| !this\.player\.actions\.play\('cast', this\.currentFacing\(\), 1, art\.id\)\) \{\s*this\.applyBuff\(q\.def, q\.level\);\s*this\.castSoundWithoutClip\(\);\s*return;/, 'no sheet: the buff simply starts (with the weapon\'s cast sound)');
  // the global animation lock for the whole clip, like a swing
  const order = ['const lockMs = vanguardCastMs(art);', 'this.attackLock.lock(lockMs);', 'this.player.hold(true);', 'this.player.stopPath();', 'this.attackCooldownMs = Math.max(this.attackCooldownMs, lockMs);'].map((s) => run.indexOf(s));
  assert.ok(order.every((x) => x >= 0) && order.every((x, k) => k === 0 || x > order[k - 1]!), `order ${order}`);
  // the buff on the approved cast frame, on the combat clock
  assert.match(run, /this\.pendingFx\.push\(\{ at: this\.elapsed \+ vanguardCastFrameMs\(art\), run: \(\) => this\.applyBuff\(q\.def, q\.level\) \}\);/);
  assert.match(combat, /this\.processQueuedBuff\(\);\s*this\.processQueuedCast\(\);/);
  // death drops a cast in progress (its lock, its pending effect) with the swing
  assert.match(combat, /this\.pendingFx = \[\];\s*this\.queuedCast = null;\s*this\.queuedBuff = null;/);
  // the aura follows the buff's start (BuffService change -> BuffAuraLayer.play), so it appears on the cast frame too
  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /if \(change\.started\) this\.auras\.play\(change\.started\);\s*this\.auras\.sync\(BuffService\.active\(this\.character\)\.map\(\(b\) => b\.id\)\);/);
  // manual play and Auto Combat cast buffs through the same call
  assert.equal(scene.split('this.combat.castBuff(').length - 1, 1);
  assert.match(scene, /if \(def\.kind === 'buff'\) return this\.skillReady\(id\) && this\.canPerform\('cast'\) && this\.combat\.castBuff\(def, SkillService\.level\(this\.character, id\), \(\) => this\.activateSkill\(id\)\) \? null : 'blocked';/);
  // the animator plays the named cast clip only when this look has its sheet; hit reactions never cut it
  const animator = read('src/characters/combat/VanguardCombatAnimator.ts');
  assert.match(animator, /else if \(action === 'cast'\) clip = isVanguardCastClip\(attackClip\) && this\.view\.sprite\.scene\.textures\.exists\(vanguardSheetKey\(this\.set, attackClip\)\) \? attackClip : null;/);
  assert.match(animator, /if \(isHit && this\.acting && !this\.isHitClip\(this\.acting\)\) return false;/);
  // the loader registers the cast sheets with the 14 others (same keys, same per-facing animations)
  assert.match(read('src/characters/combat/PlayerCombatAssets.ts'), /return \[\.\.\.VANGUARD_CLIP_IDS\.map\(\(clip\) => VANGUARD_CLIPS\[clip\]\), \.\.\.vanguardCastsOf\(set\)\]\.map\(\(art\) => \{/);
});

test('export: the cast section is generated from the forge metadata; nothing else in the export changed', () => {
  const tool = read('tools/export-vanguard.mjs');
  assert.match(tool, /\['war_cry', 'greatsword', 'greatsword_war_cry', 'greatsword_cast'\],\s*\['sword_shield_cast', 'sword_shield', 'sword_shield_cast', 'sword_shield_cast'\],/);
  assert.match(tool, /per\[g\] = \{ frames: m\.frameCount, frameMs: m\.frameMs, loop: m\.loop === true, castFrame: m\.castFrame,/, 'frame count, frame time and cast frame from the metadata');
  assert.match(tool, /if \(m\.status !== 'approved'\)/);
  assert.match(tool, /const a = asset\(gender, hairstyle, hairColor, cast\.forgeAnimation, d\);/, 'the latest registered revision, SHA-256 checked');
  assert.doesNotMatch(tool, /writeFileSync\(path\.join\(root/, 'the Sprite Forge is only read');
  const generated = VANGUARD_ASSETS as unknown as { animations: Record<string, unknown>; casts: Record<string, unknown>; missingCasts: unknown[] };
  assert.deepEqual(Object.keys(generated.animations).sort(), [...VANGUARD_CLIP_IDS].sort(), 'the combat animations (weapon sets and unarmed)');
  assert.deepEqual(Object.keys(generated.casts), ['greatsword_cast', 'sword_shield_cast']);
  assert.ok(Array.isArray(generated.missingCasts));
});
