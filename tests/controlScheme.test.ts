import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { CONTROL_SCHEMES, DEFAULT_CONTROL_SCHEME, isControlScheme, needsControlChoice, usesKeyboardMovement, usesTargetLock } from '../src/settings/ControlScheme';
import { chosenControlScheme, getControlScheme, onControlSchemeChange, setControlScheme, useControlSchemeStorage } from '../src/settings/ControlSchemeSetting';
import { loadSettings, saveSettings, SETTINGS_STORAGE_KEY, type SettingsStorage } from '../src/settings/SettingsStore';
import { setUiScale, useUiScaleStorage } from '../src/settings/UiScaleSetting';
import { ACTION_KEY, isMoveKey, MOVE_KEYS, MoveKeys } from '../src/input/KeyboardControls';
import { needsAim, resolveLockedCast, tileOf, type SkillAim } from '../src/skills/SkillTargeting';
import { needsTarget, SKILL_DEFINITIONS, SKILL_IDS } from '../src/skills/SkillDefinitions';
import { chooseTouchTarget, TARGET_LOCK_RANGE } from '../src/combat/TouchTargeting';
import { POTION_KEY_LABEL, potionSlotOfKey } from '../src/hotbar/PotionSlots';
import { hotbarSlotOfKey } from '../src/hotbar/Hotbar';
import { isGameKey, isHotkeyPress } from '../src/ui/input/typing';
import { findMissingTranslations, initLanguage, onLanguageChange, setKeyboardWording, setLanguage, setTouchWording, translate } from '../src/i18n';
import { CONTROL_WINDOW, controlCardRects, controlWindowHeight } from '../src/ui/ControlSchemeLayout';
import { WINDOW_SPACE } from '../src/ui/layout/UiScale';
import { BANNER_ICONS } from '../src/ui/tutorial/HintBannerLayout';

const read = (f: string): string => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const memory = (): SettingsStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
/** Screen direction of a ground (tile-space) vector: 2:1 isometric. */
const toScreen = (g: { x: number; y: number }): { x: number; y: number } => ({ x: g.x - g.y, y: (g.x + g.y) / 2 });
const key = (over: Partial<{ repeat: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean; isComposing: boolean; target: unknown }> = {}) => ({
  repeat: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  isComposing: false,
  target: null,
  ...over,
});

test('control schemes: two of them; the first-time choice is desktop only; the keys and the target lock follow the scheme', () => {
  assert.deepEqual([...CONTROL_SCHEMES], ['mouse_keyboard', 'keyboard_only']);
  assert.equal(DEFAULT_CONTROL_SCHEME, 'mouse_keyboard', 'until chosen: the controls desktop always had');
  for (const s of CONTROL_SCHEMES) assert.ok(isControlScheme(s));
  for (const bad of ['', 'touch', 'KEYBOARD_ONLY', null, undefined, 1, {}]) assert.equal(isControlScheme(bad), false, String(bad));
  // first-time selection: desktop, never chosen
  assert.equal(needsControlChoice(false, null), true);
  assert.equal(needsControlChoice(false, 'mouse_keyboard'), false);
  assert.equal(needsControlChoice(false, 'keyboard_only'), false);
  for (const chosen of [null, ...CONTROL_SCHEMES]) assert.equal(needsControlChoice(true, chosen), false, 'never on mobile');
  // W A S D / Space: desktop Keyboard Only only
  assert.equal(usesKeyboardMovement(false, 'keyboard_only'), true);
  assert.equal(usesKeyboardMovement(false, 'mouse_keyboard'), false);
  for (const s of CONTROL_SCHEMES) assert.equal(usesKeyboardMovement(true, s), false, 'mobile keeps its joystick');
  // the automatic target lock: mobile always, desktop in Keyboard Only
  assert.equal(usesTargetLock(false, 'keyboard_only'), true);
  assert.equal(usesTargetLock(false, 'mouse_keyboard'), false, 'the mouse targets there');
  for (const s of CONTROL_SCHEMES) assert.equal(usesTargetLock(true, s), true);
});

