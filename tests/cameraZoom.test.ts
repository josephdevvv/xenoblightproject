import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { approachZoom, CAMERA_ZOOM, clampCameraZoom, PinchGesture, pinchZoom, sessionCameraZoom, setSessionCameraZoom, wheelZoom } from '../src/render/CameraZoom';
import { StableCameraFollow, type FollowCamera } from '../src/render/StableCameraFollow';
import { MINIMAP_BASE_ZOOM, MINIMAP_ZOOM } from '../src/ui/hud/MinimapZoom';

const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('camera zoom range: 100 % is the game\'s normal view, 75 % to 125 %', () => {
  assert.deepEqual([CAMERA_ZOOM.default, CAMERA_ZOOM.min, CAMERA_ZOOM.max], [1, 0.75, 1.25]);
  assert.deepEqual([clampCameraZoom(0.1), clampCameraZoom(0.75), clampCameraZoom(1), clampCameraZoom(1.25), clampCameraZoom(9), clampCameraZoom(Number.NaN)], [0.75, 0.75, 1, 1.25, 1.25, 1]);
});

test('mouse wheel: up zooms in, down zooms out, 5 % a notch, stopping at the limits', () => {
  assert.equal(wheelZoom(1, -100), 1.05, 'wheel up = in');
  assert.equal(wheelZoom(1, 100), 0.95, 'wheel down = out');
  assert.equal(wheelZoom(1, 0), 1);
  let level = 1;
  const seen: number[] = [];
  for (let i = 0; i < 8; i++) seen.push((level = wheelZoom(level, -1)));
  assert.deepEqual(seen, [1.05, 1.1, 1.15, 1.2, 1.25, 1.25, 1.25, 1.25], 'in: up to 125 %');
  seen.length = 0;
  for (let i = 0; i < 12; i++) seen.push((level = wheelZoom(level, 1)));
  assert.deepEqual(seen, [1.2, 1.15, 1.1, 1.05, 1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.75, 0.75], 'out: through exactly 100 % down to 75 %');
  // a level left between notches by a pinch goes back onto the 5 % grid
  assert.equal(wheelZoom(1.02, -1), 1.05);
  assert.equal(wheelZoom(0.87, 1), 0.8);
});

test('pinch: REVERSED as designed - fingers apart zoom OUT, fingers together zoom IN', () => {
  assert.ok(pinchZoom(1, 100, 125) < 1, 'apart: out');
  assert.ok(pinchZoom(1, 100, 80) > 1, 'together: in');
  assert.equal(pinchZoom(1, 100, 125), 0.8);
  assert.equal(pinchZoom(1, 100, 80), 1.25);
  assert.equal(pinchZoom(1, 100, 400), 0.75, 'never below 75 %');
  assert.equal(pinchZoom(1, 100, 20), 1.25, 'never above 125 %');
  assert.equal(pinchZoom(1.1, 100, 100), 1.1, 'no movement, no change');
  assert.equal(pinchZoom(1, 0, 50), 1);
});

test('pinch gesture: two fingers on the world; a third is ignored; it ends when one lifts', () => {
  const g = new PinchGesture();
  assert.equal(g.down(1, { x: 300, y: 200 }, 1), 'single', 'one finger: an ordinary tap');
  assert.equal(g.active, false);
  assert.equal(g.move(1, { x: 310, y: 200 }), null, 'one finger moving zooms nothing');
  assert.equal(g.down(2, { x: 410, y: 200 }, 1), 'pinch');
  assert.ok(g.active && g.has(1) && g.has(2));
  // apart (100 -> 125 px): out
  assert.equal(g.move(2, { x: 435, y: 200 }), 0.8);
  // together (-> 80 px): in
  assert.equal(g.move(2, { x: 390, y: 200 }), 1.25);
  // both fingers count
  assert.equal(g.move(1, { x: 290, y: 200 }), 1);
  assert.equal(g.down(3, { x: 0, y: 0 }, 1), 'ignored');
  assert.equal(g.move(3, { x: 500, y: 500 }), null);
  g.up(2);
  assert.equal(g.active, false);
  assert.equal(g.move(1, { x: 0, y: 0 }), null, 'the finger left down zooms nothing');
  // a new pinch starts from the level and the distance of that moment
  assert.equal(g.down(4, { x: 0, y: 100 }, 0.9), 'pinch');
  assert.equal(g.move(4, { x: 0, y: 200 }), 0.75, '100 -> 200 px from 90 %: 45 %, held at 75 %');
  g.clear();
  assert.deepEqual([g.active, g.count], [false, 0]);
  // fingers that start almost on each other do not make a wild pinch
  const close = new PinchGesture();
  close.down(1, { x: 100, y: 100 }, 1);
  close.down(2, { x: 102, y: 100 }, 1);
  assert.equal(close.move(2, { x: 110, y: 100 }), 1, `inside ${CAMERA_ZOOM.minPinchDistance} px: no change`);
});

