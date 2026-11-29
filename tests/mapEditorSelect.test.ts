import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { isGameplayUiEnabled } from '../src/core/GameplayUi';
import { EDITOR_FIXTURES } from '../src/world/editor/EditorFixtures';
import {
  adjustedPlacement,
  draggedPlacement,
  movedPlacement,
  reorientedPlacement,
  replaceObject,
  samePlacement,
  undoChange,
  type EditableObjects,
  type EditorChange,
} from '../src/world/editor/ObjectEditing';
import type { MapDefinition, MapObjectPlacement } from '../src/world/MapData';
import { MapLayout, type ObjectInstance } from '../src/world/MapLayout';
import { registerEnvironmentAsset } from '../src/world/objects/EnvironmentAssets';
import { parseMapObjects, serializeMapObjects, withMapObjects } from '../src/world/objects/MapObjectData';
import { placedObstacle } from '../src/world/ObstacleCatalog';
import { depthRelation, type TileBox } from '../src/world/structures/StructureGeometry';

// The editor's Select mode, tested against the real map model: every edit goes through the same add / remove the
// editor uses on the running map (IsometricMap delegates to MapLayout), so what is asserted here is the collision,
// footprint, ground anchor and depth box the game plays with.

for (const f of EDITOR_FIXTURES) registerEnvironmentAsset(f);
const HOUSE = 'fixture_house_l_256'; // 4 x 3, collision mask ####/####/##..
const SIGN = 'fixture_signpost'; // 2 x 1, ground anchor (0.5, 0.5), a dedicated mirrored variant
const CRATE = 'fixture_crate_32'; // 1 x 1

function testMap(objects: MapObjectPlacement[] = []): MapDefinition {
  return { id: 'test_map', name: 'Test', cols: 30, rows: 30, seed: 7, paths: [], vents: [], objects, structures: [], spawn: { col: 0, row: 0 } };
}

/** The map as the editor edits it (MapObjectEditor.objects, with the layout in the place of the rendered map). */
const editable = (m: MapLayout): EditableObjects<ObjectInstance> => ({
  add: (p) => m.addObject(p),
  remove: (o) => m.removeObject(o),
  find: (p) => m.objects.find((o) => o.structure === -1 && samePlacement(o.placement, p)),
});