test('control scheme setting: saved in the local settings record, restored after a restart, kept by the other settings', () => {
  const store = memory();
  assert.equal(loadSettings(store).controlScheme, null, 'nothing saved: never chosen');
  saveSettings({ language: 'en', uiScale: null, controlScheme: null }, store);
  assert.deepEqual(JSON.parse(store.data.get(SETTINGS_STORAGE_KEY)!), { version: 2, language: 'en' }, 'never chosen is not written');
  saveSettings({ language: 'en', uiScale: 120, controlScheme: 'keyboard_only' }, store);
  assert.deepEqual(JSON.parse(store.data.get(SETTINGS_STORAGE_KEY)!), { version: 2, language: 'en', uiScale: 120, controlScheme: 'keyboard_only' });
  assert.deepEqual(loadSettings(store), { language: 'en', uiScale: 120, controlScheme: 'keyboard_only' });
  for (const raw of ['{"version":2,"language":"th","controlScheme":"gamepad"}', '{"version":2,"language":"th","controlScheme":5}', '{"version":1,"language":"th","uiScale":100}', 'not json']) {
    store.setItem(SETTINGS_STORAGE_KEY, raw);
    assert.equal(loadSettings(store).controlScheme, null, raw);
  }

  const s = memory();
  useControlSchemeStorage(s);
  useUiScaleStorage(s);
  const heard: string[] = [];
  const off = onControlSchemeChange((scheme) => heard.push(scheme));
  assert.equal(chosenControlScheme(), null);
  assert.equal(getControlScheme(), 'mouse_keyboard', 'the default while the first-time window asks');
  setControlScheme('mouse_keyboard');
  assert.deepEqual(heard, ['mouse_keyboard'], 'a first choice is announced even when it is the default');
  assert.equal(chosenControlScheme(), 'mouse_keyboard');
  setControlScheme('mouse_keyboard');
  assert.deepEqual(heard, ['mouse_keyboard'], 'no change: nothing announced');
  setControlScheme('keyboard_only');
  setControlScheme('bogus' as never);
  assert.deepEqual(heard, ['mouse_keyboard', 'keyboard_only']);
  assert.equal(loadSettings(s).controlScheme, 'keyboard_only', 'saved');
  // a restart: read back from the store
  useControlSchemeStorage(s);
  assert.equal(getControlScheme(), 'keyboard_only');
  assert.equal(needsControlChoice(false, chosenControlScheme()), false, 'never asked again');
  // the language and the UI scale save the same record: the scheme stays; and the scheme keeps them
  initLanguage(s);
  setLanguage('en');
  setUiScale(125);
  assert.deepEqual(loadSettings(s), { language: 'en', uiScale: 125, controlScheme: 'keyboard_only' });
  setControlScheme('mouse_keyboard');
  assert.deepEqual(loadSettings(s), { language: 'en', uiScale: 125, controlScheme: 'mouse_keyboard' }, 'switched back without a restart');
  off();
  setLanguage('th');
  initLanguage(null);
  useControlSchemeStorage(null);
  useUiScaleStorage(null);
});

