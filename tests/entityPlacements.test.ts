import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
// @ts-expect-error - plain JS module of the dev server (vite.config.ts)
import { cleanMapDocument, createSavedMapStore } from '../tools/map-editor/savedMaps.mjs';
import { NPC_DEFINITIONS, npcsOnMap, type NpcDefinition } from '../src/npcs/NpcDefinition';
import { npcHeadTop, npcOriginX } from '../src/npcs/NpcEntity';
import { previewFit, previewPicture } from '../src/world/editor/ObjectEditorModel';
import { compactEntityPlacement, parseEntityPlacements, parseSavedEntities, placed, sameEntityPlacement, savedNpcPlacement, savedPortalPlacement, setSavedEntities } from '../src/world/maps/EntityPlacements';
import { parseSavedMapObjects } from '../src/world/maps/SavedMapObjects';
import { environmentAsset } from '../src/world/objects/EnvironmentAssets';
import { serializeMapObjects } from '../src/world/objects/MapObjectData';
import { portalOriginX } from '../src/world/PortalEntity';
import { onPortalTile, portalOnMap, PORTALS, portalVisualCentre, type PortalDefinition } from '../src/world/Portals';
import savedFile from '../src/world/maps/data/savedMapObjects.json';

// NPCs and portals placed in the map editor: moved to another tile and mirrored (Flip X) - never created, duplicated
// or deleted there. Their placement is saved with the map's objects; everything else stays in their definitions.

const ASHEN = 'ashen_crossroads';
const DAWNKEEP = 'dawnkeep';

test('placements: tile + mirror only; strict reading; nothing else of a definition changes', () => {
  assert.deepEqual(parseEntityPlacements(undefined, 'npcs'), {});
  assert.deepEqual(parseEntityPlacements({ roland_01: { col: 9, row: 78, mirror: true, junk: 1 }, city_guard_01: { col: 3, row: 4, mirror: false } }, 'npcs'), { roland_01: { col: 9, row: 78, mirror: true }, city_guard_01: { col: 3, row: 4 } });
  for (const [raw, reason] of [
    [[], /must be an object/],
    [{ 'Bad Id': { col: 1, row: 1 } }, /is not an id/],
    [{ a: { col: 1.5, row: 1 } }, /needs a whole col and row/],
    [{ a: { col: -1, row: 1 } }, /needs a whole col and row/],
    [{ a: { col: 1, row: 1, mirror: 'yes' } }, /invalid mirror/],
  ] as [unknown, RegExp][]) assert.throws(() => parseEntityPlacements(raw, 'npcs'), reason);
  assert.deepEqual(compactEntityPlacement({ col: 1, row: 2, mirror: false }), { col: 1, row: 2 });
  assert.ok(sameEntityPlacement({ col: 1, row: 2 }, { col: 1, row: 2, mirror: false }) && !sameEntityPlacement({ col: 1, row: 2 }, { col: 1, row: 2, mirror: true }));

  const roland = NPC_DEFINITIONS.roland_01;
  assert.equal(placed(roland, null), roland, 'not placed: the definition itself');
  const moved = placed(roland, { col: 9, row: 78, mirror: true });
  assert.deepEqual([moved.tile, moved.mirror], [{ col: 9, row: 78 }, true]);
  const rest = (d: NpcDefinition): unknown => ({ ...d, tile: null, mirror: null });
  assert.deepEqual(rest(moved), rest(roland), 'id, name, map, art, head, idle routine: untouched');
  assert.deepEqual(roland.tile, { col: 8, row: 77 }, 'the definition is not modified');
});

