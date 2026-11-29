import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { aimGround, AOE_PREVIEW, DRAG_AIM_DEADZONE, dragAimTile, flashAlpha, footprintEdges, isDragAim, rangeOutline, skillFootprintTiles } from '../src/combat/AoePreview';
import { frontBand, squareAround, targetsIn, tileCentre, tileKey } from '../src/combat/SkillFootprint';
import { TARGET_LOCK_RANGE } from '../src/combat/TouchTargeting';
import type { ActionDirection } from '../src/core/Direction';
import type { Point } from '../src/core/types';
import { SKILL_DEFINITIONS, SKILL_IDS } from '../src/skills/SkillDefinitions';
import { skillArea, skillCastRange } from '../src/skills/SkillMath';
import { skillModKey, type ModMap } from '../src/skills/SkillMods';
import { castFlow, holdsToAim, resolveLockedCast, showsFootprint, SKILL_TARGETING_TYPES, targetingType, type SkillTargetingType } from '../src/skills/SkillTargeting';
import { VANGUARD_SKILLS, type WeaponSkillDefinition } from '../src/skills/VanguardSkillData';
import { aimDrag, inCircle, TOUCH, touchLayout } from '../src/ui/touch/TouchLayout';

const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const weapon = (id: string): WeaponSkillDefinition => SKILL_DEFINITIONS[id as keyof typeof SKILL_DEFINITIONS] as WeaponSkillDefinition;
const keys = (tiles: readonly Point[]): string[] => tiles.map(tileKey).sort();
const upgraded = (id: string): ModMap => ({ [skillModKey(id, 'aoeUpgrade')]: 1 });

test('targeting types: every skill has one; the 8 Vanguard skills are the types the design names', () => {
  assert.deepEqual(SKILL_TARGETING_TYPES, ['single_target', 'instant_directional_aoe', 'ground_targeted', 'instant_self_aoe', 'self_buff']);
  const typeOf = (id: string): SkillTargetingType => targetingType(SKILL_DEFINITIONS[id as keyof typeof SKILL_DEFINITIONS].targeting);
  assert.deepEqual(Object.fromEntries(VANGUARD_SKILLS.map((id) => [id, typeOf(id)])), {
    cleaving_strike: 'single_target',
    crescent_slash: 'instant_directional_aoe',
    earthshatter: 'ground_targeted',
    shield_bash: 'single_target',
    sword_tempest: 'instant_directional_aoe',
    shield_shockwave: 'instant_self_aoe',
    war_cry: 'self_buff',
    iron_will: 'self_buff',
  });
  // the Drifter's skills fit the same types (nothing class-specific in the rules)
  assert.deepEqual([typeOf('drifter_lv1'), typeOf('drifter_heal')], ['single_target', 'self_buff']);
  for (const id of SKILL_IDS) assert.ok(SKILL_TARGETING_TYPES.includes(typeOf(id)), id);
});

test('cast flow: only a ground-targeted skill is aimed; directional, self-area and buff skills go off on the press in every control scheme', () => {
  const flows = (type: SkillTargetingType): string[] => [castFlow(type, 'pointer'), castFlow(type, 'lock')];
  assert.deepEqual(flows('single_target'), ['pick_monster', 'locked_monster']);
  assert.deepEqual(flows('instant_directional_aoe'), ['instant', 'instant']);
  assert.deepEqual(flows('ground_targeted'), ['aim_ground', 'locked_tile']);
  assert.deepEqual(flows('instant_self_aoe'), ['instant', 'instant']);
  assert.deepEqual(flows('self_buff'), ['instant', 'instant']);
  // mobile: only a ground-targeted skill's button is held and dragged
  assert.deepEqual(SKILL_TARGETING_TYPES.filter(holdsToAim), ['ground_targeted']);
  // a footprint is shown for area skills only - never for one monster or a buff
  assert.deepEqual(SKILL_TARGETING_TYPES.filter(showsFootprint), ['instant_directional_aoe', 'ground_targeted', 'instant_self_aoe']);
});