test('W A S D: screen directions, diagonals with two keys, never faster than a straight walk; opposite keys cancel', () => {
  assert.deepEqual(Object.keys(MOVE_KEYS).sort(), ['KeyA', 'KeyD', 'KeyS', 'KeyW']);
  assert.equal(ACTION_KEY, 'Space');
  for (const code of ['Space', 'KeyQ', 'KeyE', 'ArrowUp', 'w', 'W', '']) assert.equal(isMoveKey(code), false, code);
  const dir = (...codes: string[]): { x: number; y: number } | null => {
    const keys = new MoveKeys();
    for (const c of codes) keys.press(c);
    return keys.direction();
  };
  // as seen on SCREEN: W up, S down, A left, D right
  const expected: Record<string, [number, number]> = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
  for (const [code, [sx, sy]] of Object.entries(expected)) {
    const s = toScreen(dir(code)!);
    assert.equal(Math.sign(Math.round(s.x * 1e6)), sx, `${code}: screen x`);
    assert.equal(Math.sign(Math.round(s.y * 1e6)), sy, `${code}: screen y`);
  }
  // diagonals: both screen components, one ground unit of speed like every straight walk
  const combos: [string[], [number, number]][] = [[['KeyW', 'KeyD'], [1, -1]], [['KeyW', 'KeyA'], [-1, -1]], [['KeyS', 'KeyD'], [1, 1]], [['KeyS', 'KeyA'], [-1, 1]]];
  for (const [codes, [sx, sy]] of combos) {
    const s = toScreen(dir(...codes)!);
    assert.deepEqual([Math.sign(s.x), Math.sign(s.y)], [sx, sy], codes.join('+'));
  }
  for (const codes of [['KeyW'], ['KeyA'], ['KeyS'], ['KeyD'], ...combos.map(([c]) => c)]) {
    const g = dir(...codes)!;
    assert.ok(Math.abs(Math.hypot(g.x, g.y) - 1) < 1e-9, `${codes.join('+')}: unit length - the walk's own speed, diagonal or not`);
  }
  assert.equal(dir(), null);
  assert.equal(dir('KeyW', 'KeyS'), null, 'opposite keys cancel');
  assert.equal(dir('KeyA', 'KeyD'), null);
  assert.deepEqual(dir('KeyW', 'KeyS', 'KeyA'), dir('KeyA'), 'three keys: the pair cancels');
  assert.equal(dir('KeyW', 'KeyA', 'KeyS', 'KeyD'), null);
  // held state: auto-repeat is harmless, release and clear let go
  const keys = new MoveKeys();
  assert.equal(keys.press('KeyW'), true);
  assert.equal(keys.press('KeyW'), true);
  assert.equal(keys.press('Space'), false, 'not a movement key');
  assert.equal(keys.press('KeyQ'), false);
  keys.press('KeyD');
  keys.release('KeyW');
  assert.deepEqual(keys.direction(), dir('KeyD'));
  assert.equal(keys.any, true);
  keys.clear();
  assert.equal(keys.any, false);
  assert.equal(keys.direction(), null);
});

test('keys: no conflict - Q HP potion, E SP potion (W walks), 1-8 the hotbar; nothing while typing or with Ctrl / Alt / Meta', () => {
  assert.deepEqual(POTION_KEY_LABEL, { hp: 'Q', sp: 'E' });
  assert.deepEqual([potionSlotOfKey('KeyQ'), potionSlotOfKey('KeyE')], ['hp', 'sp']);
  for (const code of [...Object.keys(MOVE_KEYS), ACTION_KEY]) {
    assert.equal(potionSlotOfKey(code), null, `${code} is no potion key`);
    assert.equal(hotbarSlotOfKey(code), -1, `${code} is no hotbar key`);
  }
  for (const code of ['KeyQ', 'KeyE', 'Digit1', 'Digit8', 'KeyI', 'KeyK', 'KeyT', 'KeyP', 'KeyX']) assert.equal(isMoveKey(code) || code === ACTION_KEY, false, `${code} keeps its own job`);
  // a held movement key repeats: that still counts; a hotkey fires once
  assert.equal(isGameKey(key({ repeat: true }), null), true);
  assert.equal(isHotkeyPress(key({ repeat: true }), null), false);
  assert.equal(isHotkeyPress(key(), null), true);
  for (const mod of ['ctrlKey', 'altKey', 'metaKey', 'isComposing'] as const) assert.equal(isGameKey(key({ [mod]: true }), null), false, mod);
  // typing: the name field, any text input, a text area, an editable element
  for (const focused of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'input' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { isContentEditable: true }]) {
    assert.equal(isGameKey(key(), focused), false, JSON.stringify(focused));
    assert.equal(isGameKey(key({ target: focused }), null), false);
  }
  assert.equal(isGameKey(key(), { tagName: 'CANVAS' }), true);
  assert.equal(isGameKey(key(), { tagName: 'INPUT', type: 'range' }), true, 'not a text input');
});

