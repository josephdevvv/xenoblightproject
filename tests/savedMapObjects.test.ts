import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
// @ts-expect-error - plain JS modules of the dev server (vite.config.ts)
import { createEditorAuth, createEditorMiddleware, SESSION_COOKIE } from '../tools/map-editor/auth.mjs';
// @ts-expect-error - plain JS module of the dev server (vite.config.ts)
import { cleanMapDocument, createSavedMapStore, formatSavedMaps } from '../tools/map-editor/savedMaps.mjs';
import { EDITOR_FIXTURES } from '../src/world/editor/EditorFixtures';
import { adjustedPlacement, movedPlacement, reorientedPlacement, replaceObject, samePlacement, type EditableObjects } from '../src/world/editor/ObjectEditing';
import { MAP_REGISTRY } from '../src/world/loading/MapRegistry';
import type { MapDefinition, MapObjectPlacement } from '../src/world/MapData';
import { MapLayout, type ObjectInstance } from '../src/world/MapLayout';
import { ASHEN_CROSSROADS } from '../src/world/maps/AshenCrossroads';
import { ASHEN_FOREST1 } from '../src/world/maps/AshenForest1';
import { DAWNKEEP } from '../src/world/maps/Dawnkeep';
import { parseSavedMapObjects, savedMapObjects, savedObjectsProblem, setSavedMapObjects, withSavedObjects } from '../src/world/maps/SavedMapObjects';
import { serializeMapObjects } from '../src/world/objects/MapObjectData';
import { environmentArtAssets } from '../src/world/objects/ObjectRegistry';
import savedFile from '../src/world/maps/data/savedMapObjects.json';

// "Save to project": the editor writes a map's objects into src/world/maps/data/savedMapObjects.json through the dev
// server's authenticated API, and the game plays a saved map with those objects.

const SAVED_FILE = 'src/world/maps/data/savedMapObjects.json';
const BUILT_IN: Record<string, MapDefinition> = { [ASHEN_CROSSROADS.id]: ASHEN_CROSSROADS, [DAWNKEEP.id]: DAWNKEEP, [ASHEN_FOREST1.id]: ASHEN_FOREST1 };