test('locked casts: single target and ground use the locked monster inside the skill\'s own range; a directional skill always goes off', () => {
  const me = { x: 10.5, y: 10.5 };
  const m = { name: 'boar' };
  const at = (d: number, alive = true) => ({ ref: m, position: { x: 10.5 + d, y: 10.5 }, alive });
  // the lock acquires at 8 tiles; a skill's range is its own
  assert.equal(TARGET_LOCK_RANGE, 8);
  const quake = { targeting: 'ground' as const, castRange: skillCastRange(weapon('earthshatter')) };
  assert.equal(quake.castRange, 3);
  assert.deepEqual(resolveLockedCast(quake, at(3), me), { ok: true, aim: 'ground', target: m, tile: { x: 13, y: 10 } });
  assert.deepEqual(resolveLockedCast(quake, at(3.6), me), { ok: false, problem: 'outOfRange' }, 'locked (within 8) but beyond 3: refused');
  assert.deepEqual(resolveLockedCast(quake, null, me), { ok: false, problem: 'noTarget' });
  // Titan's Leap: 4 tiles - the damage area does not grow with it
  const leapMods: ModMap = { [skillModKey('earthshatter', 'castRange')]: 1 };
  assert.equal(skillCastRange(weapon('earthshatter'), leapMods), 4);
  assert.deepEqual(skillArea(weapon('earthshatter'), leapMods), { across: 3, deep: 3 });
  assert.equal(resolveLockedCast({ targeting: 'ground', castRange: 4 }, at(3.6), me).ok, true);
  // single target: the locked monster (no range of its own: delivered like an attack, walking into weapon reach)
  assert.deepEqual(resolveLockedCast({ targeting: 'enemy' }, at(7), me), { ok: true, aim: 'enemy', target: m });
  assert.deepEqual(resolveLockedCast({ targeting: 'enemy' }, null, me), { ok: false, problem: 'noTarget' });
  // directional: towards the locked monster at any distance; nothing locked: the facing it has
  assert.deepEqual(resolveLockedCast({ targeting: 'direction', castRange: 1.5 }, at(7), me), { ok: true, aim: 'direction', target: m, towards: { x: 17.5, y: 10.5 } });
  assert.deepEqual(resolveLockedCast({ targeting: 'direction', castRange: 1.5 }, null, me), { ok: true, aim: 'direction', target: null, towards: null });
  assert.deepEqual(resolveLockedCast({ targeting: 'direction', castRange: 1.5 }, at(1, false), me), { ok: true, aim: 'direction', target: null, towards: null });
  // self skills never need one
  for (const targeting of ['self', 'self_area'] as const) assert.deepEqual(resolveLockedCast({ targeting }, null, me), { ok: true, aim: 'self' });
});

test('footprints: the exact tiles per shape, growing with the final passive nodes - one calculation for preview, damage and VFX size', () => {
  const caster = { x: 10.3, y: 10.8 }; // anywhere on tile (10, 10)
  const tiles = (id: string, mods: ModMap | undefined, facing: ActionDirection, landing?: Point): Point[] => skillFootprintTiles(weapon(id).shape, skillArea(weapon(id), mods), { caster, facing, landing });
  // single target: nothing to preview
  for (const id of ['cleaving_strike', 'shield_bash']) assert.deepEqual(tiles(id, undefined, 'SE'), []);
  // Crescent Slash / Sword Tempest: 3 x 1 in front -> 3 x 2 with Grand Crescent / Grand Tempest
  for (const id of ['crescent_slash', 'sword_tempest']) {
    assert.deepEqual(keys(tiles(id, undefined, 'SE')), ['11,10', '11,11', '11,9']);
    assert.deepEqual(keys(tiles(id, upgraded(id), 'SE')), ['11,10', '11,11', '11,9', '12,10', '12,11', '12,9']);
    assert.deepEqual(keys(tiles(id, undefined, 'SW')), ['10,11', '11,11', '9,11']);
    assert.deepEqual(keys(tiles(id, undefined, 'NE')), ['10,9', '11,9', '9,9']);
    assert.deepEqual(keys(tiles(id, undefined, 'NW')), ['9,10', '9,11', '9,9']);
    assert.deepEqual(tiles(id, undefined, 'SE'), frontBand({ x: 10, y: 10 }, 'SE', 3, 1));
  }
  // Shield Shockwave: 3 x 3 around the caster's tile -> 5 x 5 with Grand Shockwave (the facing does not matter)
  assert.deepEqual(tiles('shield_shockwave', undefined, 'SE'), squareAround({ x: 10, y: 10 }, 3));
  assert.deepEqual(tiles('shield_shockwave', undefined, 'NW'), squareAround({ x: 10, y: 10 }, 3));
  assert.equal(tiles('shield_shockwave', upgraded('shield_shockwave'), 'SE').length, 25);
  // Earthshatter: 3 x 3 around the LANDING tile -> 5 x 5 with Cataclysm
  const landing = tileCentre({ x: 13, y: 9 });
  assert.deepEqual(tiles('earthshatter', undefined, 'SE', landing), squareAround({ x: 13, y: 9 }, 3));
  assert.deepEqual(tiles('earthshatter', upgraded('earthshatter'), 'SE', landing), squareAround({ x: 13, y: 9 }, 5));
  // a wider cast range changes where it may land, never how many tiles it hits
  assert.equal(skillFootprintTiles('leap', skillArea(weapon('earthshatter'), { [skillModKey('earthshatter', 'castRange')]: 1 }), { caster, facing: 'SE', landing }).length, 9);
  // damage = the monsters standing on those tiles: on the edge tile yes, one tile further no
  const monsters = [{ position: { x: 11.95, y: 9.05 } }, { position: { x: 12.05, y: 10.5 } }, { position: { x: 10.5, y: 10.5 } }];
  assert.deepEqual(targetsIn(tiles('crescent_slash', undefined, 'SE'), monsters), [monsters[0]]);
  assert.deepEqual(targetsIn(tiles('crescent_slash', upgraded('crescent_slash'), 'SE'), monsters), [monsters[0], monsters[1]]);
});