test('target lock: 8 tiles for Keyboard Only and mobile; acquiring a target never reaches further than the weapon or a skill', () => {
  assert.equal(TARGET_LOCK_RANGE, 8);
  type M = { id: string };
  const near: M = { id: 'near' };
  const far: M = { id: 'far' };
  const me = { x: 10, y: 10 };
  const at = (ref: M, d: number, alive = true) => ({ ref, position: { x: me.x + d, y: me.y }, alive });
  assert.equal(chooseTouchTarget<M>(null, null, [at(far, 8), at(near, 3)], me), near, 'the nearest living monster');
  assert.equal(chooseTouchTarget<M>(null, null, [at(far, 8)], me), far, 'acquired at 8 tiles');
  assert.equal(chooseTouchTarget<M>(null, null, [at(far, 8.01)], me), null, 'not beyond');
  assert.equal(chooseTouchTarget<M>(far, null, [at(far, 7), at(near, 1)], me), far, 'kept while valid and inside the radius');
  assert.equal(chooseTouchTarget<M>(far, null, [at(far, 8.5), at(near, 6)], me), near, 'left the radius: another is acquired');
  assert.equal(chooseTouchTarget<M>(far, null, [at(far, 2, false), at(near, 6)], me), near, 'died: another is acquired');
  assert.equal(chooseTouchTarget<M>(far, null, [at(near, 6)], me), near, 'disappeared: another is acquired');
  assert.equal(chooseTouchTarget<M>(far, null, [at(far, 2, false)], me), null, 'nothing left');
  // the lock is a selection, never a reach: a skill is cast only inside its own cast range
  const earthshatter: SkillAim = { targeting: 'ground', castRange: 3 }; // example data only - the skill does not exist
  assert.deepEqual(resolveLockedCast(earthshatter, at(far, 7), me), { ok: false, problem: 'outOfRange' }, 'locked at 7 tiles, cast range 3: refused');
  assert.deepEqual(resolveLockedCast(earthshatter, at(far, 3), me), { ok: true, aim: 'ground', target: far, tile: { x: 13, y: 10 } });
  // no skill definition borrows the lock radius
  for (const id of SKILL_IDS) assert.notEqual(SKILL_DEFINITIONS[id].castRange, TARGET_LOCK_RANGE, id);
  const combat = read('src/combat/CombatSystem.ts');
  assert.doesNotMatch(combat, /TARGET_LOCK_RANGE|TouchTargeting/, 'the weapon reach never reads the lock radius');
});

