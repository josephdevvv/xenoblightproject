import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PLAYER_COMBAT_SETS } from '../src/characters/combat/PlayerCombatArt';
import { AttackLock, attackLockMs, targetStep, type TargetStep } from '../src/combat/AttackLock';
import { ATTACK_IMPACT_FRAME } from '../src/combat/AttackTiming';
import { PLAYER_ATTACKS, playerImpactDelayMs, playerSwingMs, swingTimeScale } from '../src/combat/PlayerAttacks';
import { NpcInteraction, type InteractingPlayer } from '../src/npcs/NpcInteraction';

const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const RANGE = 1.2;

test('attack lock length: the swing clip from its first frame to the end of its last, at the ASPD playback speed', () => {
  assert.equal(attackLockMs(800, 1), 800);
  assert.equal(attackLockMs(800, 2), 400, 'a faster swing is held for a shorter time');
  assert.equal(attackLockMs(800, 0), 800, 'a broken speed is treated as normal speed');
  assert.equal(attackLockMs(800, Number.NaN), 800);
  assert.equal(attackLockMs(0, 1), 0);
  assert.equal(attackLockMs(Number.NaN, 1), 0);
  // every appearance, attack and weapon clip: the lock covers the whole clip, never ends before the hit frame, and
  // never outlasts the attack interval (so it cannot delay the next swing: attack speed is unchanged)
  const sprites = [...Object.keys(PLAYER_COMBAT_SETS), 'char_male_bald_none_drifter', 'char_female_bald_none_drifter'];
  for (const spriteId of sprites) {
    for (const attack of Object.values(PLAYER_ATTACKS)) {
      for (const clip of ['dagger_thrust', 'unarmed_punch'] as const) {
        for (const interval of [2000, 1000, 800, 600, 400, 250]) {
          const swingMs = playerSwingMs(spriteId, attack, clip);
          const speed = swingTimeScale(swingMs, interval);
          const lock = attackLockMs(swingMs, speed);
          const hitAt = playerImpactDelayMs(spriteId, attack, clip) / speed;
          assert.ok(lock > hitAt, `${spriteId} ${attack.id} ${clip} @${interval}: the hit frame (${hitAt}) is inside the lock (${lock})`);
          assert.ok(lock <= interval + 1e-6, `${spriteId} ${attack.id} ${clip} @${interval}: the lock (${lock}) ends with the attack interval at the latest`);
          assert.ok(Math.abs(lock - Math.min(swingMs, interval)) < 1e-6, 'the whole clip at its playback speed');
        }
      }
    }
  }
  assert.ok(ATTACK_IMPACT_FRAME >= 1);
});

test('the lock is a clock: it holds for its length, ends exactly once, always runs out and can be cleared', () => {
  const lock = new AttackLock();
  assert.equal(lock.locked, false);
  assert.equal(lock.update(16), false, 'nothing to end while free');
  lock.lock(800);
  assert.equal(lock.locked, true);
  let ended = 0;
  let t = 0;
  for (; t < 5000 && lock.locked; t += 16) if (lock.update(16)) ended++;
  assert.equal(ended, 1, 'the end is reported once');
  assert.ok(t >= 800 && t < 800 + 32, `held for the whole swing (${t} ms)`);
  assert.equal(lock.update(16), false);
  // odd frame times never extend it or leave it stuck
  lock.lock(800);
  for (const d of [Number.NaN, -50, 0, Number.POSITIVE_INFINITY]) lock.update(d);
  assert.equal(lock.locked, true);
  assert.equal(lock.remaining, 800);
  assert.equal(lock.update(10_000), true, 'one long frame ends it');
  // a second lock while one runs never shortens it; nonsense is ignored
  lock.lock(800);
  lock.update(300);
  lock.lock(100);
  assert.equal(lock.remaining, 500);
  lock.lock(Number.NaN);
  assert.equal(lock.remaining, 500);
  // death / respawn
  lock.clear();
  assert.equal(lock.locked, false);
  assert.equal(lock.update(16), false, 'a cleared lock reports no "swing is over"');
});

test('attack loop: held in a swing whatever the distance; afterwards attack, wait or chase by the distance then', () => {
  assert.equal(targetStep({ locked: true, distance: 0.5, range: RANGE, cooldownMs: 0 }), 'hold', 'no second swing in a swing');
  assert.equal(targetStep({ locked: true, distance: 9, range: RANGE, cooldownMs: 0 }), 'hold', 'no chase in a swing');
  assert.equal(targetStep({ locked: false, distance: 0.5, range: RANGE, cooldownMs: 0 }), 'attack');
  assert.equal(targetStep({ locked: false, distance: RANGE, range: RANGE, cooldownMs: 0 }), 'attack', 'the edge of reach is in reach');
  assert.equal(targetStep({ locked: false, distance: 0.5, range: RANGE, cooldownMs: 120 }), 'wait');
  assert.equal(targetStep({ locked: false, distance: RANGE + 0.01, range: RANGE, cooldownMs: 0 }), 'chase');
  assert.equal(targetStep({ locked: false, distance: 9, range: RANGE, cooldownMs: 500 }), 'chase');
});

