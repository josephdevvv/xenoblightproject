import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PORTAL_ART, PORTAL_TRIGGER_RADIUS, PORTALS, portalFacingAcross, portalSheets, portalVisualCentre, type PortalDefinition, type PortalFacing } from '../src/world/Portals';
import { readPng } from './helpers/png';

const PUBLIC = path.join(process.cwd(), 'public');
const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const FACINGS: PortalFacing[] = ['SE', 'SW'];

interface PackClip { frame_count: number; durations_ms: number[]; loop: boolean; sheet: string }
interface PackMeta { frame_size: number[]; opens_into_loop: boolean; frame_order: string; directions: Record<'south_east' | 'south_west', { anchor_px: number[]; actions: Record<'loop' | 'opening', PackClip> }> }
const DIRECTION = { SE: 'south_east', SW: 'south_west' } as const;
const W = 64;
const H = 128;

test('Golden Warp Portal art: both facings on disk as supplied - 64 x 128 cells, frame order and timing from the pack metadata', () => {
  assert.deepEqual(Object.keys(PORTAL_ART), FACINGS);
  const pack = JSON.parse(read('public/assets/world/portal/golden/portal_animation.json')) as PackMeta;
  assert.deepEqual(pack.frame_size, [W, H]);
  assert.deepEqual([pack.opens_into_loop, pack.frame_order], [true, 'left_to_right']);
  for (const facing of FACINGS) {
    const art = PORTAL_ART[facing];
    const tag = facing.toLowerCase();
    const meta = pack.directions[DIRECTION[facing]];
    assert.equal(art.facing, facing);
    assert.deepEqual([art.width, art.height], [W, H], 'the supplied cell: 64 wide, 128 high');
    // the loop: 12 frames x 90 ms, seamless
    assert.deepEqual([art.frames, art.frameDurationsMs, art.loop, art.frameRate], [12, Array<number>(12).fill(90), true, 1000 / 90]);
    assert.deepEqual([art.frames, art.frameDurationsMs, art.loop], [meta.actions.loop.frame_count, meta.actions.loop.durations_ms, meta.actions.loop.loop]);
    // the opening clip: 14 frames with their own times, once, then the loop
    assert.deepEqual([art.summon.frames, art.summon.frameDurationsMs, art.summon.loop], [14, [75, 65, 65, 65, 65, 65, 75, 100, 75, 70, 70, 65, 65, 90], false]);
    assert.deepEqual([art.summon.frames, art.summon.frameDurationsMs], [meta.actions.opening.frame_count, meta.actions.opening.durations_ms]);
    // ground anchor from the metadata
    assert.deepEqual(art.anchor, { x: meta.anchor_px[0], y: meta.anchor_px[1] });
    assert.deepEqual([art.url, art.summon.url], [`assets/world/portal/golden/golden_portal_${tag}_loop_12f.png`, `assets/world/portal/golden/golden_portal_${tag}_opening_14f.png`]);
    for (const clip of [art, art.summon]) {
      const png = readPng(path.join(PUBLIC, clip.url));
      assert.deepEqual([png.width, png.height], [W * clip.frames, H], `${clip.url}: one 64 x 128 cell per frame, in a row`);
      // transparency kept as supplied: hard edges only, a clear background, nothing on the cell edges
      let opaque = 0;
      for (let i = 3; i < png.data.length; i += 4) {
        assert.ok(png.data[i] === 0 || png.data[i] === 255, `${clip.url}: binary alpha`);
        if (png.data[i] === 255) opaque++;
      }
      assert.ok(opaque > 0);
      assert.equal(png.data[3], 0, 'transparent corner');
    }
    assert.deepEqual(portalSheets(art), [{ key: art.key, url: art.url, width: W, height: H }, { key: art.summon.key, url: art.summon.url, width: W, height: H }]);
    // the gate stands on its anchor row: the open gate's lowest pixels are just below it, never above
    const loop = readPng(path.join(PUBLIC, art.url));
    let bottom = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (loop.data[(y * loop.width + x) * 4 + 3]) bottom = y;
    assert.ok(bottom >= art.anchor.y && bottom - art.anchor.y <= 4, `${facing}: base row ${bottom}, anchor row ${art.anchor.y}`);
    // the opening ends on the loop's first frame: no jump when the loop takes over
    const opening = readPng(path.join(PUBLIC, art.summon.url));
    const last = (art.summon.frames - 1) * W;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 4; k++) assert.equal(opening.data[(y * opening.width + last + x) * 4 + k], loop.data[(y * loop.width + x) * 4 + k]);
  }
  assert.deepEqual([PORTAL_ART.SE.anchor, PORTAL_ART.SW.anchor], [{ x: 30, y: 118 }, { x: 33, y: 118 }]);
  assert.notEqual(PORTAL_ART.SE.key, PORTAL_ART.SW.key);
  assert.equal(new Set(FACINGS.flatMap((f) => [PORTAL_ART[f].key, PORTAL_ART[f].summon.key])).size, 4, 'four textures, four keys');
});