test('skill targeting is data: enemy / direction / ground use the locked monster, self skills need none; invalid casts are refused first', () => {
  type M = { id: string };
  const m: M = { id: 'm' };
  const me = { x: 4.5, y: 4.5 };
  const locked = { ref: m, position: { x: 6.7, y: 5.2 }, alive: true };
  assert.deepEqual([needsAim('enemy'), needsAim('direction'), needsAim('ground'), needsAim('self'), needsAim('self_area')], [true, true, true, false, false]);
  // self-targeted skills, buffs and self-centred AoE: unchanged - no target needed, the lock is ignored
  for (const targeting of ['self', 'self_area'] as const) {
    assert.deepEqual(resolveLockedCast({ targeting }, null, me), { ok: true, aim: 'self' });
    assert.deepEqual(resolveLockedCast({ targeting, castRange: 1 }, locked, me), { ok: true, aim: 'self' });
  }
  // single target: the locked monster
  assert.deepEqual(resolveLockedCast({ targeting: 'enemy' }, locked, me), { ok: true, aim: 'enemy', target: m });
  // directional: face the locked monster first
  assert.deepEqual(resolveLockedCast({ targeting: 'direction', castRange: 5 }, locked, me), { ok: true, aim: 'direction', target: m, towards: { x: 6.7, y: 5.2 } });
  // ground: the locked monster's tile instead of the mouse
  assert.deepEqual(resolveLockedCast({ targeting: 'ground', castRange: 3 }, locked, me), { ok: true, aim: 'ground', target: m, tile: { x: 6, y: 5 } });
  assert.deepEqual(tileOf({ x: 6.99, y: 5.01 }), { x: 6, y: 5 });
  // refused: no target, a dead target, beyond the skill's own cast range (exactly at the range still casts)
  // (a directional skill is never refused: it goes off in the caster's facing without a lock, towards the locked
  // monster however far it is - tests/skillTargeting.test.ts)
  assert.deepEqual(resolveLockedCast({ targeting: 'direction', castRange: 3 }, null, me), { ok: true, aim: 'direction', target: null, towards: null });
  assert.deepEqual(resolveLockedCast({ targeting: 'direction', castRange: 3 }, { ...locked, alive: false }, me), { ok: true, aim: 'direction', target: null, towards: null });
  assert.equal(resolveLockedCast({ targeting: 'direction', castRange: 2 }, locked, me).ok, true);
  for (const targeting of ['enemy', 'ground'] as const) {
    assert.deepEqual(resolveLockedCast({ targeting, castRange: 3 }, null, me), { ok: false, problem: 'noTarget' });
    assert.deepEqual(resolveLockedCast({ targeting, castRange: 3 }, { ...locked, alive: false }, me), { ok: false, problem: 'noTarget' });
    assert.deepEqual(resolveLockedCast({ targeting, castRange: 2 }, locked, me), { ok: false, problem: 'outOfRange' });
    assert.equal(resolveLockedCast({ targeting, castRange: 3 }, { ...locked, position: { x: 7.5, y: 4.5 } }, me).ok, true);
  }
  // the existing skills state their mode: Power Thrust on a monster (no range of its own: delivered by the normal attack,
  // which walks into weapon reach), Heal on the caster
  assert.equal(SKILL_DEFINITIONS.drifter_lv1.targeting, 'enemy');
  assert.equal(SKILL_DEFINITIONS.drifter_lv1.castRange, undefined);
  assert.equal(SKILL_DEFINITIONS.drifter_heal.targeting, 'self');
  assert.deepEqual(SKILL_IDS.slice(0, 2).map((id) => needsTarget(SKILL_DEFINITIONS[id])), [true, false]);
  // the Vanguard's skills state theirs the same way: single target, directional, ground (cast range 3), self area, self
  assert.deepEqual(SKILL_IDS, ['drifter_lv1', 'drifter_heal', 'cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave', 'war_cry', 'iron_will']);
  assert.deepEqual(SKILL_IDS.slice(2).map((id) => SKILL_DEFINITIONS[id].targeting), ['enemy', 'direction', 'ground', 'enemy', 'direction', 'self_area', 'self', 'self']);
  assert.equal(SKILL_DEFINITIONS.earthshatter.castRange, 3);
  // the scene refuses before anything is paid: the notice, then return - activateSkill (SP, cooldown) is only in the casts
  const game = read('src/scenes/GameScene.ts');
  assert.match(game, /if \(!cast\.ok\) notify\(cast\.problem === 'outOfRange' \? 'notifications\.outOfRange' : 'notifications\.noTarget'\);\n\s+else if \(\(cast\.aim === 'enemy' \|\| cast\.aim === 'ground'\) && this\.canPerform\('attack'\)\) \{/);
  assert.match(game, /this\.notifyCastProblem\(this\.castWeaponSkillOn\(id, cast\.aim === 'ground' \? \{ target: cast\.target, tile: cast\.tile \} : \{ target: cast\.target \}\)\);/, 'ground: the locked monster\'s tile');
  assert.match(game, /this\.castAttackSkill\(id, cast\.target\);/);
  assert.match(game, /return this\.combat\.useSkill\(def\.attackId, \(\) => this\.activateSkill\(id\)\);/, 'SP and cooldown only when the swing really goes off');
});

test('wording: hints follow the scheme in Thai and English; the SP potion is on E everywhere; mobile wording is untouched', () => {
  initLanguage(null);
  assert.deepEqual(findMissingTranslations(), { th: [], en: [] });
  for (const lang of ['th', 'en'] as const) {
    setLanguage(lang);
    setTouchWording(false);
    setKeyboardWording(false);
    const mouse = translate('hints.clickToMove');
    assert.match(mouse, /คลิกซ้าย|Left-click/, `${lang}: Mouse + Keyboard keeps the left-click hint`);
    setKeyboardWording(true);
    const keys = translate('hints.clickToMove');
    assert.notEqual(keys, mouse);
    assert.match(keys, /W A S D/, lang);
    assert.match(keys, /Space/, lang);
    assert.doesNotMatch(keys, /[Cc]lick|คลิก|เมาส์|mouse/, `${lang}: no mouse words in Keyboard Only`);
    // keys without a keyboard version are unchanged
    const same = ['death.title', 'potionTutorial.assignHotkey', 'levelTutorial.assign', 'autoPlay.spRecovery', 'navigateTutorial.click'];
    const withKeys = same.map((k) => translate(k));
    setKeyboardWording(false);
    assert.deepEqual(same.map((k) => translate(k)), withKeys);
    // both desktop schemes: HP on Q, SP on E - never W
    assert.match(translate('autoPlay.hpPotion'), /Q\)/, lang);
    assert.match(translate('autoPlay.spRecovery'), /E\)/, lang);
    assert.match(translate('levelTutorial.assign'), /\bE\)/, lang);
    for (const k of ['autoPlay.spRecovery', 'levelTutorial.assign', 'controls.mouse_keyboard.keys', 'controls.keyboard_only.keys']) assert.doesNotMatch(translate(k), /\bW\)|ปุ่ม W|on W\b/, `${lang} ${k}`);
    // the selection window and the Settings row
    for (const k of ['settings.controlsLabel', 'controls.chooseTitle', 'controls.changeLater', 'notifications.outOfRange']) assert.ok(translate(k).length > 0 && translate(k) !== k, `${lang} ${k}`);
    assert.match(translate('controls.keyboard_only.move'), /W A S D/);
    assert.match(translate('controls.keyboard_only.keys'), /Space.*Q.*E.*1-8/);
    assert.match(translate('controls.mouse_keyboard.keys'), /Q.*E.*1-8/);
    assert.doesNotMatch(translate('controls.mouse_keyboard.keys'), /Space|W A S D/);
    // mobile: its own wording wins, whatever the saved desktop scheme is
    setTouchWording(true);
    const touch = translate('hints.clickToMove');
    setKeyboardWording(true);
    assert.equal(translate('hints.clickToMove'), touch, `${lang}: touch wording first`);
    setKeyboardWording(false);
    setTouchWording(false);
  }
  // a new wording re-renders the localized texts at once (the scheme changes without a restart)
  let renders = 0;
  const off = onLanguageChange(() => renders++);
  setKeyboardWording(true);
  setKeyboardWording(true);
  setKeyboardWording(false);
  off();
  assert.equal(renders, 2, 'announced on a change only');
  setLanguage('th');
  assert.ok(BANNER_ICONS.keys.every((row) => row.length === BANNER_ICONS.keys[0].length && row.length <= 11), 'the key-caps hint icon fits the icon slot');
});

