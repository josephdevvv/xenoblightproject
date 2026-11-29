import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { BuffService } from '../src/combat/BuffService';
import { auraFinished, auraOpacity, BUFF_AURA_TIMING } from '../src/combat/vfx/BuffAuraTiming';
import { newCharacter } from './helpers/session';

const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('aura timing (global): normal opacity for 2 s after the cast, a 0.5 s fade to 0, then gone', () => {
  assert.deepEqual(BUFF_AURA_TIMING, { showMs: 2000, fadeMs: 500 });
  assert.deepEqual([0, 1000, 2000].map((t) => auraOpacity(t)), [1, 1, 1], 'full opacity while shown');
  assert.equal(auraOpacity(2250), 0.5, 'half way through the fade');
  assert.ok(Math.abs(auraOpacity(2125) - 0.75) < 1e-9);
  assert.equal(auraOpacity(2500), 0);
  assert.equal(auraOpacity(10_000), 0);
  assert.deepEqual([auraFinished(2499), auraFinished(2500)], [false, true], 'removed once the fade is over');
  // the timing is one setting for every aura and may be changed in one place
  assert.equal(auraOpacity(3000, { showMs: 3000, fadeMs: 1000 }), 1);
  assert.equal(auraOpacity(3500, { showMs: 3000, fadeMs: 1000 }), 0.5);
  assert.equal(auraOpacity(1, { showMs: 0, fadeMs: 0 }), 0, 'no fade: gone at once');
});

test('the buff keeps running after its aura is gone; a recast restarts both', () => {
  const c = newCharacter('Aura');
  BuffService.apply(c, 'war_cry', 10, 120_000);
  BuffService.update(c, BUFF_AURA_TIMING.showMs + BUFF_AURA_TIMING.fadeMs + 1);
  assert.ok(BuffService.has(c, 'war_cry'), 'still active long after the aura faded');
  assert.equal(BuffService.active(c)[0]!.remainingMs, 120_000 - 2501);
  const started: string[] = [];
  const off = BuffService.onChange((x, change) => x === c && change.started && started.push(change.started));
  BuffService.apply(c, 'war_cry', 10, 120_000);
  off();
  assert.deepEqual(started, ['war_cry'], 'the recast is announced: the aura replays');
  assert.equal(BuffService.active(c).length, 1, 'the buff is refreshed, never stacked');
  BuffService.clear(c);
});

test('wiring: cast / recast plays the aura, an ended buff removes it, the layer fades by frame time; nothing else uses it', () => {
  const layer = read('src/combat/vfx/BuffAuraLayer.ts');
  assert.match(layer, /play\(id: string\): void \{\s*if \(!isAuraId\(id\)\) return;\s*this\.stop\(id\);\s*this\.start\(id\);/, 'a recast replaces the aura showing: never two');
  assert.match(layer, /r\.elapsedMs \+= deltaMs;\s*if \(auraFinished\(r\.elapsedMs, this\.timing\)\) this\.stop\(r\.id\);/, 'faded out: its sprites are destroyed');
  assert.match(layer, /const opacity = auraOpacity\(r\.elapsedMs, this\.timing\);[^]*?\.setAlpha\(opacity\)/);
  assert.match(layer, /for \(const s of r\.sprites\) s\.destroy\(\);\s*this\.running\.delete\(id\);/);
  assert.match(layer, /private readonly timing: AuraTiming = BUFF_AURA_TIMING/, 'the global setting by default');
  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /if \(change\.started\) this\.auras\.play\(change\.started\);\s*this\.auras\.sync\(BuffService\.active\(this\.character\)\.map\(\(b\) => b\.id\)\);/);
  assert.match(scene, /this\.auras\.update\(delta\);/);
  // offensive skill effects and the healing effect keep their own timing
  for (const file of ['src/combat/vfx/VanguardVfxLayer.ts', 'src/combat/vfx/HealVfxLayer.ts', 'src/combat/vfx/SkillVfxLayer.ts', 'src/combat/vfx/AttackVfxLayer.ts']) assert.doesNotMatch(read(file), /BuffAuraTiming|auraOpacity/, file);
  // the buff mechanics are untouched by the aura (the aura only listens)
  assert.doesNotMatch(read('src/combat/BuffService.ts'), /Aura/);
});