test('the game puts NPCs and portals where they were placed; without a placement nothing changes', () => {
  // nothing saved for these ids: exactly the definitions
  const before = npcsOnMap(ASHEN);
  for (const n of before) if (!savedNpcPlacement(ASHEN, n.id)) assert.equal(n, NPC_DEFINITIONS[n.id], n.id);
  assert.equal(before.length, Object.values(NPC_DEFINITIONS).filter((n) => n.mapId === ASHEN).length, 'no NPC is added or removed');

  const kept = { npcs: Object.fromEntries(before.flatMap((n) => (savedNpcPlacement(ASHEN, n.id) ? [[n.id, savedNpcPlacement(ASHEN, n.id)!]] : []))), portals: savedPortalPlacement(ASHEN, 'dawnkeep_gate') ? { dawnkeep_gate: savedPortalPlacement(ASHEN, 'dawnkeep_gate')! } : {} };
  const hadSaved = Object.keys(kept.npcs).length + Object.keys(kept.portals).length > 0;
  setSavedEntities(ASHEN, { npcs: { roland_01: { col: 9, row: 78, mirror: true }, no_such_npc: { col: 1, row: 1 } }, portals: { dawnkeep_gate: { col: 15, row: 4, mirror: true } } });
  try {
    const now = npcsOnMap(ASHEN);
    assert.deepEqual(now.map((n) => n.id), before.map((n) => n.id), 'the same NPCs, in the same order');
    const roland = now.find((n) => n.id === 'roland_01')!;
    assert.deepEqual([roland.tile, roland.mirror, roland.name, roland.mapId, roland.facing], [{ col: 9, row: 78 }, true, 'Roland', ASHEN, 'SW']);
    assert.equal(roland.art, NPC_DEFINITIONS.roland_01.art, 'the same art and animation');
    assert.equal(now.find((n) => n.id === 'city_guard_01'), NPC_DEFINITIONS.city_guard_01, 'an NPC that was not placed is its definition');
    // a mirrored figure keeps its feet on its tile, and its head (the quest marker) is on the other side of them
    const { anchor, frameWidth } = roland.art.meta;
    assert.equal(npcOriginX(roland), (frameWidth - anchor.x) / frameWidth);
    assert.equal(npcOriginX(NPC_DEFINITIONS.roland_01), anchor.x / frameWidth);
    const plain = npcHeadTop({ ...roland, mirror: false }, 500, 400);
    const flipped = npcHeadTop(roland, 500, 400);
    assert.deepEqual([flipped.x - 500, flipped.y], [-(plain.x - 500), plain.y], 'the head point mirrored about the feet');

    // the portal: its tile and mirror follow; its id, art and DESTINATION are the definition's
    const gate = portalOnMap(ASHEN)!;
    const base = PORTALS.dawnkeep_gate as PortalDefinition;
    assert.deepEqual([gate.id, gate.tile, gate.mirror, gate.destination, gate.facing], ['dawnkeep_gate', { col: 15, row: 4 }, true, base.destination, base.facing]);
    assert.equal(gate.art, base.art);
    assert.equal(portalOriginX(gate), (gate.art.width - gate.art.anchor.x) / gate.art.width);
    // the step-on trigger is where the portal now stands - and no longer where it stood
    const stand = (tile: { col: number; row: number }) => portalVisualCentre(tile);
    assert.ok(onPortalTile(stand(gate.tile), gate.tile) && onPortalTile({ x: 15.5, y: 4.5 }, gate.tile));
    assert.ok(!onPortalTile(stand(base.tile), gate.tile), 'the old tile no longer warps');
    // another map's portal is untouched
    assert.deepEqual(portalOnMap(DAWNKEEP)!.tile, savedPortalPlacement(DAWNKEEP, 'dawnkeep_exit') ?? (PORTALS.dawnkeep_exit as PortalDefinition).tile);
  } finally {
    setSavedEntities(ASHEN, hadSaved ? kept : null);
  }
  assert.deepEqual(npcsOnMap(ASHEN).map((n) => n.tile), before.map((n) => n.tile), 'placements removed: as before');
  assert.equal(portalOnMap('no_such_map'), undefined);
});