test('footprints: the combat system, the aim preview, Auto Combat and the VFX all take their area from the same place', () => {
  const combat = read('src/combat/CombatSystem.ts');
  const swing = combat.slice(combat.indexOf('private startSkillSwing('), combat.indexOf('private updateLeap('));
  assert.match(swing, /const area = skillArea\(def, this\.mods\(\)\);\s*const tiles = skillFootprintTiles\(def\.shape, area, \{ caster: this\.player\.getTilePosition\(\), facing, landing \}\);/);
  assert.match(swing, /if \(tiles\.length\) this\.onSkillFootprint\?\.\(tiles, impactMs\);/, 'the wind-up flash: until the impact frame, no extra delay');
  assert.match(swing, /skill: \{ def, level: q\.level, facing, landing, tiles \}/, 'the hit keeps the tiles of its swing');
  assert.match(swing, /vanguardSkillVfx\(def\.id, \{ gender: this\.character\.appearance\.gender, facing, area \}\)/, 'the VFX is sized from the same area');
  const hit = combat.slice(combat.indexOf('private resolveSkillHit('), combat.indexOf('private strike('));
  assert.match(hit, /\} else targets = targetsIn\(tiles, alive\);/);
  const scene = read('src/scenes/GameScene.ts');
  const aim = scene.slice(scene.indexOf('private updateSkillAim('), scene.indexOf('private aimedTile('));
  assert.match(aim, /const aim = aimGround\(me, tile, skill\.range, this\.combat\.canStandAt\);/, 'valid = the cast\'s own range and collision check');
  assert.match(aim, /const tiles = skillFootprintTiles\(skill\.def\.shape, skill\.area, \{ caster: me, facing: 'SE', landing: tileCentre\(aim\.tile\) \}\);/);
  assert.match(scene, /return \{ def, range: skillCastRange\(def, mods\) \?\? 0, area: skillArea\(def, mods\) \};/, 'range and area with every modifier');
  assert.match(scene, /targetsIn\(skillFootprintTiles\(def\.shape, skillArea\(def, characterMods\(this\.character\)\), \{ caster: this\.player\.getTilePosition\(\), facing: 'SE' \}\), \[m\]\)\.length > 0;/, 'Auto Combat: the same tiles');
  // no other area calculation is left in the scene or the combat system
  assert.doesNotMatch(scene + combat, /inSquare\(|inFrontBand\(/);
});

test('preview look: faint red tile blocks with a thin edge, a pale unfilled range line, each tile edge drawn once', () => {
  assert.equal(AOE_PREVIEW.fillAlpha, 0.12, 'about 12 % - the terrain stays visible');
  assert.ok(AOE_PREVIEW.edgeAlpha > AOE_PREVIEW.fillAlpha && AOE_PREVIEW.edgeAlpha <= 0.5 && AOE_PREVIEW.edgeWidth === 1, 'a subtle edge, never a heavy outline');
  const red = (c: number): boolean => (c >> 16) > 2 * ((c >> 8) & 255) && (c >> 16) > 2 * (c & 255);
  assert.ok(red(AOE_PREVIEW.fillColor) && red(AOE_PREVIEW.edgeColor));
  assert.ok(!red(AOE_PREVIEW.rangeColor) && !red(AOE_PREVIEW.invalidColor), 'the range line and an invalid aim are not red');
  // one tile: 4 edges; a 3 x 3 block: 24 (12 outside + 12 inside), none twice
  assert.equal(footprintEdges([{ x: 0, y: 0 }]).length, 4);
  const block = footprintEdges(squareAround({ x: 5, y: 5 }, 3));
  assert.equal(block.length, 24);
  assert.equal(new Set(block.map((e) => `${e.a.x},${e.a.y}>${e.b.x},${e.b.y}`)).size, 24);
  assert.equal(footprintEdges([{ x: 0, y: 0 }, { x: 0, y: 0 }]).length, 4, 'a tile listed twice is drawn once');
  // tile corners are whole tile coordinates: the map's 64 x 32 grid
  for (const e of block) for (const p of [e.a, e.b]) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y));
  // the range: a closed line at exactly the cast range around the caster
  const ring = rangeOutline({ x: 10.5, y: 10.5 }, 3);
  assert.equal(ring.length, AOE_PREVIEW.rangeSegments);
  for (const p of ring) assert.ok(Math.abs(Math.hypot(p.x - 10.5, p.y - 10.5) - 3) < 1e-9);
  // the wind-up flash: fully shown until the impact frame, then gone within the fade
  assert.deepEqual([flashAlpha(0, 400), flashAlpha(400, 400), flashAlpha(400 + AOE_PREVIEW.flashFadeMs / 2, 400), flashAlpha(400 + AOE_PREVIEW.flashFadeMs, 400)], [1, 1, 0.5, 0]);
  const layer = read('src/combat/vfx/AoePreviewLayer.ts');
  assert.match(layer, /setDepth\(DEPTH\.GroundFx \+ 3[01]\)/, 'on the ground layer: over the terrain, under characters, monsters and objects');
  assert.match(layer, /g\.fillPoints\(\[this\.tileToWorld\(t\.x, t\.y\), this\.tileToWorld\(t\.x \+ 1, t\.y\), this\.tileToWorld\(t\.x \+ 1, t\.y \+ 1\), this\.tileToWorld\(t\.x, t\.y \+ 1\)\], true\);/, 'tile corner to tile corner');
  assert.doesNotMatch(layer, /strokeCircle|fillCircle|postFX|glow/i, 'no circles, no glow');
});