/**
 * The combat loop in small (the same order as CombatSystem.update): clock -> lock -> target step. `distanceAt(t)` is
 * where the monster is. Returns what happened each frame.
 */
function simulate(o: { swingMs: number; intervalMs: number; totalMs: number; distanceAt: (t: number) => number; dieAt?: number }): { t: number; step: TargetStep | 'dead'; swingStart: boolean; swingEnd: boolean }[] {
  const lock = new AttackLock();
  const frame = 16;
  let cooldown = 0;
  const log: { t: number; step: TargetStep | 'dead'; swingStart: boolean; swingEnd: boolean }[] = [];
  for (let t = 0; t <= o.totalMs; t += frame) {
    cooldown = Math.max(0, cooldown - frame);
    const swingEnd = lock.update(frame);
    if (o.dieAt !== undefined && t >= o.dieAt) {
      lock.clear(); // death overrides the lock
      log.push({ t, step: 'dead', swingStart: false, swingEnd: false });
      continue;
    }
    const step = targetStep({ locked: lock.locked, distance: o.distanceAt(t), range: RANGE, cooldownMs: cooldown });
    if (step === 'attack') {
      cooldown = o.intervalMs;
      lock.lock(attackLockMs(o.swingMs, swingTimeScale(o.swingMs, o.intervalMs)));
    }
    log.push({ t, step, swingStart: step === 'attack', swingEnd });
  }
  return log;
}

test('moving monster: it leaves reach in the swing - no chase until the last frame, then chase only if still out of reach', () => {
  // out of reach from 200 ms on and it stays away
  const away = simulate({ swingMs: 800, intervalMs: 1000, totalMs: 1600, distanceAt: (t) => (t < 200 ? 1 : 3) });
  assert.equal(away[0]!.step, 'attack');
  const during = away.filter((f) => f.t > 0 && f.t < 800);
  assert.ok(during.every((f) => f.step === 'hold'), 'held for the whole swing although the monster walked away');
  const end = away.find((f) => f.swingEnd)!;
  assert.ok(end.t >= 800 && end.t <= 816, `the swing ends by the clock (${end.t})`);
  assert.equal(end.step, 'chase', 'rechecked on that frame: still out of reach, so now it is followed');
  assert.equal(away.filter((f) => f.swingStart).length, 1, 'no swing at a monster out of reach');

  // it steps out and is back in reach before the swing is over: never chased, the next swing follows by the interval
  const back = simulate({ swingMs: 800, intervalMs: 1000, totalMs: 2000, distanceAt: (t) => (t >= 200 && t < 700 ? 3 : 1) });
  assert.ok(back.every((f) => f.step !== 'chase'), 'no chase at all');
  assert.deepEqual(back.filter((f) => f.swingStart).map((f) => f.t), [0, 1008], 'attack speed unchanged');
  assert.ok(back.filter((f) => f.t > 816 && f.t < 1008).every((f) => f.step === 'wait'), 'between the swings: standing, facing it');
});

test('no duplicate swings, no early cut, never stuck: fast and slow attack speeds, and death', () => {
  for (const intervalMs of [2000, 1000, 800, 500, 300]) {
    const log = simulate({ swingMs: 800, intervalMs, totalMs: 8000, distanceAt: () => 1 });
    const starts = log.filter((f) => f.swingStart).map((f) => f.t);
    const ends = log.filter((f) => f.swingEnd).map((f) => f.t);
    assert.ok(starts.length >= 3, `${intervalMs}: it keeps attacking`);
    // one swing at a time: every swing ended before (or on the frame) the next one starts
    for (let i = 1; i < starts.length; i++) {
      assert.ok(ends[i - 1] !== undefined && ends[i - 1]! <= starts[i]!, `${intervalMs}: swing ${i} starts after swing ${i - 1} is over`);
      const gap = starts[i]! - starts[i - 1]!;
      assert.ok(gap >= intervalMs && gap < intervalMs + 32, `${intervalMs}: one swing per attack interval (${gap})`);
    }
    // each swing is held for the whole clip at its speed
    const held = Math.min(800, intervalMs);
    for (let i = 0; i < ends.length; i++) assert.ok(ends[i]! - starts[i]! >= held - 1e-6 && ends[i]! - starts[i]! < held + 32, `${intervalMs}: held ${ends[i]! - starts[i]!}`);
  }
  // death in the middle of a swing: free at once, no "swing over" afterwards, nothing left running
  const dead = simulate({ swingMs: 800, intervalMs: 1000, totalMs: 1600, distanceAt: () => 1, dieAt: 300 });
  assert.ok(dead.filter((f) => f.t >= 300).every((f) => f.step === 'dead' && !f.swingEnd && !f.swingStart));
});