test('Save / Load: the map document carries the placements; the server keeps them; the game reads them back', () => {
  const document = { ...serializeMapObjects(ASHEN, [{ type: 'ashen_rock_a', col: 1, row: 1 }]), npcs: { roland_01: { col: 9, row: 78, mirror: true }, city_guard_01: { col: 14, row: 105 } }, portals: { dawnkeep_gate: { col: 15, row: 4 } } };
  // what the browser sends is rebuilt field by field
  const clean = cleanMapDocument(JSON.parse(JSON.stringify({ ...document, npcs: { ...document.npcs, city_guard_01: { col: 14, row: 105, mirror: false, name: 'x' } } })));
  assert.deepEqual([clean.npcs, clean.portals], [document.npcs, document.portals]);
  for (const [bad, reason] of [
    [{ ...document, npcs: { 'no good': { col: 1, row: 1 } } }, /npcs: invalid id/],
    [{ ...document, npcs: { __proto__x: { col: 1, row: 1 } } }, /npcs: invalid id/],
    [{ ...document, portals: { gate: { col: 1.5, row: 1 } } }, /portals: gate needs a whole col and row/],
    [{ ...document, npcs: [] }, /"npcs" must be an object/],
    [{ ...document, npcs: { a: { col: 1, row: 1, mirror: 1 } } }, /invalid mirror/],
  ] as [unknown, RegExp][]) assert.throws(() => cleanMapDocument(bad), reason);
  assert.deepEqual(Object.keys(cleanMapDocument(serializeMapObjects(ASHEN, []))), ['format', 'version', 'mapId', 'objects'], 'a map without placements is written as before');

  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xb-entities-')), 'savedMapObjects.json');
  const store = createSavedMapStore({ file });
  assert.deepEqual(store.save(document), { ok: true, mapId: ASHEN, objects: 1 });
  assert.equal(store.save(serializeMapObjects(DAWNKEEP, [])).ok, true);
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(text.includes('\n   "npcs": {"roland_01":{"col":9,"row":78,"mirror":true},"city_guard_01":{"col":14,"row":105}},\n   "portals": {"dawnkeep_gate":{"col":15,"row":4}}\n'), 'one table per line, after the objects');
  const read = parseSavedEntities(JSON.parse(text));
  assert.deepEqual(read.get(ASHEN), { npcs: document.npcs, portals: document.portals });
  assert.deepEqual(read.get(DAWNKEEP), { npcs: {}, portals: {} });
  assert.deepEqual(parseSavedMapObjects(JSON.parse(text)).get(ASHEN), [{ type: 'ashen_rock_a', col: 1, row: 1 }], 'the objects are read as before');
  // saving the map again without them takes them out; removing the map removes them
  assert.equal(store.save(serializeMapObjects(ASHEN, [])).ok, true);
  assert.deepEqual(parseSavedEntities(JSON.parse(fs.readFileSync(file, 'utf8'))).get(ASHEN), { npcs: {}, portals: {} });

  // the file in the project: every saved placement belongs to an NPC / portal of that very map
  for (const [mapId, entities] of parseSavedEntities(savedFile)) {
    for (const id of Object.keys(entities.npcs)) assert.equal((NPC_DEFINITIONS as Record<string, NpcDefinition>)[id]?.mapId, mapId, `npc ${id} on ${mapId}`);
    for (const id of Object.keys(entities.portals)) assert.equal((PORTALS as Record<string, PortalDefinition>)[id]?.mapId, mapId, `portal ${id} on ${mapId}`);
  }
});

test('asset preview: the whole sprite, centred, aspect kept, in the 200 x 200 square - from 32 px to 512 px', () => {
  for (const [w, h] of [[32, 32], [48, 48], [64, 112], [96, 128], [128, 96], [224, 224], [288, 342], [480, 483], [512, 512], [448, 512], [512, 200]]) {
    const f = previewFit(w, h, 200);
    assert.ok(f.x >= 8 && f.y >= 8 && f.x + f.width <= 192 && f.y + f.height <= 192, `${w} x ${h}: inside the square with its margin`);
    assert.ok(Math.abs((200 - f.width) / 2 - f.x) <= 0.5 && Math.abs((200 - f.height) / 2 - f.y) <= 0.5, `${w} x ${h}: centred`);
    assert.ok(Math.abs(f.width / f.height - w / h) < 0.02, `${w} x ${h}: aspect ratio kept`);
    assert.ok(f.width >= 92 || f.height >= 92, `${w} x ${h}: fills the square as far as it can`);
    if (w <= 92 && h <= 92) assert.ok(Number.isInteger(f.scale) && f.scale >= 2, `${w} x ${h}: enlarged by a whole number (${f.scale}x)`);
  }
  assert.deepEqual(previewFit(32, 32, 200), { x: 20, y: 20, width: 160, height: 160, scale: 5 });
  assert.deepEqual(previewFit(512, 512, 200), { x: 8, y: 8, width: 184, height: 184, scale: 184 / 512 });
  // a walk-in ruin's image is a sheet (its picture + the front pieces below it): the preview shows the picture only
  const house = environmentAsset('ashen_house_stone')!;
  const picture = previewPicture(house)!;
  assert.deepEqual([picture.x, picture.y, picture.w], [0, 0, house.texture.width]);
  assert.ok(picture.h < house.texture.height && house.layers!.filter((l) => l.at).every((l) => l.crop!.y >= picture.h), 'the copies below are left out');
  assert.equal(previewPicture(environmentAsset('ashen_rock_a')!), null, 'a plain image is shown whole');
  assert.equal(previewPicture(environmentAsset('dk2_keep')!), null);
  assert.deepEqual([environmentAsset('dk2_keep')!.texture.width, environmentAsset('dk2_keep')!.texture.height], [512, 512], 'a 512 x 512 asset exists to preview');
});