test('Golden Warp Portal: the copies in the game are byte-identical to the pack; SW is the exact mirror of SE', () => {
  const sha = (f: string): string => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  // the supplied sheets (recorded when they were imported)
  const expected: Record<string, string> = JSON.parse(read('public/assets/world/portal/golden/import.json')).sha256;
  for (const [file, hash] of Object.entries(expected)) assert.equal(sha(path.join(PUBLIC, 'assets/world/portal/golden', file)), hash, file);
  assert.equal(Object.keys(expected).length, 5, 'four sheets and the metadata');
  for (const clip of ['loop_12f', 'opening_14f']) {
    const a = readPng(path.join(PUBLIC, `assets/world/portal/golden/golden_portal_se_${clip}.png`));
    const b = readPng(path.join(PUBLIC, `assets/world/portal/golden/golden_portal_sw_${clip}.png`));
    const frames = a.width / 64;
    for (let f = 0; f < frames; f++) {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < 64; x++) {
          const i = (y * a.width + f * 64 + x) * 4;
          const j = (y * b.width + f * 64 + 63 - x) * 4;
          for (let k = 0; k < 4; k++) assert.equal(a.data[i + k], b.data[j + k], `${clip} frame ${f + 1} (${x}, ${y})`);
        }
      }
    }
  }
  // the anchors mirror with the art: 30 <-> 63 - 30
  assert.equal(PORTAL_ART.SW.anchor.x, 63 - PORTAL_ART.SE.anchor.x);
  assert.equal(PORTAL_ART.SW.anchor.y, PORTAL_ART.SE.anchor.y);
});

test('portal placements: each has the facing of the way it stands across; positions, destinations and triggers are unchanged', () => {
  assert.deepEqual([portalFacingAcross('rows'), portalFacingAcross('columns')], ['SE', 'SW']);
  const all = Object.values(PORTALS) as PortalDefinition[];
  for (const p of all) assert.equal(p.art, PORTAL_ART[p.facing], `${p.id}: the art of its facing`);
  // the two gates on a north-south road (one column, walked along the rows) face SE; the two on the east-west way
  // between Dawnkeep's east gate and the forest (one row, walked along the columns) face SW
  assert.deepEqual(all.map((p) => [p.id, p.facing]), [['dawnkeep_gate', 'SE'], ['dawnkeep_exit', 'SE'], ['dawnkeep_east', 'SW'], ['ashen_forest1_exit', 'SW']]);
  // exactly as before the art changed
  assert.deepEqual(PORTALS.dawnkeep_gate.tile, { col: 14, row: 3 });
  assert.deepEqual(PORTALS.dawnkeep_gate.destination, { mapId: 'dawnkeep', col: 47, row: 86 });
  assert.deepEqual(PORTALS.dawnkeep_exit.tile, { col: 47, row: 91 });
  assert.deepEqual(PORTALS.dawnkeep_exit.destination, { mapId: 'ashen_crossroads', col: 14, row: 5 });
  assert.deepEqual([PORTALS.dawnkeep_gate.mapId, PORTALS.dawnkeep_exit.mapId, (PORTALS.dawnkeep_exit as PortalDefinition).alwaysOpen], ['ashen_crossroads', 'dawnkeep', true]);
  assert.equal(PORTAL_TRIGGER_RADIUS, 0.7);
  assert.deepEqual(portalVisualCentre({ col: 14, row: 3 }), { x: 14.5, y: 3.5 }, "its base on its tile centre: no screen offset");
});

test('portal wiring: anchored by the art\'s own ground pixel, drawn 1:1, sorted by its ground spot; summon once when opened, then the loop', () => {
  const entity = read('src/world/PortalEntity.ts');
  assert.match(entity, /\.setOrigin\(portalOriginX\(definition\), art\.anchor\.y \/ art\.height\)/, 'the ground anchor on the drawn spot');
  assert.match(entity, /return \(definition\.mirror \? width - anchor\.x : anchor\.x\) \/ width;/, 'the anchor itself, mirrored only for a mirrored gate');
  assert.match(entity, /const x = Math\.round\(world\.x\);\s*const y = Math\.round\(world\.y\);/, 'whole pixels');
  assert.doesNotMatch(entity, /setScale|FOOT_Y/, 'never scaled: each facing has its own sheet');
  // flipped only when a placement says so (the map editor's per-instance Mirror); a facing is never made by flipping
  assert.deepEqual(entity.match(/setFlipX\([^)]*\)/g), ['setFlipX(definition.mirror === true)', 'setFlipX(mirror)']);
  assert.match(entity, /this\.image\.setDepth\(map\.resolveDepth\(box, world\.y, this\.image\.getBounds\(\)\)\);/, 'depth by its ground position, like before');
  assert.match(entity, /const appears = this\.shownState === 'LOCKED' && portalVisible\(state\);/);
  assert.match(entity, /this\.image\.play\(this\.summonAnim\);\s*this\.image\.chain\(this\.loopAnim\);/, 'summon, then the loop');
  assert.match(entity, /if \(this\.loopAnim\) this\.image\.play\(this\.loopAnim\);/, 'an open gate loops from the start');
  assert.match(entity, /frames: clip\.frameDurationsMs\.map\(\(ms, frame\) => \(\{ key: clip\.key, frame, duration: ms \}\)\), frameRate: \(1000 \* clip\.frames\) \/ total, repeat: clip\.loop \? -1 : 0/, 'frame order and each frame\'s exact time from the metadata');
  // Phaser's own rule, so the line above stays right: a frame with a duration is shown for exactly that long
  assert.match(read('node_modules/phaser/src/animations/Animation.js'), /state\.currentFrame\.duration \|\| state\.msPerFrame/);
  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /\.flatMap\(\(p\) => portalSheets\(p\.art\)\)\s*\.map\(\(s\) => services\.assets\.load\(\{ key: s\.key, type: 'spritesheet', url: s\.url, frameWidth: s\.width, frameHeight: s\.height \}\)/, 'both clips of the map\'s portal are loaded');
  assert.doesNotMatch(read('src/world/Portals.ts'), /portal_loop_64x12|world\.portal\.loop'|portal\/gold\/|gold_portal_/, 'the older portal art is no longer referenced');
});