const R = 0.22;
const free = (m: MapLayout, x: number, y: number): boolean => m.isAreaFree({ minX: x - R, minY: y - R, maxX: x + R, maxY: y + R });
const blockedTiles = (m: MapLayout): string[] => {
  const out: string[] = [];
  for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) if (m.isTileBlocked(c, r)) out.push(`${c},${r}`);
  return out;
};
/** Everything of the map an edit may change: objects (placement, footprint, depth box, ground point) and collision. */
function state(m: MapLayout): string {
  let area = '';
  for (let y = 0.125; y < m.rows; y += 0.25) for (let x = 0.125; x < m.cols; x += 0.25) area += free(m, x, y) ? '1' : '0';
  const objects = m.objects.map((o) => [o.placement, o.box, o.depthBox, o.centre, o.blockedTiles]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return JSON.stringify({ objects, blocked: blockedTiles(m), area });
}
/** A map built from scratch with these objects: what an edited map must be equal to. */
const fresh = (objects: MapObjectPlacement[]): string => state(new MapLayout(testMap(objects)));
const maskTiles = (col: number, row: number, mask: string[]): string[] => mask.flatMap((line, y) => [...line].flatMap((ch, x) => (ch === '#' ? [`${col + x},${row + y}`] : []))).sort();

test('select mode - move: the object follows the pointer on the tile grid; collision, footprint, anchor and depth box move with it', () => {
  const start: MapObjectPlacement[] = [{ type: HOUSE, col: 4, row: 5 }, { type: 'rock', col: 20, row: 20 }];
  const m = new MapLayout(testMap(start));
  const map = editable(m);
  const before = start[0];

  // grabbed 1.3 tiles right / 0.6 down of its corner; the pointer goes to (13.9, 12.2): the corner lands on a whole tile
  const grab = { x: 5.3 - before.col, y: 5.6 - before.row };
  assert.deepEqual(draggedPlacement(before, grab, { x: 5.3, y: 5.6 }), before, 'no pointer movement: it stays');
  assert.deepEqual(draggedPlacement(before, grab, { x: 5.7, y: 5.9 }), before, 'less than half a tile: still its tile');
  const after = draggedPlacement(before, grab, { x: 13.9, y: 12.2 });
  assert.deepEqual(after, { type: HOUSE, col: 13, row: 12 }, 'snapped to the grid, corner = pointer - grab');
  assert.deepEqual(movedPlacement({ type: HOUSE, col: 1, row: 1, mirror: true, scale: 2 }, 6, 7), { type: HOUSE, col: 6, row: 7, mirror: true, scale: 2 }, 'a move keeps every other property');

  const result = replaceObject(map, before, after);
  assert.ok('object' in result);
  const moved = result.object;
  assert.deepEqual(moved.box, { minX: 13, minY: 12, maxX: 17, maxY: 15 }, 'footprint');
  assert.deepEqual(moved.centre, { x: 15, y: 13.5 }, 'ground anchor');
  assert.deepEqual(blockedTiles(m).filter((t) => t !== '20,20').sort(), maskTiles(13, 12, ['####', '####', '##..']), 'collision: exactly its mask at the new place');
  assert.ok(free(m, 5.5, 6.5) && free(m, 4.5, 5.5), 'nothing is left blocking where it stood');
  assert.ok(!free(m, 14.5, 13.5) && free(m, 15.5, 14.5), 'the new place blocks; its open notch is walkable');
  // depth sorting: a character north of it is behind, south of it in front
  const at = (x: number, y: number): TileBox => ({ minX: x - R, minY: y - R, maxX: x + R, maxY: y + R });
  assert.equal(depthRelation(moved.depthBox, at(14.5, 11)), 'front', 'the house is in front of a character north of it');
  assert.equal(depthRelation(moved.depthBox, at(14.5, 16)), 'behind', 'the house is behind a character south of it');
  assert.equal(state(m), fresh([after, start[1]]), 'the same map as one built with the object there');
  assert.equal(m.placementProblem({ type: CRATE, col: 5, row: 6 }), null, 'its old lot is free for other objects');
  assert.match(m.placementProblem({ type: CRATE, col: 16, row: 14 }) ?? '', /overlaps another object/, 'its new lot is reserved');

  // undo
  assert.equal(undoChange(map, { kind: 'change', before, after }), null);
  assert.equal(state(m), fresh(start), 'undo: exactly the map before the move');
});

test('select mode - a move that does not fit changes nothing: onto another object, off the map', () => {
  const start: MapObjectPlacement[] = [{ type: HOUSE, col: 4, row: 5 }, { type: 'rock', col: 12, row: 6 }];
  const m = new MapLayout(testMap(start));
  const map = editable(m);
  const untouched = state(m);
  const onRock = replaceObject(map, start[0], movedPlacement(start[0], 10, 5));
  assert.ok('error' in onRock && /overlaps another object/.test(onRock.error));
  assert.equal(state(m), untouched);
  const offMap = replaceObject(map, start[0], movedPlacement(start[0], 28, 5));
  assert.ok('error' in offMap);
  assert.equal(state(m), untouched);
  // one tile along: it overlaps only the lot it stands on, which is no obstacle to its own move
  assert.ok('object' in replaceObject(map, start[0], movedPlacement(start[0], 5, 5)));
  assert.equal(state(m), fresh([{ type: HOUSE, col: 5, row: 5 }, start[1]]));
  // an object that is no longer there cannot be edited
  const gone = replaceObject(map, { type: CRATE, col: 1, row: 1 }, { type: CRATE, col: 2, row: 2 });
  assert.ok('error' in gone && /no longer on the map/.test(gone.error));
});

test('select mode - mirror and variant: the footprint transposes on the same ground point; collision and depth box follow', () => {
  // an off-centre anchor on a whole tile: the ground point stays exactly where it is
  const sign: MapObjectPlacement = { type: SIGN, col: 10, row: 20 };
  const m = new MapLayout(testMap([sign]));
  const map = editable(m);
  const mirrored = reorientedPlacement(sign, { mirror: true });
  assert.deepEqual(mirrored, { type: SIGN, col: 10, row: 20, mirror: true });
  const result = replaceObject(map, sign, mirrored as MapObjectPlacement);
  assert.ok('object' in result);
  assert.deepEqual([result.object.spec.w, result.object.spec.h], [1, 2], 'the footprint is transposed');
  assert.deepEqual(result.object.centre, { x: 10.5, y: 20.5 }, 'the ground anchor did not move');
  assert.deepEqual(blockedTiles(m), ['10,20'], 'only the post blocks');
  assert.deepEqual(result.object.depthBox, { minX: 10, minY: 20, maxX: 11, maxY: 21 });
  assert.equal(result.object.resolved.flip, false, 'its dedicated mirrored texture, not a flip');
  assert.equal(state(m), fresh([mirrored as MapObjectPlacement]));
  // a named variant is an orientation too
  const variant = reorientedPlacement(sign, { variant: 'sw' });
  assert.deepEqual(variant, { type: SIGN, col: 10, row: 20, variant: 'sw' });
  assert.deepEqual(reorientedPlacement(variant as MapObjectPlacement, { variant: undefined }), sign, 'back to the default variant');
  assert.equal(undoChange(map, { kind: 'change', before: sign, after: mirrored as MapObjectPlacement }), null);
  assert.equal(state(m), fresh([sign]), 'undo: un-mirrored');

  // a 4 x 3 house: its centre anchor falls between tiles - the ground point stays within half a tile
  const house: MapObjectPlacement = { type: HOUSE, col: 10, row: 10, scale: 1.5 };
  const n = new MapLayout(testMap([house]));
  const flipped = reorientedPlacement(house, { mirror: true }) as MapObjectPlacement;
  assert.deepEqual(flipped, { type: HOUSE, col: 10, row: 10, mirror: true, scale: 1.5 }, 'other properties are kept');
  const was = n.objects[0].centre;
  const placed = replaceObject(editable(n), house, flipped);
  assert.ok('object' in placed);
  assert.ok(Math.abs(placed.object.centre.x - was.x) <= 0.5 && Math.abs(placed.object.centre.y - was.y) <= 0.5, 'the same ground point, as near as whole tiles allow');
  assert.deepEqual(blockedTiles(n).sort(), maskTiles(10, 10, ['###', '###', '##.', '##.']), 'the collision mask is transposed with it');
  assert.equal(placed.object.resolved.flip, true);
  // mirrored back: the original placement again - toggling the mirror never walks an object across the map
  assert.deepEqual(reorientedPlacement(flipped, { mirror: false }), house);
  for (const type of [HOUSE, SIGN, CRATE, 'fixture_tree_96x160', 'fixture_keep_512', 'city_wall', 'rock']) {
    const p: MapObjectPlacement = { type, col: 12, row: 9 };
    const there = reorientedPlacement(p, { mirror: true });
    if ('error' in there) continue; // an asset that cannot be mirrored
    assert.deepEqual(reorientedPlacement(there, { mirror: false }), p, `${type}: mirrored twice`);
  }
  // an asset that cannot be mirrored says so and nothing is placed
  assert.ok('error' in (reorientedPlacement({ type: 'no_such_thing', col: 1, row: 1 }, { mirror: true }) as { error: string }));
});

test('select mode - scale and offset: the drawing changes, the collision never does', () => {
  const house: MapObjectPlacement = { type: HOUSE, col: 6, row: 6 };
  const m = new MapLayout(testMap([house]));
  const map = editable(m);
  const collision = JSON.stringify([blockedTiles(m), m.objects[0].box, m.objects[0].depthBox, m.objects[0].centre]);
  const after = adjustedPlacement(house, { offsetX: 4, offsetY: -6, scale: 1.5 });
  assert.deepEqual(after, { type: HOUSE, col: 6, row: 6, offsetX: 4, offsetY: -6, scale: 1.5 });
  const result = replaceObject(map, house, after);
  assert.ok('object' in result);
  assert.deepEqual(result.object.placement, after, 'the instance carries the new values (what a save writes)');
  assert.equal(JSON.stringify([blockedTiles(m), result.object.box, result.object.depthBox, result.object.centre]), collision, 'footprint, collision, depth box and ground anchor are untouched');
  // how the map draws an instance (IsometricMap builds its sprites from exactly this)
  const drawn = (p: MapObjectPlacement): { scale: number; offsetX: number; offsetY: number } => {
    const o = editable(m).find(p)!;
    const v = placedObstacle(o.placement, o.resolved).visual;
    return { scale: v.scaleX, offsetX: v.offsetX, offsetY: v.offsetY };
  };
  const big = drawn(after);
  assert.equal(undoChange(map, { kind: 'change', before: house, after }), null);
  const normal = drawn(house);
  assert.equal(big.scale, normal.scale * 1.5, 'drawn 1.5 times as large');
  assert.deepEqual([big.offsetX - normal.offsetX, big.offsetY - normal.offsetY], [4, -6], 'drawn 4 px right, 6 px up');
  assert.equal(state(m), fresh([house]), 'undo: as before');
  // defaults are not written; nonsense is made safe
  assert.deepEqual(adjustedPlacement(after, { offsetX: 0, offsetY: 0, scale: 1 }), house);
  assert.deepEqual(adjustedPlacement(house, { offsetX: Number.NaN, offsetY: Number.NaN, scale: Number.NaN }), house);
  assert.equal(adjustedPlacement(house, { offsetX: 0, offsetY: 0, scale: 0 }).scale, 0.05);
});

test('select mode - delete and undo: the object and its collision go, and come back exactly', () => {
  const start: MapObjectPlacement[] = [{ type: HOUSE, col: 4, row: 5, mirror: true, offsetX: 2, scale: 1.25 }, { type: 'rock', col: 20, row: 20 }];
  const m = new MapLayout(testMap(start));
  const map = editable(m);
  const target = map.find(start[0])!;
  map.remove(target);
  assert.equal(map.find(start[0]), undefined);
  assert.equal(state(m), fresh([start[1]]), 'the map without it: no footprint, no collision left behind');
  assert.equal(undoChange(map, { kind: 'remove', placement: start[0] }), null);
  assert.equal(state(m), fresh(start), 'undo: it is back with its orientation, offset and scale');
  // undoing a placement removes that object
  map.add({ type: CRATE, col: 1, row: 8 });
  assert.equal(undoChange(map, { kind: 'add', placement: { type: CRATE, col: 1, row: 8 } }), null);
  assert.equal(state(m), fresh(start));
  // an undo that cannot be done says why and changes nothing
  map.remove(map.find(start[1])!);
  map.add({ type: CRATE, col: 20, row: 20 });
  const blockedUndo = state(m);
  assert.match(undoChange(map, { kind: 'remove', placement: start[1] }) ?? '', /overlaps another object/);
  assert.equal(state(m), blockedUndo);
});

test('select mode - a whole session is undone step by step, and Save / Load keeps every change', () => {
  const start: MapObjectPlacement[] = [{ type: HOUSE, col: 4, row: 5 }, { type: SIGN, col: 20, row: 4 }, { type: 'rock', col: 2, row: 20 }, { type: 'city_wall', col: 10, row: 24 }];
  const m = new MapLayout(testMap(start));
  const map = editable(m);
  const history: EditorChange[] = [];
  const snapshots: string[] = [state(m)];
  const edit = (before: MapObjectPlacement, after: MapObjectPlacement | { error: string }): MapObjectPlacement => {
    assert.ok(!('error' in after), 'error' in after ? after.error : '');
    const result = replaceObject(map, before, after);
    assert.ok('object' in result, 'error' in result ? result.error : '');
    history.push({ kind: 'change', before, after });
    snapshots.push(state(m));
    return after;
  };
  // move, mirror, scale + offset, variant, place, delete
  let house = edit(start[0], movedPlacement(start[0], 14, 12));
  house = edit(house, reorientedPlacement(house, { mirror: true }));
  house = edit(house, adjustedPlacement(house, { offsetX: -3, offsetY: 5, scale: 0.75 }));
  const sign = edit(start[1], reorientedPlacement(start[1], { variant: 'sw' }));
  const crate: MapObjectPlacement = { type: CRATE, col: 25, row: 25 };
  map.add(crate);
  history.push({ kind: 'add', placement: crate });
  snapshots.push(state(m));
  map.remove(map.find(start[2])!);
  history.push({ kind: 'remove', placement: start[2] });
  const edited = state(m);

  // Save -> Load: the document holds every change, and the loaded map is the edited map
  const saved = JSON.stringify(serializeMapObjects('test_map', m.objects.filter((o) => o.structure === -1).map((o) => o.placement)));
  const loaded = parseMapObjects(JSON.parse(saved));
  const byPlace = (a: MapObjectPlacement, b: MapObjectPlacement): number => JSON.stringify(a).localeCompare(JSON.stringify(b));
  assert.deepEqual([...loaded.objects].sort(byPlace), [house, sign, start[3], crate].sort(byPlace), 'moved, mirrored, scaled, offset, re-varianted, placed; the deleted one is gone');
  assert.deepEqual(house, { type: HOUSE, col: 14, row: 12, mirror: true, offsetX: -3, offsetY: 5, scale: 0.75 });
  assert.equal(state(new MapLayout(withMapObjects(testMap(), loaded.objects))), edited, 'loading the saved document gives the same map');
  // ... also when loaded into the running editor's map (Load map JSON: every object off, the document's on)
  const other = new MapLayout(testMap(start));
  for (const o of [...other.objects]) other.removeObject(o);
  for (const p of loaded.objects) other.addObject(p);
  assert.equal(state(other), edited);

  // Undo, newest first: each step gives back exactly the map before it
  while (history.length) {
    assert.equal(undoChange(map, history.pop()!), null);
    assert.equal(state(m), snapshots.pop());
  }
  assert.equal(state(m), fresh(start), 'everything undone: the map as it was opened');
});

test('gameplay interface: on in the game, never initialized on the editor page', () => {
  const read = (file: string): string => fs.readFileSync(file, 'utf8');
  assert.equal(isGameplayUiEnabled(), true, 'the game runs with its interface unless a tool page turns it off');

  // the game scene creates the gameplay interface only when it is on: the UI scene (every window, the HUD, the quest
  // tracker, the shortcuts), the tutorial quests, the name plate and Esc
  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /if \(isGameplayUiEnabled\(\)\) \{\s+this\.beginTutorialQuest\(character\);[\s\S]{0,260}?this\.scene\.launch\(SCENES\.GameUI, \{ characterId: character\.id \}\);\s+\}/, 'the UI scene is launched behind the switch');
  assert.equal(scene.match(/this\.scene\.launch\(SCENES\.GameUI/g)?.length, 1, 'and nowhere else');
  assert.equal(scene.match(/this\.beginTutorialQuest\(/g)?.length, 1, 'quests begin there only');
  assert.match(scene, /this\.hud = isGameplayUiEnabled\(\) \? new GameHud\(this, character\) : null;/);
  assert.equal(scene.match(/new GameHud\(/g)?.length, 1);
  assert.match(scene, /if \(isGameplayUiEnabled\(\)\) this\.input\.keyboard\?\.on\('keydown-ESC', onEscape\);/);
  // every use of the UI scene from the game scene asks first whether it is running
  const uses = scene.match(/this\.scene\.get\(SCENES\.GameUI\)/g)?.length ?? 0;
  const guarded = scene.match(/this\.scene\.isActive\(SCENES\.GameUI\)/g)?.length ?? 0;
  assert.ok(uses > 0 && guarded >= uses, `${uses} uses of the UI scene, ${guarded} checks that it runs`);

  // only the editor page switches it off, and before the game's entry is evaluated
  const scan = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? scan(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  const callers = scan('src').filter((f) => f.endsWith('.ts') && /disableGameplayUi\(\)/.test(read(f)) && !f.endsWith('core/GameplayUi.ts'));
  assert.deepEqual(callers, ['src/world/editor/editorRuntime.ts'], 'nothing in the game turns its own interface off');
  const standalone = read('src/world/editor/standalone.ts');
  const runtime = standalone.indexOf("import './editorRuntime';");
  const main = standalone.indexOf("import '../../main';");
  assert.ok(runtime > 0 && main > runtime, 'editorRuntime is imported before the game entry');
  assert.ok(!/^import /m.test(read('src/core/GameplayUi.ts')), 'the switch depends on nothing');

  // no key pressed on the editor page reaches the game; Delete and Escape are the editor's
  assert.match(standalone, /window\.addEventListener\(\s*type,\s*\(event\) => \{\s*event\.stopImmediatePropagation\(\);[\s\S]*?\},\s*true,\s*\);/, 'keys stop in the capture phase, before the game listens');
  assert.match(standalone, /if \(current\?\.handleKeyDown\(event\)\) event\.preventDefault\(\);/);
  const editor = read('src/world/editor/MapObjectEditor.ts');
  assert.match(editor, /if \(event\.key === 'Delete'\) \{[^}]*else this\.deleteSelected\(\);/);
  assert.match(editor, /if \(event\.key === 'Escape'\) \{\s+this\.cancelDrag\(\);\s+this\.select\(null\);/);
  for (const id of ['modePlace', 'modeSelect', 'modeWalk', 'undo', 'delete', 'deselect', 'selInfo']) assert.ok(editor.includes(`data-id="${id}"`), `panel control ${id}`);
  // edits of a selected object go through the tested steps; the history is data, so undo needs only the map
  for (const step of ['replaceObject(this.objects, before, after)', 'undoChange(this.objects, last)', 'draggedPlacement(drag.origin, drag.grab,', 'reorientedPlacement(this.selected, { mirror })', 'adjustedPlacement(this.selected, {']) assert.ok(editor.includes(step), step);
  assert.ok(!/from 'phaser'/.test(read('src/world/editor/ObjectEditing.ts')), 'the editing steps are pure');
});