test('smooth zoom: eases to the level, frame-rate independent, and arrives exactly', () => {
  let z = 1;
  const steps: number[] = [];
  for (let i = 0; i < 80 && z !== 1.25; i++) steps.push((z = approachZoom(z, 1.25, 1000 / 60)));
  assert.equal(z, 1.25, 'arrives exactly');
  assert.ok(steps.length > 10 && steps.length < 60, `${steps.length} frames: smooth, not instant, not sluggish`);
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i]! > steps[i - 1]! && steps[i]! <= 1.25, 'monotonic, never past the level');
  // the same time at 30 fps gets as far as at 60 fps
  const at60 = approachZoom(approachZoom(1, 0.75, 1000 / 60), 0.75, 1000 / 60);
  const at30 = approachZoom(1, 0.75, 1000 / 30);
  assert.ok(Math.abs(at60 - at30) < 1e-9);
  assert.equal(approachZoom(1, 1, 16), 1);
  assert.equal(approachZoom(1.2499, 1.25, 0), 1.25, 'close enough: put on the level');
});

test('the level is kept for the session (a map change keeps it), always inside the range', () => {
  assert.equal(setSessionCameraZoom(1.1), 1.1);
  assert.equal(sessionCameraZoom(), 1.1);
  assert.equal(setSessionCameraZoom(5), 1.25);
  assert.equal(setSessionCameraZoom(0), 0.75);
  setSessionCameraZoom(1);
  assert.equal(sessionCameraZoom(), 1);
});

test('the player stays in the middle and the view inside the map at every zoom level', () => {
  // a Phaser-like camera: zooms about its centre; the visible world is width / zoom wide around scroll + width / 2
  const make = (zoom: number): FollowCamera & { zoom: number } => {
    const bounds = { x: 0, y: 0, width: 4000, height: 3000 };
    const cam = {
      width: 960,
      height: 720,
      zoom,
      scrollX: 0,
      scrollY: 0,
      setScroll(x: number, y: number) {
        cam.scrollX = x;
        cam.scrollY = y;
      },
      // (Phaser's Camera.clampX / clampY)
      clampX(x: number) {
        const dw = cam.width / cam.zoom;
        const bx = bounds.x + (dw - cam.width) / 2;
        const bw = Math.max(bx, bx + bounds.width - dw);
        return Math.min(bw, Math.max(bx, x));
      },
      clampY(y: number) {
        const dh = cam.height / cam.zoom;
        const by = bounds.y + (dh - cam.height) / 2;
        const bh = Math.max(by, by + bounds.height - dh);
        return Math.min(bh, Math.max(by, y));
      },
    };
    return cam;
  };
  for (const zoom of [0.75, 1, 1.25]) {
    const cam = make(zoom);
    const follow = new StableCameraFollow(cam, { lerp: 0.12 });
    // in the middle of the map: the player is the view's centre
    follow.update(2000, 1500, 0);
    assert.ok(Math.abs(cam.scrollX + cam.width / 2 - 2000) <= 1 && Math.abs(cam.scrollY + cam.height / 2 - 1500) <= 1, `${zoom}: centred on the player`);
    // in a corner: the visible world (width / zoom) never leaves the map
    for (const [x, y] of [[0, 0], [4000, 3000], [0, 3000], [4000, 0]] as const) {
      const f = new StableCameraFollow(cam, { lerp: 0.12 });
      f.update(x, y, 0);
      const left = cam.scrollX + cam.width / 2 - cam.width / zoom / 2;
      const top = cam.scrollY + cam.height / 2 - cam.height / zoom / 2;
      assert.ok(left >= -1 && left + cam.width / zoom <= 4001 && top >= -1 && top + cam.height / zoom <= 3001, `${zoom}: inside the map at (${x}, ${y})`);
    }
  }
});

