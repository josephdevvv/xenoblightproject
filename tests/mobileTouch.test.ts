import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { canvasRendering, detectTouchMode } from '../src/platform/DeviceMode';
import { inCircle, joystickState, screenToGround, slotOfButton, TOUCH, touchLayout, type Circle } from '../src/ui/touch/TouchLayout';
import { chooseTouchTarget, TARGET_LOCK_RANGE } from '../src/combat/TouchTargeting';
import { hpFillWidth, targetHudLayout } from '../src/ui/touch/TargetHudLayout';
import { touchAutoButtonRect } from '../src/ui/hud/HotbarLayout';
import { BANNER_ICONS } from '../src/ui/tutorial/HintBannerLayout';
import { findMissingTranslations, initLanguage, setLanguage, setTouchWording, translate } from '../src/i18n';
import { GAME_HEIGHT, GAME_WIDTH } from '../src/config/constants';

const read = (f: string): string => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const IPAD_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

test('device mode: phones and tablets are touch; desktops (also touch-screen laptops) are not; ?mobile forces it', () => {
  const env = (o: Partial<Parameters<typeof detectTouchMode>[0]>) => ({ search: '', maxTouchPoints: 0, coarsePointer: false, userAgent: DESKTOP_UA, ...o });
  assert.equal(detectTouchMode(env({})), false, 'desktop');
  assert.equal(detectTouchMode(env({ maxTouchPoints: 10, coarsePointer: false })), false, 'touch-screen laptop: fine primary pointer, desktop browser');
  assert.equal(detectTouchMode(env({ maxTouchPoints: 5, coarsePointer: true, userAgent: PHONE_UA })), true, 'Android phone');
  assert.equal(detectTouchMode(env({ maxTouchPoints: 5, coarsePointer: true, userAgent: IPAD_UA })), true, 'iPad (desktop-looking UA)');
  assert.equal(detectTouchMode(env({ maxTouchPoints: 5, userAgent: PHONE_UA })), true, 'mobile browser with touch');
  assert.equal(detectTouchMode(env({ userAgent: PHONE_UA })), false, 'no touch points: not touch');
  assert.equal(detectTouchMode(env({ search: '?mobile=1' })), true);
  assert.equal(detectTouchMode(env({ search: '?mobile=0', maxTouchPoints: 5, coarsePointer: true, userAgent: PHONE_UA })), false);
});

