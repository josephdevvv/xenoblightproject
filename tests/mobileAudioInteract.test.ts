import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AUDIO_GESTURE_EVENTS, MobileAudioKeeper, type KeeperContext, type KeeperManager } from '../src/audio/MobileAudioRules';
import { DIALOGUE_NEXT_GAP_MS, DIALOGUE_REOPEN_GUARD_MS, interactStep, type InteractState } from '../src/ui/touch/InteractButton';

const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** A context like a mobile browser's: resume only works when the browser allows it (a real gesture). */
class FakeContext implements KeeperContext {
  state: string = 'suspended';
  allow = false;
  resumeCalls = 0;
  suspendCalls = 0;
  resume(): Promise<void> {
    this.resumeCalls++;
    if (!this.allow) return Promise.reject(new Error('NotAllowedError'));
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspendCalls++;
    this.state = 'suspended';
    return Promise.resolve();
  }
}

function setup(): { context: FakeContext; manager: KeeperManager & { locked: boolean }; keeper: MobileAudioKeeper; page: { hidden: boolean } } {
  const context = new FakeContext();
  const manager = { context, locked: true, unlocked: false };
  const page = { hidden: false };
  return { context, manager, keeper: new MobileAudioKeeper(manager, () => page.hidden), page };
}

test('mobile audio: a refused first resume is tried again on the next gesture; then Phaser lock is released once', async () => {
  const { context, manager, keeper } = setup();
  // the first touch (touchstart on Safari) is refused - Phaser alone would give up for good here
  keeper.gesture();
  await flush();
  assert.equal(context.state, 'suspended');
  assert.equal(keeper.refused, 1);
  assert.equal(manager.unlocked, false);
  // the next one (touchend) is a real gesture
  context.allow = true;
  keeper.gesture();
  await flush();
  assert.equal(context.state, 'running');
  assert.equal(manager.unlocked, true, 'Phaser releases its lock on its next update (music starts, effects play)');
  // running: further gestures do nothing at all (no resume spam, nothing played again)
  const calls = context.resumeCalls;
  keeper.gesture();
  keeper.gesture();
  await flush();
  assert.equal(context.resumeCalls, calls);
});

test('mobile audio: background suspends; coming back resumes at once when allowed, else on the next touch', async () => {
  const { context, manager, keeper, page } = setup();
  context.allow = true;
  keeper.gesture();
  await flush();
  manager.locked = false; // (Phaser's update took the release)
  manager.unlocked = false;
  // another app / the screen locks
  page.hidden = true;
  keeper.hidden();
  await flush();
  assert.equal(context.state, 'suspended');
  assert.equal(context.suspendCalls, 1);
  keeper.gesture(); // a hidden page never resumes
  await flush();
  assert.equal(context.state, 'suspended');
  // back: Android allows it at once
  page.hidden = false;
  keeper.shown();
  await flush();
  assert.equal(context.state, 'running');
  // iOS after a call / a locked screen: 'interrupted', and resume is refused until the player touches the screen
  context.state = 'interrupted';
  context.allow = false;
  keeper.shown();
  await flush();
  assert.equal(context.state, 'interrupted');
  context.allow = true;
  keeper.gesture();
  await flush();
  assert.equal(context.state, 'running');
  assert.equal(manager.unlocked, false, 'the lock was already released - nothing to do');
  // hidden while already suspended: nothing
  context.state = 'suspended';
  keeper.hidden();
  assert.equal(context.suspendCalls, 1);
});

test('mobile audio: wired on touch devices only; every gesture kind listened to; iOS plays with the silent switch on', () => {
  const main = read('src/main.ts');
  assert.match(main, /if \(touch\) installMobileAudio\(game\);/, 'desktop audio stays exactly as Phaser runs it');
  assert.ok(main.indexOf('installMobileAudio(game)') > main.indexOf('installSfx(game)'));
  for (const type of ['touchstart', 'touchend', 'pointerup', 'click', 'keydown']) assert.ok((AUDIO_GESTURE_EVENTS as readonly string[]).includes(type), type);
  const src = read('src/audio/MobileAudio.ts');
  assert.match(src, /new MobileAudioKeeper\(manager, \(\) => doc\.visibilityState === 'hidden'\)/);
  assert.match(src, /session\.type = 'playback';/);
  assert.match(src, /addEventListener\('visibilitychange', visibility\)/);
  assert.match(src, /addEventListener\('pagehide', hidden\)/);
  assert.match(src, /addEventListener\('pageshow', shown\)/);
  // the music never gets a second voice and effects are not queued while silent (unchanged players)
  assert.match(read('src/audio/Bgm.ts'), /this\.stop\(\); \/\/ never a second voice/);
  assert.match(read('src/audio/Sfx.ts'), /this\.manager\.locked \|\| this\.context\.state !== 'running'/);
});