test('scene wiring: only the world camera zooms; wheel never over the UI; a pinch orders nothing and takes back its first finger\'s tap', () => {
  const scene = read('src/scenes/GameScene.ts');
  // the level is a factor on the camera's own zoom, eased every frame before the follow
  assert.match(scene, /this\.baseZoom = cam\.zoom;\s*this\.zoomLevel = sessionCameraZoom\(\);\s*cam\.setZoom\(this\.baseZoom \* this\.zoomLevel\);/);
  assert.match(scene, /if \(this\.zoomLevel !== zoomTo\) \{\s*this\.zoomLevel = approachZoom\(this\.zoomLevel, zoomTo, delta\);\s*this\.cameras\.main\.setZoom\(this\.baseZoom \* this\.zoomLevel\);\s*\}\s*if \(alive\) this\.cameraFollow\.update\(feet\.x, feet\.y, delta\);/);
  // wheel: not while loading, not over the HUD or a window, not while a window blocks the world
  assert.match(scene, /if \(!this\.ready \|\| dy === 0 \|\| this\.isOverUi\(pointer\) \|\| this\.uiScene\(\)\?\.worldBlocked\) return;\s*setSessionCameraZoom\(wheelZoom\(sessionCameraZoom\(\), dy\)\);/);
  // pinch: world fingers only (mobile), before any order is given; the second finger returns without ordering
  const down = scene.slice(scene.indexOf('  private onPointerDown('), scene.indexOf('  private takeBackTapOrder('));
  assert.match(down, /if \(this\.ready && this\.touch && !this\.isOverUi\(pointer\)\) \{\s*const touch = this\.pinch\.down\(pointer\.id, pointer, sessionCameraZoom\(\)\);\s*if \(touch === 'pinch'\) this\.takeBackTapOrder\(\);\s*if \(touch !== 'single'\) return;\s*\}/);
  assert.ok(down.indexOf('this.pinch.down(') < down.indexOf('this.npcInteraction.cancel();'), 'decided before any order');
  assert.match(down, /this\.tapOrderPointer = pointer\.id;\s*this\.npcInteraction\.cancel\(\);/);
  const back = scene.slice(scene.indexOf('  private takeBackTapOrder('), scene.indexOf('  get cameraZoom('));
  assert.match(back, /if \(by === null \|\| !this\.pinch\.has\(by\)\) return;\s*this\.npcInteraction\.cancel\(\);\s*this\.navigation\.cancel\(\);\s*this\.combat\.clearTarget\(\);\s*this\.player\.stopPath\(\);/);
  assert.match(scene, /const level = this\.pinch\.move\(pointer\.id, pointer\);\s*if \(level !== null\) setSessionCameraZoom\(level\);/);
  // the UI scene never zooms with it: no camera zoom code there, and the touch controls / HUD are that scene's
  assert.doesNotMatch(read('src/scenes/GameUIScene.ts'), /CameraZoom|sessionCameraZoom/);
  assert.doesNotMatch(read('src/ui/touch/TouchControls.ts'), /CameraZoom|cameras\.main\.zoom/);
  // world input goes through the camera, so it is right at any zoom
  assert.ok((scene.match(/pointer\.positionToCamera\(this\.cameras\.main\)/g) ?? []).length >= 4);
  assert.doesNotMatch(scene, /pointer\.worldX|pointer\.worldY/);
  // the vignette stays on the whole view
  assert.match(read('src/world/AtmosphereEffects.ts'), /const zoom = scene\.cameras\.main\.zoom \|\| 1;[\s\S]*?setDisplaySize\(scene\.scale\.width \/ zoom, scene\.scale\.height \/ zoom\);/);
});

test('MiniMap: 150 % of its earlier zoom, baked at that scale; independent of the camera zoom', () => {
  assert.equal(MINIMAP_BASE_ZOOM, 2.5);
  assert.equal(MINIMAP_ZOOM, 3.75);
  assert.equal(MINIMAP_ZOOM / MINIMAP_BASE_ZOOM, 1.5);
  const minimap = read('src/ui/hud/Minimap.ts');
  // one scale for the baked map and every marker: project() - so terrain, buildings and positions stay aligned
  assert.match(minimap, /private readonly sx = MINIMAP_ZOOM;\s*private readonly sy = MINIMAP_ZOOM \/ 2;/);
  assert.match(minimap, /return \{ x: \(tx - ty \+ this\.map\.rows\) \* this\.sx, y: \(tx \+ ty\) \* this\.sy \+ 6 \};/);
  assert.match(minimap, /const key = `hud\.minimap\.\$\{map\.definition\.id\}\.z\$\{MINIMAP_ZOOM\}`;/, 'baked per zoom (never a stretched texture)');
  // centred on the player inside the unchanged frame
  assert.match(minimap, /this\.viewX = Phaser\.Math\.Clamp\(Math\.round\(p\.x - w \/ 2\), 0, this\.texW - w\);/);
  assert.match(minimap, /const w = Math\.min\(this\.area\.width, this\.texW\);/);
  assert.doesNotMatch(minimap, /setScale|setDisplaySize|CameraZoom|cameras\.main/, 'never scaled, never tied to the game camera');
});