test('an NPC asked for during a swing waits for it: the conversation starts when the swing is over', () => {
  const npc = { position: { x: 1, y: 0 } };
  let free = false;
  const talks: unknown[] = [];
  const calls: string[] = [];
  const player: InteractingPlayer = {
    getTilePosition: () => ({ x: 0, y: 0 }),
    moveTo: () => (calls.push('moveTo'), true),
    stopPath: () => void calls.push('stopPath'),
    hasPath: () => false,
    faceTowards: () => void calls.push('face'),
  };
  const i = new NpcInteraction(player, (n) => talks.push(n), () => free);
  assert.equal(i.request(npc), true);
  assert.equal(talks.length, 0, 'in range, but the swing is still playing');
  assert.deepEqual(calls, [], 'no turn, no stop while held');
  for (let k = 0; k < 10; k++) i.update();
  assert.equal(talks.length, 0);
  assert.equal(i.target, npc, 'the request is kept');
  free = true;
  i.update();
  assert.deepEqual(talks, [npc]);
  assert.equal(i.target, null);
  // without a swing nothing changed: in range starts at once
  const direct: unknown[] = [];
  new NpcInteraction(player, (n) => direct.push(n)).request(npc);
  assert.equal(direct.length, 1);
});

test('wiring: the swing locks the character; chase, turn and the next swing wait; death overrides; nothing cuts the clip', () => {
  const combat = read('src/combat/CombatSystem.ts');
  // a swing starts: locked for the clip's length at its speed, held in place, then the clip plays; the hit frame as before
  const swing = combat.slice(combat.indexOf('private playerAttack('), combat.indexOf('private resolvePendingHits('));
  const order = ['this.attackCooldownMs = stats.attackIntervalMs;', 'const speed = swingTimeScale(playerSwingMs(this.spriteId, attack, clip), stats.attackIntervalMs);', 'this.attackLock.lock(attackLockMs(playerSwingMs(this.spriteId, attack, clip), speed));', 'this.player.hold(true);', "this.player.actions.play('attack', facing, speed, clip);", 'const impactMs = playerImpactDelayMs(this.spriteId, attack, clip) / speed;', 'this.pendingHits.push({ target, attack, at: this.elapsed + impactMs });'].map((s) => swing.indexOf(s));
  assert.ok(order.every((x) => x >= 0) && order.every((x, k) => k === 0 || x > order[k - 1]!), `order ${order}`);
  // the attack loop: the lock decides before distance does; in a swing nothing is asked of the player
  const loop = combat.slice(combat.indexOf('private updateTarget('), combat.indexOf('private playerAttack('));
  assert.match(loop, /const step = targetStep\(\{ locked: this\.attackLock\.locked, distance: dist, range: stats\.attackRange, cooldownMs: this\.attackCooldownMs \}\);/);
  const hold = loop.indexOf("if (step === 'hold') return;");
  assert.ok(hold > 0 && hold < loop.indexOf('this.player.faceTowards(tp);') && hold < loop.indexOf('this.approach(t, stats.attackRange)') && hold < loop.indexOf('this.playerAttack(t, stats)'), 'no turn, no chase, no swing before the lock is asked');
  // the clock: every frame, also while a conversation is open; the end frees the player and rechecks at once
  const update = combat.slice(combat.indexOf('  update(deltaMs: number): void {'), combat.indexOf('private startPendingVfx('));
  assert.ok(update.indexOf('if (this.attackLock.update(deltaMs)) this.endSwing();') < update.indexOf('if (this.defeated) return;'), 'the lock runs before anything can return early');
  assert.match(combat, /private endSwing\(\): void \{\s*this\.player\.hold\(false\);\s*this\.repathMs = 0;[^\n]*\n\s*if \(!this\.defeated\) this\.onSwingEnd\?\.\(\);/);
  // changing or dropping the target never cuts the swing or its hit
  const clear = combat.slice(combat.indexOf('  clearTarget(): void {'), combat.indexOf('  isSwinging(): boolean {'));
  assert.doesNotMatch(clear, /pendingHits|actions\.reset|attackLock|hold\(/, 'clearTarget leaves the swing alone');
  assert.match(combat, /if \(this\.target === monster\) this\.clearTarget\(\);/, 'a kill by a swing on the old target keeps the new target');
  // death and respawn: hit, effect, lock and hold are gone at once
  assert.match(combat, /private dropSwing\(\): void \{\s*this\.pendingHits = \[\];\s*this\.pendingVfx = \[\];\s*this\.attackLock\.clear\(\);\s*this\.player\.hold\(false\);/);
  const defeat = combat.slice(combat.indexOf('private defeat(): void {'), combat.indexOf('respawnAt(point: Point): void {'));
  assert.match(defeat, /this\.dropSwing\(\);[\s\S]*this\.player\.actions\.reset\?\.\(\);\s*this\.player\.halt\(\);/);
  assert.match(combat.slice(combat.indexOf('respawnAt(point: Point): void {')), /this\.dropSwing\(\);[\s\S]*this\.player\.actions\.reset\?\.\(\);/);
  assert.equal((combat.match(/this\.dropSwing\(\);/g) ?? []).length, 2, 'only death and respawn drop a swing');
  // hit validation is where it was: reach is checked on the hit frame, a miss still provokes
  const hit = combat.slice(combat.indexOf('private resolvePlayerHit('), combat.indexOf('private onKill('));
  assert.match(hit, /const inReach = Math\.hypot\(target\.position\.x - me\.x, target\.position\.y - me\.y\) <= stats\.attackRange \+ CONTACT_SLACK;/);
  assert.doesNotMatch(hit, /attackLock/);
  // being held never protects the player
  assert.doesNotMatch(combat.slice(combat.indexOf('private resolveMonsterHit('), combat.indexOf('private flashPlayer(')), /attackLock/);

  // the player: held = no step, no turn, idle at once (the walk cycle never takes the sprite back); the path is kept
  const player = read('src/player/PlayerController.ts');
  assert.match(player, /if \(this\.held\) \{\s*this\.state = 'idle';\s*this\.syncView\(\);\s*return;\s*\}\s*const moved = this\.steering \?/);
  assert.match(player, /hold\(on: boolean\): void \{\s*this\.held = on;\s*if \(on\) this\.state = 'idle';\s*\}/);
  const holdBody = player.slice(player.indexOf('hold(on: boolean): void {'), player.indexOf('isHeld(): boolean {'));
  assert.doesNotMatch(holdBody, /stopPath|steering = null|path = \[\]/, 'what was asked for is kept');
  // the animator's own rules, unchanged: walking hands the sprite back, a hit reaction never cuts an attack
  const animator = read('src/characters/combat/PlayerCombatAnimator.ts');
  assert.match(animator, /if \(clip === 'hit_reaction' && this\.acting && this\.acting !== 'hit_reaction'\) return false;/);

  // the scene: Self-Heal asked for in a swing waits for its last frame and comes before the next swing; Auto Combat too
  const scene = read('src/scenes/GameScene.ts');
  const cast = scene.slice(scene.indexOf('private castSelfSkill('), scene.indexOf('private castQueuedSelfSkill('));
  const castOrder = ["!this.canPerform('cast')", "return 'hpFull';", 'if (this.combat.isSwinging()) {', 'this.queuedSelfCast = id;', 'if (!this.activateSkill(id)) return'].map((s) => cast.indexOf(s));
  assert.ok(castOrder.every((x) => x >= 0) && castOrder.every((x, k) => k === 0 || x > castOrder[k - 1]!), `nothing is paid while it waits: ${castOrder}`);
  assert.match(scene, /this\.combat\.onSwingEnd = \(\) => this\.castQueuedSelfSkill\(\);/);
  assert.match(scene, /private castQueuedSelfSkill\(\): void \{\s*const id = this\.queuedSelfCast;\s*this\.queuedSelfCast = null;\s*if \(id && this\.death\.life\.isAlive\(\)\) this\.castSelfSkill\(id\);/);
  assert.match(scene, /return result === null \|\| result === 'queued';/, 'Auto Combat: a queued heal is this tick\'s recovery');
  assert.match(scene, /if \(!alive\) this\.queuedSelfCast = null;/, 'death drops it');
  assert.match(scene, /new NpcInteraction<NpcEntity>\(this\.player, \(npc\) => this\.talkTo\(npc\), \(\) => !this\.combat\.isSwinging\(\)\);/);
  assert.match(scene, /if \(!this\.combat\.isSwinging\(\)\) this\.player\.actions\.reset\?\.\(\);/, 'switching Auto Play off never cuts a swing');
  // manual and Auto Combat give the same commands (CombatSystem), so both are held by the one lock
  assert.match(scene, /attack: \(m\) => \{\s*this\.npcInteraction\.cancel\(\);\s*this\.combat\.attack\(m\);/);
  assert.match(scene, /moveTo: \(p\) => this\.combat\.moveTo\(p\),/);
});