test('ground aim: valid only inside the cast range with a free way and a free landing - the cast\'s own check', () => {
  const me = { x: 10.5, y: 10.5 };
  const open = (): boolean => true;
  assert.deepEqual(aimGround(me, { x: 13.7, y: 10.2 }, 3, open).tile, { x: 13, y: 10 });
  assert.equal(aimGround(me, { x: 13, y: 10 }, 3, open).valid, true);
  assert.deepEqual([aimGround(me, { x: 14, y: 10 }, 3, open).valid, aimGround(me, { x: 14, y: 10 }, 3, open).leap], [false, { ok: false, problem: 'outOfRange' }]);
  assert.equal(aimGround(me, { x: 14, y: 10 }, 4, open).valid, true, 'Titan\'s Leap');
  // a wall across column 12: the landing behind it is refused, the tile before it is fine
  const wall = (p: Point): boolean => Math.floor(p.x) !== 12;
  assert.deepEqual(aimGround(me, { x: 13, y: 10 }, 3, wall).leap, { ok: false, problem: 'blocked' });
  assert.deepEqual(aimGround(me, { x: 12, y: 10 }, 3, wall).leap, { ok: false, problem: 'blocked' });
  assert.equal(aimGround(me, { x: 11, y: 10 }, 3, wall).valid, true);
});