function testMap(objects: MapObjectPlacement[] = []): MapDefinition {
  return { id: 'test_map', name: 'Test', cols: 30, rows: 30, seed: 7, paths: [], vents: [], objects, structures: [], spawn: { col: 0, row: 0 } };
}
const R = 0.22;
/** Everything of a map its objects decide: placements, footprints, depth boxes, ground points and collision. */
function state(m: MapLayout): string {
  let area = '';
  for (let y = 0.125; y < m.rows; y += 0.25) for (let x = 0.125; x < m.cols; x += 0.25) area += m.isAreaFree({ minX: x - R, minY: y - R, maxX: x + R, maxY: y + R }) ? '1' : '0';
  const objects = m.objects.map((o) => [o.placement, o.box, o.depthBox, o.centre, o.blockedTiles]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return JSON.stringify({ objects, area });
}
/** Runs `work` with console.error collected instead of printed. */
function quietly<T>(work: () => T): { result: T; errors: string[] } {
  const errors: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void errors.push(args.join(' '));
  try {
    return { result: work(), errors };
  } finally {
    console.error = original;
  }
}
const tempFile = (): string => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xb-saved-maps-')), 'data', 'savedMapObjects.json');

test('the game plays a saved map with its saved objects, any other map as defined', () => {
  const definition = testMap([{ type: 'rock', col: 5, row: 5 }, { type: 'city_wall', col: 10, row: 10 }]);
  assert.equal(savedMapObjects('test_map'), null);
  assert.equal(withSavedObjects(definition), definition, 'never saved: the definition itself, untouched');

  const saved: MapObjectPlacement[] = [{ type: 'rock', col: 8, row: 9 }, { type: 'city_wall', col: 12, row: 20, mirror: true }, { type: 'dk2_barricade_a', col: 3, row: 14, scale: 1.25, offsetX: 4 }];
  setSavedMapObjects('test_map', saved);
  try {
    assert.deepEqual(savedMapObjects('test_map'), saved);
    const played = withSavedObjects(definition);
    assert.deepEqual(played.objects, saved, 'the saved objects replace the built-in ones');
    assert.deepEqual({ ...played, objects: [] }, { ...definition, objects: [] }, 'nothing else of the map changes (size, ground, structures, spawn)');
    assert.equal(withSavedObjects(definition), played, 'resolved once per map and saved list');
    assert.equal(state(new MapLayout(played)), state(new MapLayout(testMap(saved))), 'collision, footprints and depth boxes are those of the saved objects');
    assert.deepEqual(environmentArtAssets(played.objects).map((a) => a.key), environmentArtAssets(saved).map((a) => a.key), 'the textures the saved objects draw are the ones requested');
    assert.equal(definition.objects.length, 2, 'the definition is not modified');

    // saved objects the game could not play are never loaded: the built-in layout is used and the reason is logged
    for (const bad of [
      [{ type: 'rock', col: 5, row: 5 }, { type: 'rock', col: 5, row: 5 }], // two objects on one lot
      [{ type: 'no_such_asset', col: 4, row: 4 }], // an asset that does not exist (any more)
      [{ type: 'rock', col: 0, row: 0 }], // on the spawn
      [{ type: 'rock', col: 40, row: 5 }], // outside the map
    ] as MapObjectPlacement[][]) {
      setSavedMapObjects('test_map', bad);
      assert.ok(savedObjectsProblem(definition, bad), JSON.stringify(bad));
      const { result, errors } = quietly(() => withSavedObjects(definition));
      assert.equal(result, definition, 'fallback: the built-in layout');
      assert.equal(errors.length, 1);
      assert.match(errors[0], /the saved objects of "test_map" cannot be played .* its built-in layout is used/);
      assert.equal(quietly(() => withSavedObjects(definition)).errors.length, 0, 'logged once, not on every load');
    }
    // an empty list is a saved map too: a map without objects
    setSavedMapObjects('test_map', []);
    assert.deepEqual(withSavedObjects(definition).objects, []);
  } finally {
    setSavedMapObjects('test_map', null);
  }
  assert.equal(withSavedObjects(definition), definition, 'removed from the saved maps: the built-in layout again');
});

test('the saved-maps file is read strictly: format, version, one document per map', () => {
  const doc = (mapId: string, objects: unknown[] = []): unknown => ({ format: 'xenoblight-map-objects', version: 2, mapId, objects });
  const file = (maps: Record<string, unknown>, extra: Record<string, unknown> = {}): unknown => ({ format: 'xenoblight-saved-map-objects', version: 1, maps, ...extra });
  assert.deepEqual([...parseSavedMapObjects(file({}))], []);
  const read = parseSavedMapObjects(file({ dawnkeep: doc('dawnkeep', [{ type: 'rock', col: 1, row: 2, mirror: true, scale: 1.5 }]), ashen_crossroads: doc('ashen_crossroads') }));
  assert.deepEqual(read.get('dawnkeep'), [{ type: 'rock', col: 1, row: 2, mirror: true, scale: 1.5 }]);
  assert.deepEqual(read.get('ashen_crossroads'), []);
  assert.throws(() => parseSavedMapObjects({ maps: {} }), /not a saved-maps file/);
  assert.throws(() => parseSavedMapObjects(doc('dawnkeep')), /not a saved-maps file/);
  assert.throws(() => parseSavedMapObjects(file({}, { version: 2 })), /newer than this build/);
  assert.throws(() => parseSavedMapObjects(file({}, { maps: [] })), /"maps" must be an object/);
  assert.throws(() => parseSavedMapObjects(file({ dawnkeep: doc('ashen_crossroads') })), /map "dawnkeep" holds a document written for "ashen_crossroads"/);
  assert.throws(() => parseSavedMapObjects(file({ dawnkeep: doc('dawnkeep', [{ type: 'rock', col: 1.5, row: 1 }]) })), /map "dawnkeep": .*entry 0 \(rock\) needs a whole col and row/);
});

test('the file in the project: every saved map is a real map the game can play, without editor placeholders', () => {
  const saved = parseSavedMapObjects(savedFile);
  assert.deepEqual(parseSavedMapObjects(JSON.parse(fs.readFileSync(SAVED_FILE, 'utf8'))), saved);
  for (const f of EDITOR_FIXTURES) assert.ok(!fs.readFileSync(SAVED_FILE, 'utf8').includes(`"${f.id}"`), `${f.id} is an editor placeholder`);
  for (const [id, objects] of saved) {
    const definition = BUILT_IN[id];
    assert.ok(definition, `"${id}" is not a map of the game`);
    assert.equal(savedObjectsProblem(definition, objects), null, `the saved objects of "${id}" can be played`);
    assert.deepEqual(savedMapObjects(id), objects, 'loaded when the game starts');
  }
  // what the game loads for each map: its saved objects when there are any, else the layout its definition builds
  assert.deepEqual(Object.keys(MAP_REGISTRY).sort(), Object.keys(BUILT_IN).sort());
  for (const [id, definition] of Object.entries(BUILT_IN)) {
    const played = MAP_REGISTRY[id].definition() as MapDefinition;
    const objects = saved.get(id);
    if (objects) assert.deepEqual(played.objects, objects, `${id}: saved objects`);
    else assert.equal(played, definition, `${id}: nothing saved - the built-in layout, as before`);
    const requested = new Set(MAP_REGISTRY[id].assets.map((a) => a.key));
    for (const asset of environmentArtAssets(played.objects)) assert.ok(requested.has(asset.key), `${id}: ${asset.key} is requested when the map loads`);
    new MapLayout(played); // loads
  }
});

test('the server writes the file: one map at a time, the other maps kept, one object per line', () => {
  const file = tempFile();
  let writes = 0;
  const store = createSavedMapStore({ file, onWrite: () => writes++ });
  assert.deepEqual(store.list(), { ok: true, maps: {} }, 'no file yet: nothing saved');

  const town: MapObjectPlacement[] = [{ type: 'dk2_wall', col: 38, row: 89 }, { type: 'dk2_barricade_a', col: 40, row: 82, mirror: true, scale: 1.25 }, { type: 'dk2_brazier_b', col: 42, row: 83, offsetX: 6, offsetY: -4 }];
  assert.deepEqual(store.save(serializeMapObjects('dawnkeep', town)), { ok: true, mapId: 'dawnkeep', objects: 3 });
  assert.deepEqual(store.save(serializeMapObjects('ashen_crossroads', [{ type: 'rock', col: 1, row: 1 }])), { ok: true, mapId: 'ashen_crossroads', objects: 1 });
  assert.equal(writes, 2);
  const text = fs.readFileSync(file, 'utf8');
  assert.deepEqual([...parseSavedMapObjects(JSON.parse(text))], [['ashen_crossroads', [{ type: 'rock', col: 1, row: 1 }]], ['dawnkeep', town]], 'the game reads back exactly what was saved, maps sorted by id');
  assert.ok(text.includes('\n    {"type":"dk2_barricade_a","col":40,"row":82,"mirror":true,"scale":1.25},\n'), 'one object per line');
  assert.ok(text.endsWith('}\n') && !fs.existsSync(`${file}.tmp`), 'written whole, no temporary file left');
  assert.equal(formatSavedMaps({}), '{\n "format": "xenoblight-saved-map-objects",\n "version": 1,\n "maps": {}\n}\n', 'the empty file, as committed');

  // saving a map again replaces that map only
  assert.deepEqual(store.save(serializeMapObjects('dawnkeep', town.slice(0, 1))), { ok: true, mapId: 'dawnkeep', objects: 1 });
  assert.deepEqual(store.list(), { ok: true, maps: { ashen_crossroads: 1, dawnkeep: 1 } });
  // removing a map: the game plays its built-in layout again; the other map stays
  assert.deepEqual(store.discard('dawnkeep'), { ok: true, mapId: 'dawnkeep', removed: true });
  assert.deepEqual(store.discard('dawnkeep'), { ok: true, mapId: 'dawnkeep', removed: false });
  assert.deepEqual([...parseSavedMapObjects(JSON.parse(fs.readFileSync(file, 'utf8'))).keys()], ['ashen_crossroads']);

  // a file this server cannot read is never overwritten (that would lose saved maps)
  fs.writeFileSync(file, '{ "format": "something else" }');
  const refused = store.save(serializeMapObjects('dawnkeep', town));
  assert.equal(refused.ok, false);
  assert.match(refused.error, /not in the format this server writes/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{ "format": "something else" }');
});

test('what the browser sends is rebuilt field by field: only valid placements of real assets are written', () => {
  const doc = (objects: unknown, extra: Record<string, unknown> = {}): unknown => ({ format: 'xenoblight-map-objects', version: 2, mapId: 'dawnkeep', objects, ...extra });
  assert.deepEqual(cleanMapDocument(doc([{ type: 'rock', col: 1, row: 2, mirror: false, variant: null, offsetX: 0, offsetY: 0, scale: 1, junk: 'x', __proto__: { evil: 1 } }], { other: 1 })), {
    format: 'xenoblight-map-objects',
    version: 2,
    mapId: 'dawnkeep',
    objects: [{ type: 'rock', col: 1, row: 2 }],
  });
  assert.deepEqual(cleanMapDocument(doc([{ type: 'fx', col: 3, row: 4, mirror: true, variant: 'sw', offsetX: -2.5, offsetY: 7, scale: 0.75 }])).objects, [{ type: 'fx', col: 3, row: 4, mirror: true, variant: 'sw', offsetX: -2.5, offsetY: 7, scale: 0.75 }]);
  const refused: [unknown, RegExp][] = [
    [{ objects: [] }, /not a map objects document/],
    [doc([], { version: 1 }), /unsupported document version/],
    [doc([], { mapId: '__proto__' }), /invalid map id/],
    [doc([], { mapId: '../../etc' }), /invalid map id/],
    [doc([], { mapId: 'Dawnkeep' }), /invalid map id/],
    [doc('nope'), /"objects" must be a list/],
    [doc([null]), /object 0 is not an object/],
    [doc([{ type: 'rock', col: 1, row: 1 }, { type: 'rock', col: 1.5, row: 1 }]), /object 1 \(rock\) needs a whole col and row/],
    [doc([{ type: 'rock', col: -1, row: 1 }]), /needs a whole col and row/],
    [doc([{ type: '<script>', col: 1, row: 1 }]), /invalid type/],
    [doc([{ type: 'rock', col: 1, row: 1, scale: 0 }]), /invalid scale/],
    [doc([{ type: 'rock', col: 1, row: 1, offsetX: '4' }]), /invalid offsetX/],
    [doc([{ type: 'rock', col: 1, row: 1, mirror: 'yes' }]), /invalid mirror/],
    [doc([{ type: 'rock', col: 1, row: 1, variant: 'a b' }]), /invalid variant/],
    [doc([{ type: EDITOR_FIXTURES[0].id, col: 1, row: 1 }]), /is an editor placeholder: the game cannot load it/],
  ];
  for (const [raw, reason] of refused) assert.throws(() => cleanMapDocument(raw), reason);
  // nothing is written for a refused document
  const file = tempFile();
  const store = createSavedMapStore({ file });
  const result = store.save(doc([{ type: EDITOR_FIXTURES[0].id, col: 1, row: 1 }]));
  assert.equal(result.ok, false);
  assert.ok(!fs.existsSync(file));
});

interface Reply {
  status: number;
  body: string;
  passed: boolean;
}
/** One request through the editor's gate. */
async function request(gate: (req: unknown, res: unknown, next: () => void) => Promise<void>, method: string, url: string, options: { cookie?: string; body?: unknown } = {}): Promise<Reply> {
  const req = Object.assign(Readable.from(options.body === undefined ? [] : [Buffer.from(typeof options.body === 'string' ? options.body : JSON.stringify(options.body))]), {
    method,
    url,
    headers: options.cookie ? { cookie: options.cookie } : {},
    socket: { remoteAddress: '127.0.0.1' },
  });
  const reply: Reply = { status: 200, body: '', passed: false };
  await new Promise<void>((resolve) => {
    const res = {
      set statusCode(v: number) {
        reply.status = v;
      },
      setHeader() {},
      end(body?: string) {
        reply.body = body ?? '';
        resolve();
      },
    };
    void gate(req, res, () => {
      reply.passed = true;
      resolve();
    });
  });
  return reply;
}

test('the save routes are the editor session\'s only: 401 and nothing written without one', async () => {
  const file = tempFile();
  const auth = createEditorAuth({ password: 'made-up-for-the-save-route-tests' });
  const gate = createEditorMiddleware({ auth, loginHtml: '<login>', disabledHtml: '<closed>', savedMaps: createSavedMapStore({ file }), saveBodyLimit: 2048 });
  const document = serializeMapObjects('dawnkeep', [{ type: 'dk2_wall', col: 38, row: 89 }]);

  for (const cookie of [undefined, `${SESSION_COOKIE}=not-a-session`]) {
    for (const [action, body] of [['save-map', document], ['discard-map', { mapId: 'dawnkeep' }]] as const) {
      const reply = await request(gate, 'POST', `/map-editor/api/${action}`, { cookie, body });
      assert.equal(reply.status, 401, `${action} without a session`);
      assert.ok(!reply.passed && !fs.existsSync(file), 'nothing reached the store');
    }
  }

  const login = auth.login('made-up-for-the-save-route-tests');
  assert.ok(login.ok);
  const cookie = `${SESSION_COOKIE}=${login.token}`;
  const saved = await request(gate, 'POST', '/map-editor/api/save-map', { cookie, body: document });
  assert.deepEqual([saved.status, JSON.parse(saved.body)], [200, { ok: true, mapId: 'dawnkeep', objects: 1 }]);
  assert.deepEqual(parseSavedMapObjects(JSON.parse(fs.readFileSync(file, 'utf8'))).get('dawnkeep'), [{ type: 'dk2_wall', col: 38, row: 89 }]);
  // a refused document: 400 with the reason, the file as it was
  const before = fs.readFileSync(file, 'utf8');
  const bad = await request(gate, 'POST', '/map-editor/api/save-map', { cookie, body: { ...document, objects: [{ type: 'fixture_crate_32', col: 1, row: 1 }] } });
  assert.equal(bad.status, 400);
  assert.match(JSON.parse(bad.body).error, /editor placeholder/);
  assert.equal((await request(gate, 'POST', '/map-editor/api/save-map', { cookie, body: 'not json' })).status, 400);
  assert.equal((await request(gate, 'POST', '/map-editor/api/save-map', { cookie, body: { ...document, objects: Array.from({ length: 200 }, (_, i) => ({ type: 'dk2_wall', col: i, row: 1 })) } })).status, 400, 'a body over the limit is refused');
  assert.equal((await request(gate, 'GET', '/map-editor/api/save-map', { cookie })).status, 404, 'POST only');
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  const removed = await request(gate, 'POST', '/map-editor/api/discard-map', { cookie, body: { mapId: 'dawnkeep' } });
  assert.deepEqual([removed.status, JSON.parse(removed.body)], [200, { ok: true, mapId: 'dawnkeep', removed: true }]);
  assert.deepEqual([...parseSavedMapObjects(JSON.parse(fs.readFileSync(file, 'utf8')))], []);
  // after logout the routes are closed again
  auth.logout(login.token);
  assert.equal((await request(gate, 'POST', '/map-editor/api/save-map', { cookie, body: document })).status, 401);
  // a gate without a store (no project to write to) has no such route
  const bare = createEditorMiddleware({ auth: createEditorAuth({ password: 'x' }), loginHtml: '', disabledHtml: '' });
  assert.equal((await request(bare, 'POST', '/map-editor/api/save-map', { body: document })).status, 401);
});

test('edit in the editor -> Save to project -> the game loads the edited map', () => {
  // an editing session on the real Dawnkeep, through the same steps the editor's Select mode uses
  const layout = new MapLayout(DAWNKEEP);
  const map: EditableObjects<ObjectInstance> = {
    add: (p) => layout.addObject(p),
    remove: (o) => layout.removeObject(o),
    find: (p) => layout.objects.find((o) => o.structure === -1 && samePlacement(o.placement, p)),
  };
  const barricade = DAWNKEEP.objects.find((o) => o.type === 'dk2_barricade_a' && o.col === 40 && o.row === 86)!;
  const brazier = DAWNKEEP.objects.find((o) => o.type === 'dk2_brazier_b' && o.col === 44 && o.row === 85)!;
  assert.ok(barricade && brazier, 'the objects this test edits are in Dawnkeep');
  const edit = (before: MapObjectPlacement, after: MapObjectPlacement | { error: string }): MapObjectPlacement => {
    assert.ok(!('error' in after));
    const result = replaceObject(map, before, after);
    assert.ok('object' in result, 'error' in result ? result.error : '');
    return after;
  };
  let moved = edit(barricade, movedPlacement(barricade, 40, 82));
  moved = edit(moved, reorientedPlacement(moved, { mirror: true }));
  moved = edit(moved, adjustedPlacement(moved, { offsetX: 0, offsetY: 0, scale: 1.25 }));
  map.remove(map.find(brazier)!);
  const edited = state(layout);

  // Save to project: the editor's document through the server's store into a file ...
  const document = serializeMapObjects(DAWNKEEP.id, layout.objects.filter((o) => o.structure === -1).map((o) => o.placement));
  const file = tempFile();
  assert.deepEqual(createSavedMapStore({ file }).save(JSON.parse(JSON.stringify(document))), { ok: true, mapId: 'dawnkeep', objects: DAWNKEEP.objects.length - 1 });
  // ... which the game reads when it starts
  const saved = parseSavedMapObjects(JSON.parse(fs.readFileSync(file, 'utf8'))).get(DAWNKEEP.id)!;
  assert.deepEqual(saved, document.objects);
  const previous = savedMapObjects(DAWNKEEP.id);
  setSavedMapObjects(DAWNKEEP.id, saved);
  try {
    const played = MAP_REGISTRY[DAWNKEEP.id].definition() as MapDefinition;
    assert.equal(state(new MapLayout(played)), edited, 'the game plays exactly the map that was on the editor\'s screen');
    assert.ok(played.objects.some((o) => samePlacement(o, moved) && o.mirror === true && o.scale === 1.25), 'moved, mirrored and scaled');
    assert.ok(!played.objects.some((o) => samePlacement(o, brazier)) && !played.objects.some((o) => samePlacement(o, barricade)), 'the deleted object is gone, the moved one left its old place');
    assert.deepEqual({ ...played, objects: [] }, { ...DAWNKEEP, objects: [] }, 'the rest of Dawnkeep is its definition');
  } finally {
    setSavedMapObjects(DAWNKEEP.id, previous);
  }
  // the built-in map saved unedited is the built-in map: saving changes nothing by itself
  for (const definition of Object.values(BUILT_IN)) {
    const untouched = new MapLayout(definition);
    const round = cleanMapDocument(JSON.parse(JSON.stringify(serializeMapObjects(definition.id, untouched.objects.filter((o) => o.structure === -1).map((o) => o.placement)))));
    assert.deepEqual(round.objects, definition.objects, `${definition.id}: the saved document is the definition's object list`);
    assert.equal(savedObjectsProblem(definition, round.objects), null);
  }
});

test('wiring: the game only reads the file; the editor page saves through its authenticated API', () => {
  const read = (file: string): string => fs.readFileSync(file, 'utf8');
  const registry = read('src/world/loading/MapRegistry.ts');
  assert.match(registry, /definition: \(\) => withSavedObjects\(ASHEN_CROSSROADS\),/);
  assert.match(registry, /definition: \(\) => withSavedObjects\(DAWNKEEP\),/);
  // the game reads: nothing outside the editor folder tells the page what is saved, and no game code writes files
  const scan = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? scan(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  const callers = scan('src').filter((f) => f.endsWith('.ts') && /setSavedMapObjects\(/.test(read(f)) && !f.endsWith('maps/SavedMapObjects.ts'));
  assert.deepEqual(callers, ['src/world/editor/standalone.ts']);
  const reader = read('src/world/maps/SavedMapObjects.ts');
  assert.match(reader, /import saved from '\.\/data\/savedMapObjects\.json';/);
  assert.ok(!/from 'phaser'|fetch\(|localStorage/.test(reader), 'plain data: bundled with the game, no request, no storage');

  // the editor page: the document goes to the session's API, and the page is told what the file holds afterwards
  const standalone = read('src/world/editor/standalone.ts');
  assert.match(standalone, /fetch\(`\$\{API\}\$\{action\}`, \{ method: 'POST', credentials: 'same-origin', headers: \{ 'Content-Type': 'application\/json' \}, body: JSON\.stringify\(body\) \}\)/);
  assert.match(standalone, /const problem = savedObjectsProblem\(scene\.map\.definition, document\.objects\);\s+if \(problem\) return/, 'a map the game could not load is refused before anything is written');
  assert.match(standalone, /const error = await projectCall\('save-map', document\);\s+if \(error\) return \{ ok: false, error \};\s+setSavedMapObjects\(mapId, document\.objects\);/);
  assert.ok(standalone.includes(`const SAVED_MAPS_FILE = '${SAVED_FILE}';`));
  const editor = read('src/world/editor/MapObjectEditor.ts');
  for (const id of ['saveProject', 'discardProject', 'projectInfo']) assert.ok(editor.includes(`data-id="${id}"`), `panel control ${id}`);
  assert.ok(!/fetch\(|localStorage|sessionStorage/.test(editor), 'the editor itself talks to no server and no storage: the page gives it the project');

  // the dev server: the store writes that one file, behind the gate; its own write does not reload the open pages
  const config = read('vite.config.ts');
  assert.ok(config.includes(`const SAVED_MAPS_FILE = '${SAVED_FILE}';`));
  assert.match(config, /createSavedMapStore\(\{ file: fileURLToPath\(new URL\(`\.\/\$\{SAVED_MAPS_FILE\}`, import\.meta\.url\)\), onWrite: \(maps: Record<string, unknown>\) => \{\s*ownWriteAt = Date\.now\(\);\s*server\.ws\.send\(\{ type: 'custom', event: SAVED_MAPS_EVENT, data: \{ format: SAVED_MAPS_FORMAT, version: SAVED_MAPS_VERSION, maps \} \}\);/);
  // ... so the open pages are sent what the file holds instead (SavedMapsLive takes it up, MapRegistry loads it)
  assert.match(config, /const SAVED_MAPS_EVENT = 'xenoblight:saved-maps';/);
  assert.match(read('src/world/maps/SavedMapsLive.ts'), /export const SAVED_MAPS_EVENT = 'xenoblight:saved-maps';/);
  assert.match(registry, /import '\.\.\/maps\/SavedMapsLive';/);
  assert.match(config, /handleHotUpdate\(\{ file \}\) \{[\s\S]*?return ownSave \? \[\] : undefined;/);
  assert.match(config, /apply: 'serve'/, 'dev server only: the built game cannot write anything');
  const gate = read('tools/map-editor/auth.mjs');
  assert.match(gate, /if \(authed && savedMaps && method === 'POST' && \(action === 'save-map' \|\| action === 'discard-map'\)\) \{/);
});

test('save: written, read back, then reported - and the server is told every map the file now holds', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xb-saved-live-'));
  const file = path.join(dir, 'saved.json');
  try {
    const told: Record<string, unknown>[] = [];
    const store = createSavedMapStore({ file, onWrite: (maps: Record<string, unknown>) => told.push(maps) });
    const doc = (mapId: string, col: number) => ({ format: 'xenoblight-map-objects', version: 2, mapId, objects: [{ type: 'dk2_brazier_a', col, row: 5, mirror: true, scale: 1.25, offsetY: 4 }], npcs: { vanguard_master: { col: 38, row: 52, mirror: true } }, portals: { dawnkeep_exit: { col: 47, row: 92, mirror: true } } });
    assert.equal(store.save(doc('dawnkeep', 3)).ok, true);
    assert.equal(store.save(doc('ashen_forest1', 7)).ok, true);
    assert.deepEqual(told.map((m) => Object.keys(m).sort()), [['dawnkeep'], ['ashen_forest1', 'dawnkeep']], 'each write reports the whole file');
    // what the pages are sent is what the game reads from the file
    const live = { format: 'xenoblight-saved-map-objects', version: 1, maps: told[1] };
    assert.deepEqual(parseSavedMapObjects(live), parseSavedMapObjects(JSON.parse(fs.readFileSync(file, 'utf8'))));
    assert.deepEqual((told[1] as Record<string, { npcs: unknown; portals: unknown }>).dawnkeep.npcs, { vanguard_master: { col: 38, row: 52, mirror: true } });
    // a removal is reported too
    assert.equal(store.discard('dawnkeep').ok, true);
    assert.deepEqual(Object.keys(told[2]!), ['ashen_forest1']);
    // the write is checked on disk before it counts
    assert.match(fs.readFileSync('tools/map-editor/savedMaps.mjs', 'utf8'),/if \(readFileSync\(file, 'utf8'\) !== text\) fail\(/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('live update: a page takes up the saved-maps file the dev server sends - objects, NPCs and portals of maps built later', async () => {
  const { applySavedMaps } = await import('../src/world/maps/SavedMapsLive');
  const { savedNpcPlacement, savedPortalPlacement } = await import('../src/world/maps/EntityPlacements');
  const before = JSON.parse(JSON.stringify(savedFile));
  try {
    const dk = (savedFile as { maps: Record<string, { objects: MapObjectPlacement[] }> }).maps.dawnkeep!;
    const moved = { ...before, maps: { ...before.maps, dawnkeep: { ...dk, objects: dk.objects.slice(1), npcs: { vanguard_master: { col: 38, row: 52, mirror: true } }, portals: { dawnkeep_exit: { col: 47, row: 92, mirror: true } } } } };
    assert.equal(applySavedMaps(moved), true);
    assert.equal(savedMapObjects('dawnkeep')?.length, dk.objects.length - 1);
    assert.equal(withSavedObjects(DAWNKEEP).objects?.length, dk.objects.length - 1, 'the next build of the map uses it');
    assert.deepEqual(savedNpcPlacement('dawnkeep', 'vanguard_master'), { col: 38, row: 52, mirror: true });
    assert.deepEqual(savedPortalPlacement('dawnkeep', 'dawnkeep_exit'), { col: 47, row: 92, mirror: true });
    // something unreadable changes nothing
    const warn = console.error;
    console.error = () => undefined;
    try {
      assert.equal(applySavedMaps({ format: 'nope' }), false);
    } finally {
      console.error = warn;
    }
    assert.equal(savedMapObjects('dawnkeep')?.length, dk.objects.length - 1);
  } finally {
    applySavedMaps(before);
  }
  assert.deepEqual(savedMapObjects('dawnkeep'), parseSavedMapObjects(before).get('dawnkeep') ?? null);
});