test('first-time window: two cards inside a window that fits every screen the windows fit', () => {
  const cards = controlCardRects();
  const height = controlWindowHeight();
  assert.equal(cards.length, CONTROL_SCHEMES.length);
  assert.ok(CONTROL_WINDOW.width <= WINDOW_SPACE.width && height <= WINDOW_SPACE.height, `${CONTROL_WINDOW.width} x ${height}`);
  for (const [x, y, w, h] of cards) assert.ok(x >= CONTROL_WINDOW.pad && y >= CONTROL_WINDOW.cardsTop && x + w <= CONTROL_WINDOW.width - CONTROL_WINDOW.pad && y + h < height - CONTROL_WINDOW.pad);
  assert.ok(cards[1][1] >= cards[0][1] + cards[0][3] + CONTROL_WINDOW.cardGap, 'never overlapping');
});

test('wiring: first-time selection on desktop only; Settings changes it live; W A S D go through steer; mobile keeps its own path', () => {
  const ui = read('src/scenes/GameUIScene.ts');
  // first entry on desktop, never on mobile; modal - Esc and the window hotkeys wait for the choice
  assert.match(ui, /if \(needsControlChoice\(this\.touch, chosenControlScheme\(\)\)\) this\.askControlScheme\(\);/);
  assert.match(ui, /const window = new ControlSchemeWindow\(this, CONTROL_WINDOW_DEPTH, \(scheme\) => \{[\s\S]*?setControlScheme\(scheme\);\n\s+\}\);/);
  assert.match(ui, /if \(this\.controlWindow\?\.isOpen\) return true;/, 'Esc does not close it (nor leave the game)');
  assert.match(ui, /return !this\.leaveDialog\?\.isOpen && !this\.controlWindow\?\.isOpen && \(this\.gameScene\(\)\?\.canPerform\('openWindow'\) \?\? true\);/, 'no window, hotbar key or movement behind it');
  assert.match(ui, /if \(this\.controlWindow\?\.isOpen\) return null; \/\/ the first-time control selection is in front/, 'no tutorial spotlight over it');
  // Settings: the Controls row on desktop only; a change rebuilds the UI at once (labels, hints) - no restart
  assert.match(ui, /controls: this\.touch \? undefined : \{ value: \(\) => getControlScheme\(\), set: \(scheme\) => setControlScheme\(scheme\) \},/);
  assert.match(ui, /const offScheme = onControlSchemeChange\(relayout\);/);
  const settings = read('src/ui/SettingsWindow.ts');
  assert.match(settings, /controls\?: \{ value: \(\) => ControlScheme; set: \(scheme: ControlScheme\) => void \};/);
  assert.match(settings, /if \(controls\) \{/, 'the row exists only when the in-game UI passes it');
  for (const f of ['src/scenes/MainMenuScene.ts', 'src/scenes/CharacterCreationScene.ts']) assert.doesNotMatch(read(f), /controls:|ControlScheme/, `${f}: no control scheme UI`);
  // keys: desktop only; read only in Keyboard Only, never while typing, with a window / conversation / spotlight in front
  assert.match(ui, /if \(this\.touch\) this\.createTouchControls\(character\);\n\s+else this\.createKeyboardControls\(\);/);
  assert.match(ui, /if \(!usesKeyboardMovement\(this\.touch, getControlScheme\(\)\) \|\| !isGameKey\(e, document\.activeElement as HTMLElement \| null\)\) return;\n\s+if \(keys\.press\(e\.code\) \|\| e\.code !== ACTION_KEY\) return;/);
  assert.match(ui, /if \(!e\.repeat && this\.canUseHotbar\(\)\) this\.gameScene\(\)\?\.touchAction\(\);/, 'Space: the action button\'s own command, once per press');
  assert.match(ui, /const want = usesKeyboardMovement\(this\.touch, getControlScheme\(\)\) && this\.canUseHotbar\(\) \? this\.moveKeys\.direction\(\) : null;/);
  assert.match(ui, /this\.gameScene\(\)\?\.steer\(want\);/, 'the joystick\'s path: collision, speed, the swing hold and the cast lock are its own');
  assert.match(ui, /this\.game\.events\.on\(Phaser\.Core\.Events\.BLUR, release\);/, 'the keys let go when the game loses the keyboard');
  // the world scene: one lock for mobile and Keyboard Only, asked every frame; Mouse + Keyboard releases it
  const game = read('src/scenes/GameScene.ts');
  assert.match(game, /if \(this\.targetLockOn\(\)\) this\.updateTouch\(alive\);\n\s+else this\.releaseTargetLock\(\);/);
  assert.match(game, /chooseTouchTarget\(this\.touchSelection, this\.combat\.getTarget\(\), candidates, me, TARGET_LOCK_RANGE\)/);
  assert.match(game, /private releaseTargetLock\(\): void \{\n\s+if \(this\.steerDir\) this\.steer\(null\);/);
  // targeting alone never attacks or casts: updateTouch only selects
  const updateTouch = game.slice(game.indexOf('private updateTouch(alive: boolean): void {'), game.indexOf('/** The selected monster for the target HUD'));
  assert.doesNotMatch(updateTouch, /combat\.attack|useSkill|castAttackSkill|castSelfSkill|touchAttack/);
  // Mouse + Keyboard: the click handler and target-select mode are as they were
  assert.match(game, /if \(this\.canPerform\('attack'\)\) this\.beginSkillTargeting\(id\);/);
  assert.match(game, /this\.input\.on\(Phaser\.Input\.Events\.POINTER_DOWN, this\.onPointerDown, this\);/);
  // W A S D are held by the same locks as the joystick: PlayerController.steer / hold, nothing new in the controller
  const player = read('src/player/PlayerController.ts');
  assert.match(player, /if \(this\.held\) \{\n\s+this\.state = 'idle';/);
  assert.doesNotMatch(player.replace(/\/\*\*[^]*?\*\//g, ''), /KeyboardControls|MoveKeys|keyboard/i);
  // startup: the wording follows the saved scheme and every later change
  const main = read('src/main.ts');
  assert.match(main, /setKeyboardWording\(usesKeyboardMovement\(touch, getControlScheme\(\)\)\);\n\s+onControlSchemeChange\(\(scheme\) => setKeyboardWording\(usesKeyboardMovement\(touch, scheme\)\)\);/);
  // pure modules: no Phaser at runtime
  for (const f of ['src/settings/ControlScheme.ts', 'src/settings/ControlSchemeSetting.ts', 'src/input/KeyboardControls.ts', 'src/skills/SkillTargeting.ts', 'src/ui/ControlSchemeLayout.ts']) {
    assert.doesNotMatch(read(f), /import Phaser|from 'phaser'/, f);
  }
});