test('landscape only: portrait when taller than wide; the canvas is smoothed only when shown below 1x', () => {
  const gate = read('src/platform/OrientationGate.ts');
  assert.match(gate, /export function isPortrait\(width: number, height: number\): boolean \{\n\s+return height > width;/, 'portrait = taller than wide (a square counts as landscape)');
  assert.equal(canvasRendering(0.78), 'auto');
  assert.equal(canvasRendering(1), 'pixelated');
  assert.equal(canvasRendering(1.6), 'pixelated');
});

test('touch layout: joystick bottom-left, sword + four hotkeys + tab bottom-right, HP / SP side by side; on screen, apart, finger-sized', () => {
  const L = touchLayout(GAME_WIDTH, GAME_HEIGHT);
  const all: [string, Circle][] = [
    ['joystick', L.joystick],
    ['sword', L.sword],
    ...L.slots.map((c, i): [string, Circle] => [`slot ${i + 1}`, c]),
    ['tab', L.tab],
    ['hp', L.potions.hp],
    ['sp', L.potions.sp],
  ];
  for (const [name, c] of all) {
    assert.ok(c.x - c.r >= 0 && c.x + c.r <= GAME_WIDTH && c.y - c.r >= 0 && c.y + c.r <= GAME_HEIGHT, `${name} on screen`);
    assert.ok(Number.isInteger(c.x) && Number.isInteger(c.y), `${name} at whole pixels`);
  }
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const [a, ca] = all[i];
      const [b, cb] = all[j];
      assert.ok(Math.hypot(ca.x - cb.x, ca.y - cb.y) >= ca.r + cb.r + 4, `${a} and ${b} keep apart`);
    }
  }
  assert.ok(L.joystick.x < GAME_WIDTH / 4 && L.joystick.y > GAME_HEIGHT / 2, 'joystick bottom-left');
  assert.ok(L.sword.x > (GAME_WIDTH * 3) / 4 && L.sword.y > GAME_HEIGHT / 2, 'sword bottom-right');
  assert.ok(L.sword.r > L.slots[0].r, 'the sword is the big button');
  for (const s of L.slots) {
    assert.ok(2 * s.r >= 44, 'hotkey buttons are finger-sized');
    assert.ok(Math.abs(Math.hypot(s.x - L.sword.x, s.y - L.sword.y) - TOUCH.slot.arc) <= 1, 'on the arc around the sword');
    assert.ok(s.x <= L.sword.x + 45 && s.y <= L.sword.y + 10, 'around its upper-left');
  }
  // the reference mobile HUD's proportions (share of the 480-px height): joystick ~26 %, attack ~16 %, skills ~13 %, potions ~11 %
  const share = (r: number) => (2 * r) / GAME_HEIGHT;
  for (const [name, r, want] of [
    ['joystick', L.joystick.r, 0.26],
    ['attack', L.sword.r, 0.165],
    ['skill', L.slots[0].r, 0.13],
    ['potion', L.potions.hp.r, 0.107],
  ] as const) {
    assert.ok(Math.abs(share(r) - want) <= 0.01, `${name}: ${(share(r) * 100).toFixed(1)} % of the screen height (reference ~${want * 100} %)`);
  }
  // the centre stays free: nothing of the controls within the middle third of the screen width above the bottom quarter
  for (const [name, c] of all) assert.ok(!(c.x + c.r > GAME_WIDTH / 3 && c.x - c.r < (GAME_WIDTH * 2) / 3 && c.y - c.r < GAME_HEIGHT * 0.75), `${name} keeps the centre free`);
  // potions: as in the reference, a little smaller than the hotkeys; the same row, HP (red, Q) left of SP (blue, E), above the EXP bar
  const { hp, sp } = L.potions;
  assert.ok(hp.r < L.slots[0].r && hp.r >= 24, 'finger-sized');
  assert.equal(sp.r, hp.r);
  assert.equal(hp.y, sp.y);
  assert.ok(hp.x < sp.x && sp.x - hp.x === 2 * hp.r + TOUCH.potion.gap, 'side by side with the hotkeys\' spacing');
  assert.ok(sp.y + sp.r <= GAME_HEIGHT - 14, 'clear of the EXP bar');
  assert.ok(L.joystick.grab > L.joystick.r, 'the joystick can be taken a bit outside its ring');
  assert.deepEqual([0, 1, 2, 3].map((b) => slotOfButton(0, b)), [0, 1, 2, 3]);
  assert.deepEqual([0, 1, 2, 3].map((b) => slotOfButton(1, b)), [4, 5, 6, 7]);
  assert.ok(inCircle(L.sword, L.sword.x + L.sword.r - 1, L.sword.y));
});

test('joystick: a dead zone, the knob clamped to the base, the screen direction turned into the isometric ground direction', () => {
  const r = TOUCH.joystick.radius;
  assert.equal(joystickState(3, 2, r, TOUCH.joystick.deadzone).direction, null, 'a slight touch does not walk');
  const far = joystickState(200, 0, r, TOUCH.joystick.deadzone);
  assert.deepEqual(far.knob, { x: r, y: 0 }, 'clamped to the base');
  assert.deepEqual(far.direction, { x: 1, y: 0 });
  const close = (p: { x: number; y: number }, x: number, y: number) => Math.abs(p.x - x) < 1e-9 && Math.abs(p.y - y) < 1e-9;
  const s = Math.SQRT1_2;
  // screen right = +col -row; screen up = -col -row; screen down-right = +col only (iso: x = (c - r) * 32, y = (c + r) * 16)
  assert.ok(close(screenToGround({ x: 1, y: 0 }), s, -s), 'right');
  assert.ok(close(screenToGround({ x: 0, y: -1 }), -s, -s), 'up');
  assert.ok(close(screenToGround({ x: 0, y: 1 }), s, s), 'down');
  const g = screenToGround({ x: 2, y: 1 });
  assert.ok(close({ x: g.x, y: g.y }, 1, 0), 'along a tile edge (2:1) = one ground axis');
  for (const d of [
    { x: 0.6, y: 0.8 },
    { x: -1, y: 0 },
  ])
    assert.ok(Math.abs(Math.hypot(screenToGround(d).x, screenToGround(d).y) - 1) < 1e-9, 'unit length (full speed)');
});