const base: InteractState = { dialogueOpen: false, choicesShown: false, nowMs: 10_000, lastNextMs: -Infinity, closedAtMs: -Infinity };

test('Interact button: no conversation = its usual action; a conversation = NEXT; a question = an answer must be tapped', () => {
  assert.equal(interactStep(base), 'action');
  assert.equal(interactStep({ ...base, dialogueOpen: true }), 'next');
  assert.equal(interactStep({ ...base, dialogueOpen: true, choicesShown: true }), 'choose');
  assert.equal(interactStep({ ...base, dialogueOpen: true, choicesShown: true, lastNextMs: -Infinity }), 'choose');
});

test('Interact button: one line per tap (a double tap never skips), and no reopening right after a conversation closed', () => {
  const t = base.nowMs;
  assert.equal(interactStep({ ...base, dialogueOpen: true, lastNextMs: t - 40 }), 'wait');
  assert.equal(interactStep({ ...base, dialogueOpen: true, lastNextMs: t - DIALOGUE_NEXT_GAP_MS + 1 }), 'wait');
  assert.equal(interactStep({ ...base, dialogueOpen: true, lastNextMs: t - DIALOGUE_NEXT_GAP_MS }), 'next');
  assert.equal(interactStep({ ...base, closedAtMs: t }), 'ignore');
  assert.equal(interactStep({ ...base, closedAtMs: t - DIALOGUE_REOPEN_GUARD_MS + 1 }), 'ignore');
  assert.equal(interactStep({ ...base, closedAtMs: t - DIALOGUE_REOPEN_GUARD_MS }), 'action');
  assert.ok(DIALOGUE_NEXT_GAP_MS >= 200 && DIALOGUE_REOPEN_GUARD_MS >= DIALOGUE_NEXT_GAP_MS);
});

test('Interact button wiring: the same NEXT as the window; reaches past the dim layer; guards; desktop Space unchanged', () => {
  const dialogue = read('src/ui/dialogue/DialogueWindow.ts');
  assert.match(dialogue, /goOn\(\): boolean \{\s*if \(!this\.session \|\| this\.hooks\.choices\?\.step === this\.session\.step\) return false;\s*this\.advance\(\);/, 'the NEXT arrow step itself');
  assert.match(dialogue, /if \(fire\) this\.advance\(\);/, 'a tap on the window still goes on as before');
  const ui = read('src/scenes/GameUIScene.ts');
  assert.match(ui, /onAttack: \(\) => this\.pressInteract\(\),/);
  assert.match(ui, /if \(step === 'next' && dialogue\) \{\s*this\.dialogueNextAt = now;\s*dialogue\.goOn\(\);/);
  assert.match(ui, /if \(step === 'action' && this\.canOpenWindows\(\)\) this\.gameScene\(\)\?\.touchAction\(\);/);
  assert.match(ui, /if \(this\.leaveDialog\?\.isOpen \|\| this\.controlWindow\?\.isOpen \|\| this\.spotlightOverlay\?\.isActive\) return;/);
  // only a tap that landed on nothing but the dimming layer, on the button, and only while a conversation is open
  assert.match(ui, /!dialogue\?\.isModal \|\| !over\.every\(\(o\) => dialogue\.isDimLayer\(o\)\) \|\| !controls\.isOnAction\(p\)\) return;/);
  assert.match(ui, /if \(this\.dialogueWasOpen && !talking\) this\.dialogueClosedAt = this\.time\.now;/);
  // desktop Keyboard Only Space keeps its own path
  assert.match(ui, /if \(!e\.repeat && this\.canUseHotbar\(\)\) this\.gameScene\(\)\?\.touchAction\(\);/);
});