test('mobile drag aim: the drag radius reaches the edge of the cast range, in the screen direction of the drag; always a castable tile', () => {
  const me = { x: 10.5, y: 10.5 };
  assert.deepEqual(dragAimTile(me, { x: 0, y: 0 }, 3), { x: 10, y: 10 });
  // screen right = +col / -row; screen down = +col / +row; screen up = -col / -row
  const right = dragAimTile(me, { x: 1, y: 0 }, 3);
  const down = dragAimTile(me, { x: 0, y: 1 }, 3);
  const up = dragAimTile(me, { x: 0, y: -1 }, 3);
  assert.ok(right.x > 10 && right.y < 10, JSON.stringify(right));
  assert.ok(down.x > 10 && down.y > 10, JSON.stringify(down));
  assert.ok(up.x < 10 && up.y < 10, JSON.stringify(up));
  // every drag, however far, lands on a tile whose centre is inside the range
  for (const range of [3, 4]) {
    let furthest = 0;
    for (let a = 0; a < 360; a += 5) {
      for (const k of [0.3, 0.7, 1, 2.5]) {
        const tile = dragAimTile(me, { x: Math.cos((a * Math.PI) / 180) * k, y: Math.sin((a * Math.PI) / 180) * k }, range);
        const d = Math.hypot(tile.x + 0.5 - me.x, tile.y + 0.5 - me.y);
        assert.ok(d <= range + 1e-9, `${a} deg x ${k}: ${d}`);
        furthest = Math.max(furthest, d);
      }
    }
    assert.ok(furthest > range - 1, `the full drag reaches the edge of range ${range} (${furthest})`);
  }
  // half a drag is about half the way
  const half = dragAimTile(me, { x: 0.5, y: 0.5 * 0 }, 4);
  assert.ok(Math.hypot(half.x + 0.5 - me.x, half.y + 0.5 - me.y) < 3);
  // a tiny move is still a tap
  assert.equal(DRAG_AIM_DEADZONE, 0.18);
  assert.deepEqual([isDragAim({ x: 0.1, y: 0.1 }), isDragAim({ x: 0.2, y: 0 }), isDragAim({ x: 0, y: -1 })], [false, true, true]);
  // the finger -> the drag: clamped to the radius, the knob in whole pixels
  const R = TOUCH.aim.radius;
  assert.deepEqual(aimDrag(R / 2, 0), { drag: { x: 0.5, y: 0 }, knob: { x: R / 2, y: 0 } });
  const far = aimDrag(0, -3 * R);
  assert.ok(Math.abs(far.drag.y + 1) < 1e-9 && far.drag.x === 0 && far.knob.y === -R);
});