test('target lock (mobile and Keyboard Only): nearest living monster within 8 tiles; kept while valid; dropped when dead or out of range; a fight wins', () => {
  type M = { id: string };
  const a: M = { id: 'a' };
  const b: M = { id: 'b' };
  const c: M = { id: 'c' };
  const me = { x: 0, y: 0 };
  const list = (pa: number, pb: number, aliveA = true) => [
    { ref: a, position: { x: pa, y: 0 }, alive: aliveA },
    { ref: b, position: { x: 0, y: pb }, alive: true },
    { ref: c, position: { x: 9, y: 9 }, alive: true },
  ];
  assert.equal(TARGET_LOCK_RANGE, 8);
  assert.equal(chooseTouchTarget<M>(null, null, list(2.5, 1.5), me), b, 'the nearest');
  assert.equal(chooseTouchTarget<M>(a, null, list(2.5, 1.5), me), a, 'the current one stays while valid (no flicker)');
  assert.equal(chooseTouchTarget<M>(a, null, list(7.9, 1.5), me), a, 'kept anywhere inside the 8 tiles, a nearer one or not');
  assert.equal(chooseTouchTarget<M>(null, null, list(7.9, 8.5), me), a, 'acquired up to 8 tiles away');
  assert.equal(chooseTouchTarget<M>(a, null, list(8.2, 1.5), me), b, 'out of range: dropped, the nearest taken');
  assert.equal(chooseTouchTarget<M>(a, null, list(1, 2, false), me), b, 'dead: dropped');
  assert.equal(chooseTouchTarget<M>(a, null, list(1, 2).slice(1), me), b, 'gone from the map: dropped');
  assert.equal(chooseTouchTarget<M>(null, null, list(8.5, 9), me), null, 'none within 8 tiles');
  assert.equal(chooseTouchTarget<M>(b, c, list(1, 1), me), c, 'the monster being fought, even beyond 8 tiles');
  assert.equal(chooseTouchTarget<M>(null, a, list(1, 1, false), me), b, 'a dead fight target is not kept');
});

test('target HUD: top-centre, between the status block and the minimap; a green bar without numbers', () => {
  const L = targetHudLayout(GAME_WIDTH);
  assert.equal(L.centerX, GAME_WIDTH / 2);
  assert.equal(L.bar.x + L.bar.width / 2, GAME_WIDTH / 2);
  assert.ok(L.frame.x - 8 > 245 && L.frame.x + L.frame.width + 8 < 785, 'clear of the status block and the minimap');
  assert.ok(L.frame.y + L.frame.height < 0.215 * GAME_HEIGHT, 'above the tutorial banners');
  assert.equal(hpFillWidth(24, 24, 220), 220);
  assert.equal(hpFillWidth(12, 24, 220), 110);
  assert.equal(hpFillWidth(0.1, 500, 220), 1, 'a sliver while alive');
  assert.equal(hpFillWidth(0, 24, 220), 0);
  const src = read('src/ui/touch/TargetHud.ts') + read('src/ui/touch/TargetHudLayout.ts');
  assert.match(src, /HUD_GREEN/);
  assert.doesNotMatch(src, /hp\}\s*\/|\$\{target\.hp\}|maxHp\}/, 'no HP numbers are written');
});