test('wiring: the editor moves and mirrors existing NPCs and portals - it never creates, duplicates or deletes one', () => {
  const read = (file: string): string => fs.readFileSync(file, 'utf8');
  const editor = read('src/world/editor/MapObjectEditor.ts');
  const page = read('src/world/editor/standalone.ts');
  // the page hands the editor the scene's own NPC entities and portal, placed through their own `place`
  assert.match(page, /place: \(p\) => npc\.place\(\{ col: p\.col, row: p\.row \}, p\.mirror === true\),/);
  assert.match(page, /place: \(p\) => portal\.place\(\{ col: p\.col, row: p\.row \}, p\.mirror === true\),/);
  assert.ok(!/new NpcEntity|new PortalEntity|\.destroy\(\)|npcs\.(push|splice|pop|shift)|scene\.portal =/.test(page.replace('editor.destroy();', '')), 'no NPC or portal is made or removed');
  assert.match(page, /setSavedEntities\(mapId, \{ npcs: document\.npcs, portals: document\.portals \}\);/);
  // the editor: picked in Select mode, moved tile by tile onto tiles it may stand on, mirrored, undone as one step
  for (const piece of ["const entity = this.pickEntity(pointer);", "const problem = this.entityProblem(entity, col, row);", "this.placeEntity(this.entity, before, { ...before, mirror });", "if (last.kind === 'entity') {", "entity.place(last.before);", "if (npcs) document.npcs = npcs;", "const entities = doc.mapId === null || doc.mapId === this.host.mapId ? this.loadEntities(raw) : '';"]) assert.ok(editor.includes(piece), piece);
  assert.match(editor, /if \(this\.entity\) return this\.say\('NPCs and portals are only moved and mirrored here - they are never deleted\.', true\);/);
  // the entities themselves: `place` moves figure, depth, name and marker; where they stand is asked of the definition
  const npc = read('src/npcs/NpcEntity.ts');
  assert.match(npc, /place\(tile: \{ col: number; row: number \}, mirror: boolean\): void \{\s+this\.definition = \{ \.\.\.this\.definition, tile: \{ col: tile\.col, row: tile\.row \}, mirror \};/);
  assert.match(npc, /const \{ col, row \} = this\.definition\.tile;\s+return \{ x: col \+ 0\.5, y: row \+ 0\.5 \};/, 'the point a talk walks to follows the placement');
  const portal = read('src/world/PortalEntity.ts');
  assert.match(portal, /place\(tile: \{ col: number; row: number \}, mirror: boolean\): void \{\s+this\.definition = \{ \.\.\.this\.definition, tile: \{ col: tile\.col, row: tile\.row \}, mirror \};/);
  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /const portal = portalOnMap\(this\.mapId\);/);
  assert.match(scene, /onPortalTile\(this\.player\.getTilePosition\(\), this\.portal\.definition\.tile\)/, 'the step-on trigger reads the portal where it stands now');
  assert.match(scene, /this\.npcs = npcsOnMap\(this\.mapId\)/);
  // the asset list: a list with a picture beside it while hovered; nearest neighbour; gone when the pointer leaves
  for (const piece of ["on('asset', 'mouseover', (e) => {", "on('asset', 'mouseleave', () => this.hidePreview());", 'ctx.imageSmoothingEnabled = false;', '<canvas width="200" height="200"></canvas>']) assert.ok(editor.includes(piece), piece);
  assert.match(editor, /\.xb-asset-preview \{[^}]*width: 200px; height: 200px;[^}]*pointer-events: none;/);
  assert.match(editor, /\.xb-asset-preview canvas \{[^}]*image-rendering: pixelated;/);
  // the game itself never tells a page what is saved
  const scan = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? scan(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  assert.deepEqual(scan('src').filter((f) => f.endsWith('.ts') && /setSavedEntities\(/.test(read(f)) && !f.endsWith('maps/EntityPlacements.ts')), ['src/world/editor/standalone.ts']);
});