test('mobile cancel area: above the wheel, clear of every button and of the joystick; lifting the finger inside it never casts', () => {
  for (const [w, h] of [[960, 480], [844, 390], [1280, 600]] as const) {
    const L = touchLayout(w, h);
    const K = L.cancel;
    assert.ok(K.x + K.r <= w && K.y - K.r >= 0 && K.r >= 22, `${w} x ${h}: on screen, a finger-sized target`);
    for (const c of [L.sword, ...L.slots, L.tab, L.potions.hp, L.potions.sp, L.joystick]) {
      assert.ok(Math.hypot(c.x - K.x, c.y - K.y) > c.r + K.r, `${w} x ${h}: not on a control`);
    }
    // a full drag from any skill button towards the cancel area can reach it only on purpose: it is outside every
    // button's drag ring except straight towards it
    for (const s of L.slots) assert.ok(Math.hypot(s.x - K.x, s.y - K.y) > K.r, 'never under the finger when the hold begins');
    assert.ok(inCircle(K, K.x, K.y) && !inCircle(K, K.x + K.r + 1, K.y));
  }
  const controls = read('src/ui/touch/TouchControls.ts');
  assert.match(controls, /const cancelled = interrupted \|\| aim\.overCancel;/);
  assert.match(controls, /if \(p\.id === this\.stickPointer\) this\.moveStick\(p\);\s*if \(p\.id === this\.aim\?\.pointer\) this\.moveAim\(p\);/, 'the joystick and the aim each follow their own finger');
  assert.match(controls, /const start = this\.aim \? 'tap' : \(callbacks\.onAimStart\?\.\(slot\) \?\? 'tap'\);\s*if \(start === 'aiming'\) this\.beginAim\(p, c\);\s*else if \(start === 'tap'\) callbacks\.onSlot\(slot\);/, 'only a ground-targeted skill is held; the rest are taps');
  const scene = read('src/scenes/GameScene.ts');
  const end = scene.slice(scene.indexOf('  endTouchAim('), scene.indexOf('  endTouchAim(') + 900);
  assert.match(end, /if \(!aim \|\| cancelled \|\| aim\.overCancel \|\| !this\.ready\) return;/, 'cancelled: nothing is cast, nothing is paid');
  assert.match(end, /if \(!aim\.drag\) \{\s*this\.useSkill\(aim\.id\);/, 'a tap: the locked monster\'s tile');
  assert.match(end, /this\.notifyCastProblem\(this\.castWeaponSkillOn\(aim\.id, \{ tile: dragAimTile\(this\.player\.getTilePosition\(\), aim\.drag, skill\.range\) \}\)\);/);
});

test('scene wiring: instant casts never aim; aiming ends on cast, cancel, death, a window, a scheme change and leaving the map; Auto Combat never aims', () => {
  const scene = read('src/scenes/GameScene.ts');
  const use = scene.slice(scene.indexOf('  private useSkill('), scene.indexOf('  private notifySkill('));
  assert.match(use, /if \(!this\.skillUsable\(id\)\) return;/, 'cooldown, weapon, SP: refused before anything else');
  assert.match(use, /if \(flow === 'pick_monster' \|\| flow === 'aim_ground'\) \{[\s\S]*?if \(this\.canPerform\('attack'\)\) this\.beginSkillTargeting\(id\);/);
  assert.match(use, /if \(type === 'instant_directional_aoe'\) \{[\s\S]*?this\.notifyCastProblem\(this\.castWeaponSkillOn\(id, \{ face: this\.targetLockOn\(\) \? this\.touchSelection : null \}\)\);/, 'at once: facing the locked monster, the combat target, or the facing it has');
  assert.ok(use.indexOf("type === 'instant_directional_aoe'") > use.indexOf('beginSkillTargeting'), 'a directional skill never reaches target-select');
  // the only way into aiming is beginSkillTargeting (Mouse + Keyboard) or a held button (mobile) - Auto Combat uses neither
  assert.equal(scene.split('this.beginSkillTargeting(').length - 1, 1);
  const auto = scene.slice(scene.indexOf('private autoPlayPort('), scene.indexOf('private autoPlayPort(') + 4000);
  assert.doesNotMatch(auto, /beginSkillTargeting|beginTouchAim|touchAim/);
  // cleared
  assert.match(scene, /if \(this\.skillTargeting && \(!alive \|\| !this\.canPerform\('attack'\) \|\| this\.uiScene\(\)\?\.worldBlocked \|\| this\.targetLockOn\(\)\)\) this\.cancelSkillTargeting\(\);/, 'death, a window, a conversation, Keyboard Only chosen');
  assert.match(scene, /if \(this\.touchAim && \(!alive \|\| !this\.canPerform\('attack'\) \|\| this\.uiScene\(\)\?\.worldBlocked\)\) this\.touchAim = null;/);
  assert.match(scene, /if \(!alive\) this\.aoePreview\.clear\(\);/);
  assert.match(scene, /this\.skillTargeting = null;\s*this\.touchAim = null;\s*this\.aoePreview\?\.destroy\(\);/, 'leaving the map');
  assert.match(scene, /private cancelSkillTargeting\(\): void \{\s*this\.skillTargeting = null;\s*this\.skillCursor\.set\('none'\);\s*this\.aoePreview\?\.clearAim\(\);/, 'right click / Esc');
  const frame = scene.slice(scene.indexOf('private updateSkillAim('), scene.indexOf('private aimedTile('));
  assert.match(frame, /if \(!skill\) \{\s*this\.aoePreview\.clearAim\(\);\s*return;/, 'no aim preview for anything but a ground-targeted skill being aimed');
  // the combat system: a band cast by hand never walks or needs a target; Auto Combat's goes for its monster first
  const combat = read('src/combat/CombatSystem.ts');
  const cast = combat.slice(combat.indexOf('  castWeaponSkill('), combat.indexOf('  getQueuedCast('));
  assert.match(cast, /if \(def\.shape === 'single' \|\| \(def\.shape === 'front' && aim\.approach\)\) \{\s*if \(!target\) return 'noTarget';\s*this\.attack\(target\);/);
  assert.match(cast, /if \(def\.shape === 'front'\) \{\s*this\.queuedCast = \{ def, level, activate, target: null, tile: null, approach: false, face: aim\.face && aim\.face\.isAlive\(\) \? aim\.face : null \};\s*return null;/);
  const queue = combat.slice(combat.indexOf('private processQueuedCast('), combat.indexOf('private startSkillSwing('));
  assert.match(queue, /const towards = q\.face\?\.isAlive\(\) \? q\.face : this\.target\?\.isAlive\(\) \? this\.target : null;\s*facing = towards \? this\.player\.actionFacingTowards\(towards\.position\) : this\.currentFacing\(\);/);
  assert.match(scene, /if \(def\.kind === 'weapon'\) return this\.castWeaponSkillOn\(id, def\.shape === 'leap' \? \{ target: monster, tile: \{ x: Math\.floor\(monster\.position\.x\), y: Math\.floor\(monster\.position\.y\) \} \} : \{ target: monster, approach: true \}\) === null;/);
});