test('mobile HUD: the AUTO button right under the map name, right-aligned with the minimap; the hotbar row hidden only on mobile', () => {
  assert.deepEqual(touchAutoButtonRect(947, 131), { x: 903, y: 131, width: 44, height: 37 });
  const hud = read('src/ui/hud/DungeonHud.ts');
  assert.match(hud, /if \(options\.touch\) \{[\s\S]*?for \(const o of this\.hotbarParts\)[\s\S]*?setVisible\(false\)[\s\S]*?disableInteractive\(\)/);
  assert.match(hud, /refreshHotbar\(\): void \{\n\s+if \(this\.options\.touch\) return;/);
  assert.match(hud, /\} else this\.belowMinimap = \{ right: mapFrame\.x \+ mapFrame\.width, top: belowMapName \};/, 'desktop: unchanged');
  assert.ok(BANNER_ICONS.joystick.every((row) => row.length <= 11), 'the joystick hint icon fits the icon slot');
});

test('touch wording: the tutorials say tap / the HP and SP buttons on mobile, and keep the mouse and keys on desktop', () => {
  initLanguage(null);
  const keys = ['hints.clickToMove', 'potionTutorial.assignHotkey', 'potionTutorial.qSlot', 'levelTutorial.assign', 'navigateTutorial.click', 'dialogues.roland_potion_hotkey.l1', 'autoPlay.start', 'hud.menuInventory'];
  for (const lang of ['th', 'en'] as const) {
    setLanguage(lang);
    setTouchWording(false);
    const desktop = keys.map((k) => translate(k));
    setTouchWording(true);
    const touch = keys.map((k) => translate(k));
    setTouchWording(false);
    keys.forEach((k, i) => assert.notEqual(touch[i], desktop[i], `${lang} ${k}: a touch version`));
    for (const s of touch) assert.doesNotMatch(s, /\((?:I|K|T|P|X)\)|[Cc]lick|คลิก|ปุ่ม [QW]\b|on Q\b|on W\b/, `${lang}: "${s}" names no mouse or key`);
    // keys without a touch version are unchanged
    setTouchWording(true);
    assert.equal(translate('death.title'), (setTouchWording(false), translate('death.title')));
  }
  setLanguage('th');
  assert.equal(translate('orientation.rotate'), 'กรุณาหมุนหน้าจอเป็นแนวนอนเพื่อเล่นเกม');
  setLanguage('en');
  assert.match(translate('orientation.rotate'), /rotate your device to landscape/);
  setLanguage('th');
  assert.deepEqual(findMissingTranslations(), { th: [], en: [] });
});

test('mobile wiring: decided once, landscape before the game exists, several fingers, page CSS only for html.touch; desktop paths untouched', () => {
  const main = read('src/main.ts');
  assert.ok(main.indexOf('initDeviceMode()') < main.indexOf('new Phaser.Game'), 'the mode is decided before the game');
  assert.ok(main.indexOf('await gate.waitForLandscape()') < main.indexOf('new Phaser.Game'), 'the game is created in landscape only');
  assert.match(main, /if \(gate\) attachTouchGame\(game, gate\);/);
  const page = read('src/platform/TouchPage.ts');
  assert.match(page, /if \(portrait\) \{\n\s+game\.pause\(\);/);
  assert.match(page, /game\.resume\(\);/);
  assert.match(read('src/config/GameConfig.ts'), /input: \{ activePointers: options\.touch \? 4 : 1 \}/);
  const html = read('index.html');
  assert.match(html, /user-scalable=no, viewport-fit=cover/);
  // edge to edge: the container covers the whole screen; the safe areas are measured (probe), not used as margins
  assert.match(html, /html\.touch #game-container \{\n\s+position: fixed;\n\s+inset: 0;\n\s+width: 100%;\n\s+height: 100%;/);
  assert.doesNotMatch(html.slice(html.indexOf('html.touch #game-container'), html.indexOf('}', html.indexOf('html.touch #game-container'))), /safe-area-inset/);
  assert.match(html, /#safe-area-probe \{[\s\S]*?padding: env\(safe-area-inset-top, 0px\) env\(safe-area-inset-right, 0px\) env\(safe-area-inset-bottom, 0px\) env\(safe-area-inset-left, 0px\);/);
  assert.match(html, /height: 100dvh;/, 'the dynamic viewport (browser bars, installed app)');
  assert.match(html, /html\.touch,\n\s+html\.touch body \{\n\s+touch-action: none;/);
  const ui = read('src/scenes/GameUIScene.ts');
  assert.match(ui, /if \(this\.touch\) this\.createTouchControls\(character\);/);
  assert.match(ui, /this\.touch \? 'joystick' : 'mouse'/);
  assert.match(ui, /\(this\.touchControls \?\? this\.hud\)\?\.potionZones\[flash\]/, 'the potion spotlight finds the HP button on mobile');
  assert.match(ui, /this\.game\.events\.on\(Phaser\.Core\.Events\.PAUSE, release\)/, 'the joystick lets go when the game pauses');
  const game = read('src/scenes/GameScene.ts');
  assert.match(game, /if \(this\.targetLockOn\(\)\) this\.updateTouch\(alive\);/);
  assert.match(game, /return usesTargetLock\(this\.touch, getControlScheme\(\)\);/, 'the lock always runs on mobile');
  assert.match(game, /const flow = castFlow\(type, this\.targetLockOn\(\) \? 'lock' : 'pointer'\);\n\s+if \(flow === 'locked_monster' \|\| flow === 'locked_tile'\) \{\n(?:\s+\/\/[^\n]*\n)*\s+const m = this\.touchSelection;\n\s+(?:\/\/[^\n]*\n\s+)?const cast = resolveLockedCast\(skillAim\(def, mods\), m \? \{ ref: m, position: m\.position, alive: m\.isAlive\(\) \} : null, this\.player\.getTilePosition\(\)\);\n\s+if \(!cast\.ok\) notify\(cast\.problem === 'outOfRange' \? 'notifications\.outOfRange' : 'notifications\.noTarget'\);/, 'a target skill goes off on the selected monster');
  assert.match(game, /this\.combat\.attack\(m\);\n\s+return true;/, 'the sword uses the normal attack');
  const player = read('src/player/PlayerController.ts');
  assert.match(player, /const moved = this\.steering \? this\.steerStep\(deltaMs\) : this\.followPath\(deltaMs\);/);
  // the touch controls use the hotbar's own icons, quantities and cooldown sweep (no new potion art)
  const controls = read('src/ui/touch/TouchControls.ts');
  assert.match(controls, /entryIcon\(e\)/);
  assert.match(controls, /remainingWedge\(/);
  assert.match(controls, /HotbarService\.potions\(c\)/);
  assert.doesNotMatch(controls, /\.png'/, 'no new image assets');
});

test('mobile game size: shaped like the screen (no bars), 480 high on wide phones, never narrower than 960; desktop 960 x 480', async () => {
  const { mobileGameSize, MOBILE_VIEW } = await import('../src/platform/MobileViewport');
  const fills = (vw: number, vh: number) => {
    const s = mobileGameSize(vw, vh);
    // the canvas (FIT) shows it at vw x vh: the bars are under one CSS pixel
    // ENVELOP covers the view: the part cut off is under one game pixel in total
    const k = Math.max(vw / s.width, vh / s.height);
    return { ...s, barX: (s.width * k - vw) / k, barY: (s.height * k - vh) / k };
  };
  for (const [vw, vh] of [
    [740, 360],
    [932, 430],
    [844, 390],
    [915, 412],
    [667, 375],
    [1024, 768],
    [1180, 820],
    [760, 340],
  ]) {
    const f = fills(vw, vh);
    assert.ok(f.barX < 1 && f.barY < 1, `${vw} x ${vh}: no black bars, under a game pixel cut (${f.width} x ${f.height})`);
    assert.ok(f.width >= GAME_WIDTH && f.height >= GAME_HEIGHT, `${vw} x ${vh}: every desktop-sized layout fits`);
    assert.ok(Number.isInteger(f.width) && Number.isInteger(f.height));
  }
  assert.deepEqual(mobileGameSize(932, 430), { width: 1040, height: 480 }, 'a wide phone: 480 high');
  assert.deepEqual(mobileGameSize(667, 375), { width: 960, height: 540 }, '16:9: 960 wide, taller');
  assert.deepEqual(mobileGameSize(1024, 768), { width: 960, height: 720 }, '4:3 tablet');
  assert.equal(mobileGameSize(10000, 1000).width, MOBILE_VIEW.maxWidth, 'beyond any real device the width stops growing');
  assert.deepEqual(mobileGameSize(0, 0), { width: GAME_WIDTH, height: GAME_HEIGHT });
  // any landscape shape is followed exactly - also squarer than 4:3 (foldables): no bars, no crop
  assert.deepEqual(mobileGameSize(1000, 900), { width: 960, height: 864 });
  assert.deepEqual(mobileGameSize(800, 800), { width: 960, height: 960 }, 'square');
});

test('mobile resizing wiring: created at the screen\'s shape, resized on viewport changes, UI rebuilt at a safe moment; desktop unchanged', () => {
  const main = read('src/main.ts');
  assert.match(main, /const size = touch \? mobileGameSize\(\.\.\.gameContainerSize\(\)\) : desktopGameSize\(\.\.\.gameContainerSize\(\)\);/);
  assert.ok(main.indexOf('await gate.waitForLandscape()') < main.indexOf('mobileGameSize('), 'measured in landscape');
  const config = read('src/config/GameConfig.ts');
  assert.match(config, /width: options\.size\?\.width \?\? GAME_WIDTH,\n\s+height: options\.size\?\.height \?\? GAME_HEIGHT,/, 'desktop: 960 x 480');
  assert.match(config, /mode: Phaser\.Scale\.ENVELOP/);
  const page = read('src/platform/TouchPage.ts');
  assert.match(page, /if \(gate\.portrait\) return;\n\s+const next = mobileGameSize\(\.\.\.gameContainerSize\(\)\);/, 'landscape only');
  assert.match(page, /game\.scale\.setGameSize\(next\.width, next\.height\)/);
  for (const ev of ["'resize'", "'orientationchange'"]) assert.ok(page.includes(`window.addEventListener(${ev}, schedule)`));
  assert.match(page, /visualViewport\?\.addEventListener\('resize', schedule\)/);
  const ui = read('src/scenes/GameUIScene.ts');
  assert.match(ui, /if \(!this\.relayoutPending \|\| !this\.isPlayerAlive\(\) \|\| this\.leaveDialog\?\.isOpen\) return false;/, 'not while dead or asked to leave');
  assert.match(ui, /dialogue: this\.dialogueWindow\?\.snapshot\(\) \?\? null,/, 'a conversation is carried over (same line, same callback)');
  assert.match(ui, /this\.scene\.restart\(\{ characterId: this\.character\?\.id, restore \}/);
  assert.match(read('src/scenes/CharacterCreationScene.ts'), /keepCentered\(this, \{ width: GAME_WIDTH, height: GAME_HEIGHT \}, \{ fitSafe: true \}\);/);
  assert.match(read('src/scenes/MainMenuScene.ts'), /keepCentered\(this, \{ width: this\.scale\.width, height: this\.scale\.height \}\);/);
  assert.match(read('src/world/AtmosphereEffects.ts'), /setDisplaySize\(scene\.scale\.width \/ zoom, scene\.scale\.height \/ zoom\)/, 'the vignette covers any view (at any camera zoom)');
  assert.doesNotMatch(read('src/ui/LoadingScreen.ts'), /GAME_WIDTH|GAME_HEIGHT/);
  assert.doesNotMatch(read('src/scenes/BootScene.ts'), /GAME_WIDTH|GAME_HEIGHT/);
});

test('mobile menu bar: 1.5x (25 % smaller than the former 2x; frame, slots, icons, touch areas), anchored top-right; the map block moves down so the gap stays', async () => {
  const { TOUCH_MENU, touchMapShift } = await import('../src/ui/hud/HotbarLayout');
  const { readPng } = await import('./helpers/png');
  const pack = (await import('../src/ui/hud/hudPack.generated.json')).default as { layers: { id: string; url: string }[] };
  const layer = pack.layers.find((l) => l.id === '03_map_and_menu')!;
  const png = readPng(`public/${layer.url}`);
  const opaqueRow = (y: number) => Array.from({ length: png.width }, (_, x) => png.data[(y * png.width + x) * 4 + 3]).some((a) => a > 0);
  for (let y = 0; y < TOUCH_MENU.barRows; y++) assert.ok(opaqueRow(y), `bar row ${y}`);
  for (let y = TOUCH_MENU.barRows; y < TOUCH_MENU.mapTopRow; y++) assert.ok(!opaqueRow(y), `gap row ${y}`);
  assert.ok(opaqueRow(TOUCH_MENU.mapTopRow), 'the minimap frame starts there');
  assert.equal(TOUCH_MENU.scale, 1.5);
  assert.equal(touchMapShift(), 12, 'the map block follows: 23 rows x 0.5');
  const dy = touchMapShift();
  const gapBefore = TOUCH_MENU.mapTopRow - TOUCH_MENU.barRows;
  const gapAfter = TOUCH_MENU.mapTopRow + dy - TOUCH_MENU.barRows * TOUCH_MENU.scale;
  assert.ok(gapAfter >= gapBefore - 0.5 && gapAfter <= gapBefore + 1, `the bar / minimap gap stays (${gapBefore} -> ${gapAfter.toFixed(1)})`);
  const hud = read('src/ui/hud/DungeonHud.ts');
  assert.match(hud, /if \(options\.touch && mapLayer\) this\.enlargeMenuBar\(mapLayer, scene\.children\.list\.slice\(menuFrom\), mapDy\);/, 'mobile only');
  assert.match(hud, /const mapDy = options\.touch \? touchMapShift\(\) : 0;/, 'desktop: nothing moves');
  assert.match(hud, /this\.scene\.add\.container\(ax, ay\)\.setDepth\(this\.depth \+ 4\)\.setScale\(TOUCH_MENU\.scale\)/);
});

test('mobile talk button: near an NPC with something to say the action button talks (speech bubble) - never attacks; the sword comes back out of range', async () => {
  const { nearestInRange, NPC_INTERACT_RANGE } = await import('../src/npcs/NpcInteraction');
  const a = { id: 'a', position: { x: 1, y: 0 } };
  const b = { id: 'b', position: { x: 0, y: 1.4 } };
  const c = { id: 'c', position: { x: 5, y: 5 } };
  assert.equal(nearestInRange([b, a, c], { x: 0, y: 0 }), a, 'the nearest in range');
  assert.equal(nearestInRange([c], { x: 0, y: 0 }), null, 'none in range');
  assert.equal(nearestInRange([{ position: { x: NPC_INTERACT_RANGE, y: 0 } }], { x: 0, y: 0 })?.position.x, NPC_INTERACT_RANGE, 'the talk range is the click-to-talk range');
  const game = read('src/scenes/GameScene.ts');
  assert.match(game, /this\.touchNpc = alive && !this\.isTalking\(\) \? nearestInRange\(this\.npcs\.filter\(\(n\) => this\.isTalkable\(n\)\), me\) : null;/, 'updated every frame, talkable NPCs only');
  const action = game.slice(game.indexOf('  touchAction(): '), game.indexOf('  /** The sword button: the selected monster is attacked'));
  assert.ok(action.indexOf('this.npcInteraction.request(npc)') < action.indexOf('this.touchAttack()'), 'talking comes first');
  assert.match(action, /this\.combat\.clearTarget\(\);/, 'no attack goes on in talk mode');
  const ui = read('src/scenes/GameUIScene.ts');
  assert.match(ui, /this\.gameScene\(\)\?\.touchAction\(\);/);
  assert.match(ui, /this\.touchControls\?\.setActionMode\(game\.touchActionMode\(\)\);/);
  const controls = read('src/ui/touch/TouchControls.ts');
  assert.match(controls, /if \(mode === 'talk'\) drawSpeechBubble\(g, S\.x, S\.y\);\n\s+else drawCrossedSwords\(g, S\.x, S\.y, S\.r - 9\);/);
  assert.match(controls, /if \(mode === this\.actionMode\) return;/, 'redrawn only on a change');
});

test('installed app (Add to Home Screen): fullscreen landscape manifest, iOS web-app tags, edge-to-edge page', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest')) as Record<string, unknown>;
  assert.equal(manifest.display, 'fullscreen', 'no status / navigation bar bands (Android)');
  assert.deepEqual(manifest.display_override, ['fullscreen', 'standalone']);
  assert.equal(manifest.orientation, 'landscape');
  const html = read('index.html');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes" \/>/);
  assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" \/>/, 'iOS: the page under the status bar too');
  assert.match(html, /<meta name="mobile-web-app-capable" content="yes" \/>/);
});

test('safe area: CSS insets -> game pixels; the HUD and the windows keep inside it, the world and the screen layer fill the screen', async () => {
  const { insetsInGame, safeRect, NO_INSETS, setSafeInsets, safeInsets, onSafeInsetsChange } = await import('../src/platform/SafeArea');
  const { mobileGameSize } = await import('../src/platform/MobileViewport');
  // an iPhone in landscape: 852 x 393 CSS, notch 59 left and right, home indicator 21 at the bottom
  const game = mobileGameSize(852, 393);
  const ins = insetsInGame({ top: 0, right: 59, bottom: 21, left: 59 }, 852, 393, game);
  const k = Math.min(game.width / 852, game.height / 393);
  assert.deepEqual(ins, { top: 0, right: Math.ceil(59 * k), bottom: Math.ceil(21 * k), left: Math.ceil(59 * k) });
  const r = safeRect(game, ins);
  assert.deepEqual(r, { x: ins.left, y: 0, width: game.width - ins.left - ins.right, height: game.height - ins.bottom });
  assert.ok(r.width >= 800 && r.height >= 400, `the touch HUD's room fits in it (${r.width} x ${r.height})`);
  assert.deepEqual(insetsInGame(NO_INSETS, 852, 393, game), NO_INSETS, 'no notch: the whole view');
  assert.deepEqual(insetsInGame({ top: 5, right: 5, bottom: 5, left: 5 }, 0, 0, game), NO_INSETS);
  assert.deepEqual(safeRect({ width: 960, height: 480 }, NO_INSETS), { x: 0, y: 0, width: 960, height: 480 }, 'desktop: unchanged');
  // listeners hear real changes only (the phone turned the other way swaps the notch side)
  const heard: unknown[] = [];
  const off = onSafeInsetsChange((i) => heard.push(i));
  setSafeInsets({ top: 0, right: 0, bottom: 0, left: 72 });
  setSafeInsets({ top: 0, right: 0, bottom: 0, left: 72 });
  setSafeInsets({ top: 0, right: 72, bottom: 0, left: 0 });
  off();
  setSafeInsets(NO_INSETS);
  assert.equal(heard.length, 2);
  assert.deepEqual(safeInsets(), NO_INSETS);
  // wiring
  const layers = read('src/ui/layout/UiLayers.ts');
  assert.match(layers, /main\.setViewport\(s\.x, s\.y, s\.width, s\.height\);\s*const windows = scene\.cameras\.add\(s\.x, s\.y, s\.width, s\.height\);\s*const screen = scene\.cameras\.add\(0, 0, width, height\);/);
  assert.match(layers, /views: \{ hud: inner, windows: inner, screen: \{ width, height \} \}/);
  const ui = read('src/scenes/GameUIScene.ts');
  assert.match(ui, /const safe = safeRect\(\{ width: this\.scale\.width, height: this\.scale\.height \}, safeInsets\(\)\);\s*this\.zooms = uiZooms\(safe, getUiScale\(\)\);\s*installUiLayers\(this, this\.zooms, safe\);/);
  assert.match(ui, /const offSafe = onSafeInsetsChange\(relayout\);/, 'rebuilt when the insets change');
  assert.match(ui, /if \(!inSafe && this\.worldBlocked\) return true;/, 'beside the cutout the world stays shut while a window is open');
  const page = read('src/platform/TouchPage.ts');
  assert.match(page, /updateSafeArea\(next\);\s*if \(next\.width !== now\.width/, 'measured with every fit, before the resize');
  assert.match(read('src/main.ts'), /if \(touch\) updateSafeArea\(size\);/);
  // the finger in HUD coordinates (UI scale + safe offset)
  assert.match(read('src/ui/touch/TouchControls.ts'), /const at = pointerIn\(this\.scene, this\.stickZone, p\);\s*const s = joystickState\(at\.x - J\.x, at\.y - J\.y/);
  assert.match(read('src/ui/layout/CenteredDesign.ts'), /const zoom = options\.fitSafe \? Math\.min\(1, safe\.width \/ design\.width, safe\.height \/ design\.height\) : 1;/);
});
