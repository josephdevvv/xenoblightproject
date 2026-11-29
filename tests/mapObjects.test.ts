import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { EDITOR_FIXTURES, fixturePaintKeys, paintFixture } from '../src/world/editor/EditorFixtures';
import { brushPlacement, collisionMask, DEFAULT_BRUSH, displayScale, draftFromImage, resizeFootprint, toggleMaskTile, withDisplayScale } from '../src/world/editor/ObjectEditorModel';
import type { MapDefinition, MapObjectPlacement } from '../src/world/MapData';
import { MapLayout } from '../src/world/MapLayout';
import { ASHEN_CROSSROADS } from '../src/world/maps/AshenCrossroads';
import { DAWNKEEP } from '../src/world/maps/Dawnkeep';
import { Pathfinder } from '../src/world/navigation/Pathfinder';
import {
  ENVIRONMENT_ASSET_LIMITS,
  environmentAsset,
  environmentAssetIds,
  environmentAssetProblems,
  environmentSpec,
  environmentTextureKey,
  registerEnvironmentAsset,
  type EnvironmentAssetDef,
} from '../src/world/objects/EnvironmentAssets';
import { importDefinition, upsertCatalog } from '../src/world/objects/EnvironmentImport';
import { HANDMADE_OBJECT_ART } from '../src/world/objects/HandmadeArt';
import { LEGACY_MIRRORED_TYPES, MAP_OBJECTS, type MapObjectSpec } from '../src/world/objects/MapObjectCatalog';
import { canonicalPlacement, compactPlacement, MAP_OBJECTS_VERSION, normalizePlacement, parseMapObjects, serializeMapObjects, withMapObjects } from '../src/world/objects/MapObjectData';
import { depthBoxOf, mirrorBox, mirrorMask, mirrorSpec, solidTiles } from '../src/world/objects/ObjectGeometry';
import { canMirror, environmentArtAssets, isBuiltInObject, objectSpec, resolveObject } from '../src/world/objects/ObjectRegistry';
import { environmentArt, resolveVisual, type ObjectArt } from '../src/world/objects/ObjectVisual';
import { clampDepth, depthRelation, type TileBox } from '../src/world/structures/StructureGeometry';
import catalog from '../src/world/objects/environmentAssets.json';

// The placeholder assets (a 32 x 32 crate, a 96 x 160 tree, an L-shaped 256 x 224 house, a 512 x 512 keep, a signpost
// with a dedicated mirrored texture) exist for the editor and these tests only - never in the game's catalog.
for (const f of EDITOR_FIXTURES) registerEnvironmentAsset(f);
const fixture = (id: string): EnvironmentAssetDef => EDITOR_FIXTURES.find((f) => f.id === id)!;

const R = 0.22; // the player's collision radius (PLAYER_MOVEMENT.radius)
const boxAt = (x: number, y: number, r = R): TileBox => ({ minX: x - r, minY: y - r, maxX: x + r, maxY: y + r });
const free = (m: MapLayout, x: number, y: number): boolean => m.isAreaFree(boxAt(x, y));

/** An empty 30 x 30 map with the given objects (spawn in a corner). */
function testMap(objects: MapObjectPlacement[] = []): MapDefinition {
  return { id: 'test_map', name: 'Test', cols: 30, rows: 30, seed: 7, paths: [], vents: [], objects, structures: [], spawn: { col: 0, row: 0 } };
}

const blockedGrid = (m: MapLayout): string => {
  let s = '';
  for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) s += m.isTileBlocked(c, r) ? '1' : '0';
  return s;
};
const blockedTiles = (m: MapLayout): string[] => {
  const out: string[] = [];
  for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) if (m.isTileBlocked(c, r)) out.push(`${c},${r}`);
  return out;
};

/** What a player experiences of a map's collision: blocked tiles + the footprint test on a quarter-tile lattice. */
function fingerprint(m: MapLayout): { objects: number; blocked: string; area: string; objectsHash: string } {
  const h = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16);
  const r4 = (n: number): number => Math.round(n * 10000) / 10000;
  const box = (b: TileBox): number[] => [r4(b.minX), r4(b.minY), r4(b.maxX), r4(b.maxY)];
  let area = '';
  for (let y = 0.125; y < m.rows; y += 0.25) for (let x = 0.125; x < m.cols; x += 0.25) area += free(m, x, y) ? '1' : '0';
  const objects = JSON.stringify(m.objects.map((o) => [o.type, o.col, o.row, box(o.box), box(o.depthBox), r4(o.centre.x), r4(o.centre.y)]));
  return { objects: m.objects.length, blocked: h(blockedGrid(m)), area: h(area), objectsHash: h(objects) };
}

// ---------------------------------------------------------------------------------------------
// 1. Orientation: a mirror is a transpose of everything
// ---------------------------------------------------------------------------------------------

test('mirror maths: boxes, masks and whole specs transpose, and mirroring twice gives the original', () => {
  assert.deepEqual(mirrorBox({ x: 1, y: 2, w: 3, h: 4 }), { x: 2, y: 1, w: 4, h: 3 });
  // 2 rows of 3 -> 3 rows of 2, out[x][y] = mask[y][x]
  assert.deepEqual(mirrorMask(['##.', '#..'], 3, 2), ['##', '#.', '..']);
  const spec: MapObjectSpec = {
    category: 'blocking',
    w: 3,
    h: 2,
    tall: true,
    mask: ['##.', '#..'],
    ground: { walls: { x: 0, y: 0, w: 2.5, h: 1.25 }, extra: [{ x: 2.1, y: 0.2, w: 0.5, h: 0.75 }] },
    boxes: [{ x: 0.25, y: 1.5, w: 0.5, h: 0.25 }],
    anchor: { x: 1, y: 0.5 },
    depth: { box: { x: 0, y: 0, w: 2, h: 1 }, bias: 3 },
  };
  const m = mirrorSpec(spec);
  assert.equal(m.w, 2);
  assert.equal(m.h, 3);
  assert.deepEqual(m.mask, ['##', '#.', '..']);
  assert.deepEqual(m.ground, { walls: { x: 0, y: 0, w: 1.25, h: 2.5 }, extra: [{ x: 0.2, y: 2.1, w: 0.75, h: 0.5 }] });
  assert.deepEqual(m.boxes, [{ x: 1.5, y: 0.25, w: 0.25, h: 0.5 }]);
  assert.deepEqual(m.anchor, { x: 0.5, y: 1 });
  assert.deepEqual(m.depth, { box: { x: 0, y: 0, w: 1, h: 2 }, bias: 3 });
  assert.deepEqual(mirrorSpec(m), spec, 'an involution');
  // solid tiles follow the mask, and the default depth box is their bounds
  assert.deepEqual(solidTiles({ category: 'blocking', w: 3, h: 2, mask: ['##.', '#..'] }), [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }]);
  assert.deepEqual(depthBoxOf({ category: 'blocking', w: 4, h: 3, mask: ['....', '.##.', '....'] }), { x: 1, y: 1, w: 2, h: 1 });
});

test('root cause fixed: one asset, both orientations - `city_wall` mirrored IS the legacy `city_wall_y`, same texture', () => {
  for (const [legacy, base] of Object.entries(LEGACY_MIRRORED_TYPES) as [keyof typeof MAP_OBJECTS, keyof typeof MAP_OBJECTS][]) {
    const mirrored = resolveObject({ type: base, mirror: true });
    assert.ok(!('error' in mirrored));
    assert.deepEqual(mirrored.spec, MAP_OBJECTS[legacy], `${base} mirrored has ${legacy}'s footprint and collision`);
    assert.equal(mirrored.flip, true);
    // drawn: the same texture key, Flip X, the mirrored anchor - exactly what the legacy id's hand-written art says
    const art = (id: keyof typeof MAP_OBJECTS): ObjectArt => {
      const a = HANDMADE_OBJECT_ART[id]!;
      return { key: a.key, width: a.width, height: a.height, anchorX: a.anchorX, anchorY: a.anchorY, flipX: a.flipX, scaleX: a.scale, scaleY: a.scale };
    };
    assert.deepEqual(resolveVisual(art(base), { flip: true }), resolveVisual(art(legacy)), `${base} + mirror draws like ${legacy}`);
    assert.equal(art(base).key, art(legacy).key, 'no second texture');
    // the legacy id mirrored once more is the base object again
    assert.deepEqual(resolveVisual(art(legacy), { flip: true }), resolveVisual(art(base)));
  }
  // a map written the new way is the same map: same blocked tiles, same collision everywhere (a ring of the legacy
  // wall pieces, as Dawnkeep's wall was written before its art was replaced)
  const ring: MapObjectPlacement[] = [];
  for (let i = 0; i < 6; i++) {
    ring.push({ type: i % 3 === 2 ? 'city_wall_broken' : 'city_wall', col: 4 + i * 3, row: 2 });
    ring.push({ type: i % 3 === 1 ? 'city_wall_broken_y' : 'city_wall_y', col: 2, row: 4 + i * 3 });
    ring.push({ type: i % 3 === 0 ? 'city_wall_broken_y' : 'city_wall_y', col: 22, row: 4 + i * 3 });
  }
  const canonical = ring.map(canonicalPlacement);
  const rewritten = canonical.filter((p, i) => p.type !== ring[i].type);
  assert.equal(rewritten.length, 12, 'the wall pieces along y rewritten as mirror: true');
  assert.ok(rewritten.every((p) => p.mirror === true && !(p.type in LEGACY_MIRRORED_TYPES)));
  const a = fingerprint(new MapLayout(testMap(ring)));
  const b = fingerprint(new MapLayout(testMap(canonical)));
  assert.equal(b.blocked, a.blocked);
  assert.equal(b.area, a.area);
});

// ---------------------------------------------------------------------------------------------
// 2. Existing maps: exactly as they were
// ---------------------------------------------------------------------------------------------

test('map layouts are pinned: Ashen Crossroads as rebuilt with the Ashen set; Dawnkeep keeps its wall ring and routes', () => {
  // Ashen Crossroads was rebuilt with the Ashen set on 2026-11-29 (houses, wall lines and props are its objects now):
  // recorded from the map model after that - an unintended change of its objects or collision shows up here
  assert.deepEqual(fingerprint(new MapLayout(ASHEN_CROSSROADS)), { objects: 288, blocked: '52a353ebfaca4f96', area: 'abdc8535cc297865', objectsHash: '8f07aa769c50bc58' });
  // Dawnkeep's objects were replaced by the generated set (2026-11-28), but its fortifications stand on the tiles
  // they always did: the outer ring (rows / cols 5-6 and 89-90) and the castle ring (10-11 and 31-32), with the same
  // two gateways. (Before: 605 objects, blocked 27dbc5bbd9b3dfcc.)
  const town = new MapLayout(DAWNKEEP);
  const wallTile = (c: number, r: number): boolean => {
    const outer = (c >= 5 && c <= 90 && (r === 5 || r === 6 || r === 89 || r === 90)) || (r >= 5 && r <= 90 && (c === 5 || c === 6 || c === 89 || c === 90));
    const inner = (c >= 10 && c <= 32 && (r === 10 || r === 11 || r === 31 || r === 32)) || (r >= 10 && r <= 32 && (c === 10 || c === 11 || c === 31 || c === 32));
    return outer || inner;
  };
  for (let r = 0; r < 96; r++) {
    for (let c = 0; c < 96; c++) {
      if (!wallTile(c, r)) continue;
      const gateway = (r >= 89 && r <= 90 && c === 47) || (c >= 31 && c <= 32 && r === 21);
      assert.equal(free(town, c + 0.5, r + 0.5), gateway, `wall tile (${c}, ${r})`);
    }
  }
  // legacy placements (the built-in props still on Ashen Crossroads: its hand-made city wall) carry none of the new
  // fields and resolve unmirrored, unscaled, at no offset
  for (const def of [ASHEN_CROSSROADS]) {
    assert.ok(def.objects.some((p) => isBuiltInObject(p.type)));
    for (const p of def.objects.filter((q) => isBuiltInObject(q.type))) {
      assert.deepEqual(Object.keys(p).sort(), ['col', 'row', 'type']);
      assert.deepEqual(normalizePlacement(p), { type: p.type, col: p.col, row: p.row, mirror: false, variant: undefined, offsetX: 0, offsetY: 0, scale: 1 });
    }
    for (const o of new MapLayout(def).objects.filter((q) => isBuiltInObject(q.type))) {
      assert.equal(o.resolved.flip, false);
      assert.equal(o.resolved.transposed, false);
      assert.equal(o.spec, objectSpec(o.type), 'the catalog spec itself, untouched');
    }
  }
});

test('legacy art renders as before: origin = anchor / size, no flip, no offset, the file scale', () => {
  for (const [id, a] of Object.entries(HANDMADE_OBJECT_ART)) {
    const v = resolveVisual({ key: a!.key, width: a!.width, height: a!.height, anchorX: a!.anchorX, anchorY: a!.anchorY, flipX: a!.flipX, scaleX: a!.scale, scaleY: a!.scale });
    assert.equal(v.layers.length, 1, id);
    assert.equal(v.layers[0].originX, a!.anchorX / a!.width, `${id} origin x`);
    assert.equal(v.layers[0].originY, a!.anchorY / a!.height, `${id} origin y`);
    assert.equal(v.flipX, a!.flipX === true, id);
    assert.equal(v.scaleX, a!.scale ?? 1, id);
    assert.deepEqual([v.offsetX, v.offsetY], [0, 0], id);
  }
});

// ---------------------------------------------------------------------------------------------
// 3. Mirrored instances: footprint, collision mask, boxes, anchor, depth box
// ---------------------------------------------------------------------------------------------

test('an asymmetric collision mask: original and mirrored instances block exactly their own L - nothing else', () => {
  const house = fixture('fixture_house_l_256'); // 4 x 3, mask ####/####/##..
  const m = new MapLayout(testMap([{ type: house.id, col: 4, row: 5 }, { type: house.id, col: 15, row: 5, mirror: true }]));
  const [orig, mir] = m.objects;
  assert.deepEqual([orig.spec.w, orig.spec.h], [4, 3]);
  assert.deepEqual([mir.spec.w, mir.spec.h], [3, 4], 'a mirrored footprint is transposed');
  assert.deepEqual(mir.spec.mask, ['###', '###', '##.', '##.']);
  const expected: string[] = [];
  ['####', '####', '##..'].forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && expected.push(`${4 + x},${5 + y}`)));
  ['###', '###', '##.', '##.'].forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && expected.push(`${15 + x},${5 + y}`)));
  assert.deepEqual(blockedTiles(m).sort(), expected.sort(), 'no invisible collision, no wrongly blocked tile');
  // the open notch is walkable in both orientations, and it is in the transposed place
  assert.ok(free(m, 6.5, 7.5) && free(m, 7.5, 7.5), 'original notch: tiles (2..3, 2)');
  assert.ok(free(m, 17.5, 7.5) && free(m, 17.5, 8.5), 'mirrored notch: tiles (2, 2..3)');
  assert.ok(!free(m, 5.5, 7.5) && !free(m, 16.5, 8.5), 'the short wing blocks');
  // mirrored point for point: (x, y) in the original == (y, x) in the mirrored one
  for (let y = -0.75; y < 4; y += 0.25) for (let x = -0.75; x < 5; x += 0.25) assert.equal(free(m, 4 + x, 5 + y), free(m, 15 + y, 5 + x), `(${x}, ${y})`);
  // the reserved lot keeps other objects out, also on its open tiles
  assert.match(m.placementProblem({ type: 'rock', col: 17, row: 8 }) ?? '', /overlaps another object/);
  assert.equal(m.placementProblem({ type: 'rock', col: 18, row: 8 }), null);
});

test('fractional collision boxes, the ground anchor and the depth box mirror too (a Dawnkeep house on its walkable lot)', () => {
  const type = 'dk_ruin_burned'; // 6 x 6 lot, walls 4.45 x 4.45 + three boulders
  const m = new MapLayout(testMap([{ type, col: 2, row: 2 }, { type, col: 14, row: 2, mirror: true }]));
  const [orig, mir] = m.objects;
  const g = MAP_OBJECTS[type].ground!;
  const local = (col: number, row: number, b: { x: number; y: number; w: number; h: number }): TileBox => ({ minX: col + b.x, minY: row + b.y, maxX: col + b.x + b.w, maxY: row + b.y + b.h });
  assert.deepEqual(orig.solids.map((s) => s.box), [g.walls, ...g.extra!].map((b) => local(2, 2, b)));
  assert.deepEqual(mir.solids.map((s) => s.box), [g.walls, ...g.extra!].map((b) => local(14, 2, mirrorBox(b))));
  assert.deepEqual(mir.depthBox, local(14, 2, mirrorBox(g.walls)));
  assert.equal(blockedTiles(m).length, 0, 'a lot: no whole tile is blocked in either orientation');
  for (let y = 0.125; y < 6; y += 0.25) for (let x = 0.125; x < 6; x += 0.25) assert.equal(free(m, 2 + x, 2 + y), free(m, 14 + y, 2 + x), `(${x}, ${y})`);

  // an off-centre ground anchor: the sprite stands on the transposed point
  const sign = fixture('fixture_signpost'); // 2 x 1, anchor at (0.5, 0.5), mask #.
  const n = new MapLayout(testMap([{ type: sign.id, col: 3, row: 20 }, { type: sign.id, col: 10, row: 20, mirror: true }]));
  assert.deepEqual(n.objects[0].centre, { x: 3.5, y: 20.5 });
  assert.deepEqual(n.objects[1].centre, { x: 10.5, y: 20.5 });
  assert.deepEqual([n.objects[1].spec.w, n.objects[1].spec.h], [1, 2]);
  assert.deepEqual(blockedTiles(n).sort(), ['10,20', '3,20'], 'only the post blocks; the board hangs over open ground');
  assert.deepEqual(n.objects[1].depthBox, { minX: 10, minY: 20, maxX: 11, maxY: 21 }, 'sorted by the solid tile');
});

test('dedicated directional variants: a mirrored placement draws its own texture, unflipped; `none` cannot be mirrored', () => {
  const sign = fixture('fixture_signpost'); // mirror: 'variant', default <-> sw
  const original = resolveObject({ type: sign.id });
  const mirrored = resolveObject({ type: sign.id, mirror: true });
  const chosen = resolveObject({ type: sign.id, variant: 'sw' });
  assert.ok(!('error' in original) && !('error' in mirrored) && !('error' in chosen));
  assert.deepEqual([original.variant, original.flip, original.transposed], ['default', false, false]);
  assert.deepEqual([mirrored.variant, mirrored.flip, mirrored.transposed], ['sw', false, true], 'the dedicated art, not a flip');
  assert.deepEqual([chosen.variant, chosen.flip, chosen.transposed], ['sw', false, true], 'choosing the variant is the same thing');
  assert.deepEqual(mirrored.spec, mirrorSpec(environmentSpec(sign)));
  // mirroring the variant comes back to the default art
  const back = resolveObject({ type: sign.id, variant: 'sw', mirror: true });
  assert.ok(!('error' in back));
  assert.deepEqual([back.variant, back.flip, back.transposed], ['default', false, false]);
  assert.equal(environmentTextureKey(sign.id, 'sw'), 'env_fixture_signpost@sw');
  // textures: one per file - the flip-mirrored house needs no second one, the signpost's variant is its own file
  const house = fixture('fixture_house_l_256');
  assert.deepEqual(
    environmentArtAssets([{ type: house.id }, { type: house.id, mirror: true }, { type: sign.id }, { type: sign.id, mirror: true }, { type: 'rock' }]).map((a) => a.key),
    ['env_fixture_house_l_256', 'env_fixture_signpost', 'env_fixture_signpost@sw'],
  );

  const fixed = registerEnvironmentAsset({ ...fixture('fixture_crate_32'), id: 'test_one_way', mirror: 'none' });
  assert.equal(canMirror(fixed.id), false);
  assert.ok(canMirror('rock') && canMirror(house.id));
  assert.deepEqual(resolveObject({ type: fixed.id, mirror: true }), { error: 'object test_one_way cannot be mirrored' });
  assert.throws(() => new MapLayout(testMap([{ type: fixed.id, col: 3, row: 3, mirror: true }])), /cannot be mirrored/);
  assert.throws(() => new MapLayout(testMap([{ type: 'rock', col: 3, row: 3, variant: 'sw' }])), /has no variant "sw"/);
  assert.throws(() => new MapLayout(testMap([{ type: 'no_such_thing', col: 3, row: 3 }])), /unknown object type/);
});

// ---------------------------------------------------------------------------------------------
// 4. High-resolution assets: source size, display size and footprint are independent
// ---------------------------------------------------------------------------------------------

test('environment assets from 32 x 32 to 512 x 512, non-square included; nothing is shrunk into a slot', () => {
  for (const f of EDITOR_FIXTURES) assert.deepEqual(environmentAssetProblems(f), [], f.id);
  const sizes = EDITOR_FIXTURES.map((f) => `${f.texture.width}x${f.texture.height}`);
  assert.ok(sizes.includes('32x32') && sizes.includes('512x512') && sizes.includes('96x160') && sizes.includes('256x224'));
  assert.deepEqual(ENVIRONMENT_ASSET_LIMITS, { minSize: 32, maxSize: 512, maxFootprint: 24 });

  const keep = fixture('fixture_keep_512');
  const v = resolveVisual(environmentArt(keep.id, undefined, keep));
  assert.deepEqual([v.scaleX, v.scaleY], [1, 1], 'a 512 x 512 image is drawn 512 x 512');
  assert.deepEqual(v.layers[0], { id: 'main', plane: 'sorted', originX: 256 / 512, originY: 404 / 512 });
  assert.deepEqual(keep.footprint, { w: 6, h: 6 }, 'its footprint is its own number, not the image size');

  // display size is configurable and independent of both the source and the footprint
  const half = withDisplayScale(keep, 0.5);
  assert.deepEqual(half.display, { width: 256, height: 256 });
  assert.deepEqual(resolveVisual(environmentArt(half.id, undefined, half)).scaleX, 0.5);
  assert.deepEqual(environmentSpec(half).w, 6);
  const stretched = { ...keep, display: { width: 384, height: 512 } };
  const sv = resolveVisual(environmentArt(keep.id, undefined, stretched));
  assert.deepEqual([sv.scaleX, sv.scaleY], [0.75, 1]);
  assert.equal(displayScale(keep), 1);

  // out of range or malformed definitions are refused with reasons
  const bad = (change: object): string => environmentAssetProblems({ ...keep, id: 'test_bad', ...change }).join(' | ');
  assert.match(bad({ texture: { path: 'a.png', width: 513, height: 512 } }), /outside 32 x 32 \.\. 512 x 512/);
  assert.match(bad({ texture: { path: 'a.png', width: 512, height: 31 } }), /outside 32 x 32/);
  assert.match(bad({ texture: { path: 'http://x/a.png', width: 64, height: 64 } }), /path under public/);
  assert.match(bad({ footprint: { w: 0, h: 2 } }), /footprint needs whole w and h/);
  assert.match(bad({ collision: { mask: ['###'] } }), /collision mask needs 6 rows/);
  assert.match(bad({ mirror: 'variant' }), /needs mirroredBy/);
  assert.match(bad({ category: 'spaceship' }), /category must be one of/);
  assert.match(environmentAssetProblems({ ...keep, id: 'rock' }).join(), /already a built-in object/);
  assert.match(environmentAssetProblems({ ...keep, id: 'Bad Id' }).join(), /lower_snake_case/);
  assert.throws(() => registerEnvironmentAsset({ ...keep, id: 'test_bad', anchor: undefined }), /is invalid: .*anchor/);
});

test('a 512 x 512 building on the map: 36 tiles, sorted and faded like a wall, both orientations', () => {
  const keep = fixture('fixture_keep_512');
  const m = new MapLayout(testMap([{ type: keep.id, col: 3, row: 3 }, { type: keep.id, col: 14, row: 14, mirror: true }]));
  assert.equal(blockedTiles(m).length, 72);
  assert.equal(m.objects[0].spec.tall, true, 'a large sprite fades when it hides the player');
  assert.deepEqual(m.objects[0].centre, { x: 6, y: 6 });
  assert.deepEqual(m.objects[1].depthBox, { minX: 14, minY: 14, maxX: 20, maxY: 20 });
  // the placeholder really is a 512 x 512 image with hard edges: alpha is 0 or 255, never in between
  const rgba = new Uint8ClampedArray(512 * 512 * 4);
  paintFixture(keep.id, keep, rgba);
  let opaque = 0;
  let right = 0;
  let bottom = 0;
  for (let i = 0; i < 512 * 512; i++) {
    const a = rgba[i * 4 + 3];
    assert.ok(a === 0 || a === 255);
    if (a) {
      opaque++;
      right = Math.max(right, i % 512);
      bottom = Math.max(bottom, Math.floor(i / 512));
    }
  }
  assert.ok(opaque > 100000, `${opaque} painted pixels`);
  // its base diamond ends where the 6 x 6 footprint does: anchor (256, 404) + 6 tiles down / right
  assert.ok(Math.abs(bottom - (404 + 96)) <= 2, `bottom ${bottom}`);
  assert.ok(Math.abs(right - (256 + 192)) <= 2, `right ${right}`);
  for (const f of EDITOR_FIXTURES) assert.ok(fixturePaintKeys(f).length >= 1);
});

// ---------------------------------------------------------------------------------------------
// 5. Rendering numbers: flip, origin, offsets, scale, layers
// ---------------------------------------------------------------------------------------------

test('visuals: a mirrored sprite keeps its ground pixel on the ground point; offsets and scale are per object and per instance', () => {
  const house = fixture('fixture_house_l_256'); // 256 x 224, anchor (144, 136)
  const art = environmentArt(house.id, undefined, house);
  const a = resolveVisual(art);
  const b = resolveVisual(art, { flip: true });
  assert.deepEqual([a.flipX, a.layers[0].originX, a.layers[0].originY], [false, 144 / 256, 136 / 224]);
  assert.deepEqual([b.flipX, b.layers[0].originX, b.layers[0].originY], [true, (256 - 144) / 256, 136 / 224], 'the mirrored anchor');
  // instance scale is about the anchor (the origin does not change); instance offset is kept as authored
  const c = resolveVisual(art, { flip: true, scale: 2, offsetX: 5, offsetY: -3 });
  assert.deepEqual([c.scaleX, c.scaleY, c.offsetX, c.offsetY, c.layers[0].originX], [2, 2, 5, -3, b.layers[0].originX]);
  // the asset's own visual offset is mirrored with the asset
  const shifted = { ...art, offsetX: 10, offsetY: 4 };
  assert.deepEqual([resolveVisual(shifted).offsetX, resolveVisual(shifted).offsetY], [10, 4]);
  assert.deepEqual([resolveVisual(shifted, { flip: true, offsetX: 1 }).offsetX, resolveVisual(shifted, { flip: true }).offsetY], [-9, 4]);

  // layers: slices of one image, each with its own origin on the same ground pixel; a layer's depth box mirrors
  const tree = fixture('fixture_tree_96x160'); // anchor (48, 136); trunk rows 99-159, canopy rows 0-98 (overhead)
  const t = resolveVisual(environmentArt(tree.id, undefined, tree));
  assert.deepEqual(t.layers.map((l) => [l.id, l.plane]), [['trunk', 'sorted'], ['canopy', 'overhead']]);
  assert.deepEqual([t.layers[0].originX, t.layers[0].originY], [48 / 96, (136 - 99) / 61]);
  assert.deepEqual([t.layers[1].originX, t.layers[1].originY], [48 / 96, 136 / 99], 'the anchor lies below the canopy slice');
  const boxed = resolveVisual({ ...art, layers: [{ id: 'wing', crop: { x: 0, y: 0, w: 100, h: 224 }, box: { x: 0, y: 2, w: 2, h: 1 } }] }, { flip: true });
  assert.deepEqual(boxed.layers[0].box, { x: 2, y: 0, w: 1, h: 2 });
  assert.equal(boxed.layers[0].originX, (100 - 144) / 100, 'flipped slice: the anchor mirrored inside the slice');
  assert.deepEqual(environmentAssetProblems({ ...tree, id: 'test_tree', layers: [{ id: 'x', crop: { x: 0, y: 100, w: 96, h: 80 } }] }), ['asset: layer 0 crop lies outside the image']);
});

// ---------------------------------------------------------------------------------------------
// 6. Movement, pathfinding, depth
// ---------------------------------------------------------------------------------------------

test('pathfinding walks round multi-tile buildings in both orientations, into their open notches, never through them', () => {
  const house = fixture('fixture_house_l_256');
  const keep = fixture('fixture_keep_512');
  const m = new MapLayout(testMap([{ type: house.id, col: 8, row: 8 }, { type: house.id, col: 8, row: 14, mirror: true }, { type: keep.id, col: 16, row: 8 }]));
  const finder = new Pathfinder(m, { radius: R });
  const walk = (from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number }[] => {
    const path = finder.findPath(from, to);
    assert.ok(path, `a path from (${from.x}, ${from.y}) to (${to.x}, ${to.y})`);
    let at = from;
    for (const p of path) {
      assert.ok(finder.clearLine(at, p), 'every leg is clear of collision');
      at = p;
    }
    return path;
  };
  // straight through the house is blocked, so the path bends
  assert.ok(!finder.clearLine({ x: 7.5, y: 9 }, { x: 12.5, y: 9 }));
  assert.ok(walk({ x: 7.5, y: 9 }, { x: 12.5, y: 9 }).length > 1);
  // from every side of the keep to the opposite side
  for (const [a, b] of [
    [{ x: 15.5, y: 11 }, { x: 22.5, y: 11 }],
    [{ x: 19, y: 7.5 }, { x: 19, y: 14.5 }],
    [{ x: 15.5, y: 7.5 }, { x: 22.5, y: 14.5 }],
    [{ x: 22.5, y: 7.5 }, { x: 15.5, y: 14.5 }],
  ]) {
    const there = walk(a, b);
    assert.deepEqual(there[there.length - 1], b);
    assert.deepEqual(walk(b, a).pop(), a);
  }
  // into the notch of each house (inside its footprint, outside its mask)
  assert.deepEqual(walk({ x: 5.5, y: 5.5 }, { x: 11.5, y: 10.5 }).pop(), { x: 11.5, y: 10.5 });
  assert.deepEqual(walk({ x: 5.5, y: 5.5 }, { x: 10.5, y: 17.5 }).pop(), { x: 10.5, y: 17.5 });
  // a goal inside a wall ends at the nearest tile one can stand on
  const end = walk({ x: 5.5, y: 5.5 }, { x: 18.5, y: 10.5 }).pop()!;
  assert.ok(free(m, end.x, end.y) && Math.hypot(end.x - 18.5, end.y - 10.5) <= 4.3);
});

test('objects added to and removed from a loaded map: collision and cached paths follow at once, removal restores the map exactly', () => {
  const m = new MapLayout(testMap([{ type: 'rock', col: 2, row: 2 }]));
  const before = blockedGrid(m);
  const finder = new Pathfinder(m, { radius: R });
  const a = { x: 5.5, y: 10.5 };
  const b = { x: 14.5, y: 10.5 };
  assert.deepEqual(finder.findPath(a, b), [b], 'open ground: a straight walk');
  assert.ok(finder.standable(10, 10));

  const house = fixture('fixture_house_l_256');
  const placed = m.addObject({ type: house.id, col: 9, row: 9, mirror: true });
  assert.equal(m.revision, 1);
  assert.equal(finder.standable(10, 10), false, 'the path cache was dropped with the change');
  const round = finder.findPath(a, b)!;
  assert.ok(round.length > 1, 'the walk now goes round the house');
  assert.ok(!free(m, 10.5, 10.5) && free(m, 11.5, 11.5), 'solid tiles block, the notch is open');
  // it cannot be placed twice, nor on the rock, nor off the map
  assert.match(m.placementProblem({ type: house.id, col: 10, row: 10 }) ?? '', /overlaps another object/);
  assert.throws(() => m.addObject({ type: house.id, col: 0, row: 0 }), /overlaps another object/);
  assert.match(m.placementProblem({ type: house.id, col: 28, row: 3 }) ?? '', /outside the map/);
  assert.match(m.placementProblem({ type: house.id, col: 3.5, row: 3 }) ?? '', /whole tile/);
  // a preview describes the instance without placing it
  const preview = m.previewObject({ type: house.id, col: 20, row: 20 });
  assert.ok(!('error' in preview) && preview.problem === null && preview.instance.blockedTiles.length === 10);
  assert.equal(m.objects.length, 2);
  assert.ok(free(m, 20.5, 20.5), 'a preview blocks nothing');

  m.removeObject(placed);
  assert.equal(m.revision, 2);
  assert.equal(blockedGrid(m), before, 'every tile as it was');
  assert.deepEqual(finder.findPath(a, b), [b]);
  assert.equal(m.placementProblem({ type: house.id, col: 9, row: 9, mirror: true }), null, 'its lot is free again');
  // fractional boxes go too
  const lot = m.addObject({ type: 'dk_market_stall', col: 20, row: 5 });
  assert.ok(!free(m, 21, 5.5));
  m.removeObject(lot);
  assert.ok(free(m, 21, 5.5));
  // a tile the map itself blocks stays blocked when an object on it goes
  const blockedMap = new MapLayout({ ...testMap(), blocked: [{ col: 6, row: 6 }] });
  const rock = blockedMap.addObject({ type: 'rock', col: 6, row: 6 });
  blockedMap.removeObject(rock);
  assert.ok(blockedMap.isTileBlocked(6, 6));
});

test('depth sorting by ground position: a character is behind / in front of a building from every walking direction, mirrored or not', () => {
  const house = fixture('fixture_house_l_256');
  const m = new MapLayout(testMap([{ type: house.id, col: 10, row: 10 }, { type: house.id, col: 20, row: 10, mirror: true }]));
  for (const o of m.objects) {
    const b = o.depthBox;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const at = (x: number, y: number): string => depthRelation(b, boxAt(x, y));
    // the viewer looks towards -x / -y: whoever stands on the +x or +y side is nearer, the building is behind them
    assert.equal(at(b.maxX + 0.5, cy), 'behind', 'walking past its +x face (screen right-front)');
    assert.equal(at(cx, b.maxY + 0.5), 'behind', 'walking past its +y face (screen left-front)');
    assert.equal(at(b.maxX + 0.5, b.maxY + 0.5), 'behind', 'at its front corner');
    // on the -x / -y side the building is in front and hides them
    assert.equal(at(b.minX - 0.5, cy), 'front', 'walking behind its -x face');
    assert.equal(at(cx, b.minY - 0.5), 'front', 'walking behind its -y face');
    assert.equal(at(b.minX - 0.5, b.minY - 0.5), 'front', 'at its back corner');
    // beside it (left / right on screen) nothing separates them on the ground: plain ground-line order
    assert.equal(at(b.maxX + 0.5, b.minY - 0.5), 'none');
    assert.equal(at(b.minX - 0.5, b.maxY + 0.5), 'none');
  }
  // the mirrored building's depth box is the original's transposed: the same test gives the mirrored answers
  assert.deepEqual(m.objects[0].depthBox, { minX: 10, minY: 10, maxX: 14, maxY: 13 });
  assert.deepEqual(m.objects[1].depthBox, { minX: 20, minY: 10, maxX: 23, maxY: 14 });
  // the character's depth is clamped between what is behind and what is in front of it
  assert.equal(clampDepth(500, [], []), 500);
  assert.equal(clampDepth(500, [520], []), 520.5, 'pushed in front of a building standing behind');
  assert.equal(clampDepth(500, [], [480]), 479.5, 'pushed behind a building standing in front');
  assert.equal(clampDepth(500, [450], [560]), 500);
  assert.equal(clampDepth(500, [560], [450]), 500, 'contradictory boxes: the natural depth');
});

// ---------------------------------------------------------------------------------------------
// 7. Map data: save / load, backward compatibility
// ---------------------------------------------------------------------------------------------

test('map objects save and load: orientation, variant, offset and scale persist; legacy data loads unchanged', () => {
  const house = fixture('fixture_house_l_256');
  const objects: MapObjectPlacement[] = [
    { type: 'rock', col: 1, row: 1 },
    { type: 'city_wall', col: 4, row: 4, mirror: true },
    { type: house.id, col: 10, row: 10, mirror: true, offsetX: 3, offsetY: -2, scale: 1.5 },
    { type: 'fixture_signpost', col: 20, row: 20, variant: 'sw' },
  ];
  const doc = serializeMapObjects('test_map', objects);
  assert.deepEqual([doc.format, doc.version, doc.mapId], ['xenoblight-map-objects', MAP_OBJECTS_VERSION, 'test_map']);
  const loaded = parseMapObjects(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(loaded.objects, objects, 'exactly what was saved');
  assert.equal(loaded.version, 2);
  // the loaded map is the same map
  const a = new MapLayout(testMap(objects));
  const b = new MapLayout(withMapObjects(testMap(), loaded.objects));
  assert.equal(blockedGrid(b), blockedGrid(a));
  assert.deepEqual(b.objects.map((o) => [o.spec.w, o.spec.h, o.resolved.flip, o.resolved.variant]), a.objects.map((o) => [o.spec.w, o.spec.h, o.resolved.flip, o.resolved.variant]));

  // defaults are never written: a legacy object is written back exactly as it was read
  assert.deepEqual(compactPlacement({ type: 'rock', col: 1, row: 1, mirror: false, offsetX: 0, offsetY: 0, scale: 1, variant: undefined }), { type: 'rock', col: 1, row: 1 });
  assert.deepEqual(serializeMapObjects('dawnkeep', DAWNKEEP.objects).objects, DAWNKEEP.objects);

  // version 1 documents and bare arrays (no orientation fields at all) load with safe defaults
  const legacy = [{ type: 'rock', col: 1, row: 1 }, { type: 'city_wall_y', col: 5, row: 5 }];
  assert.deepEqual(parseMapObjects(legacy), { mapId: null, version: 1, objects: legacy });
  assert.deepEqual(parseMapObjects({ format: 'xenoblight-map-objects', version: 1, mapId: 'm', objects: legacy }).objects, legacy);
  assert.deepEqual(parseMapObjects({ objects: [{ type: 'rock', col: 1, row: 1, mirror: null, unknownField: 9 }] }).objects, [{ type: 'rock', col: 1, row: 1 }]);
  assert.deepEqual(canonicalPlacement({ type: 'city_wall_y', col: 5, row: 5 }), { type: 'city_wall', col: 5, row: 5, mirror: true });
  assert.deepEqual(canonicalPlacement({ type: 'city_wall_y', col: 5, row: 5, mirror: true }), { type: 'city_wall', col: 5, row: 5 });

  // both existing maps survive a save / load round trip with identical collision
  for (const def of [ASHEN_CROSSROADS, DAWNKEEP]) {
    const round = parseMapObjects(JSON.parse(JSON.stringify(serializeMapObjects(def.id, def.objects))));
    assert.deepEqual(fingerprint(new MapLayout(withMapObjects(def, round.objects))), fingerprint(new MapLayout(def)), def.id);
  }

  // malformed data is refused with the entry named; a newer document is not guessed at
  assert.throws(() => parseMapObjects({ version: 3, objects: [] }), /newer than this build/);
  assert.throws(() => parseMapObjects({ format: 'other', objects: [] }), /unknown format/);
  assert.throws(() => parseMapObjects({ objects: [{ type: 'rock', col: 1.5, row: 1 }] }), /entry 0 \(rock\) needs a whole col and row/);
  assert.throws(() => parseMapObjects({ objects: [{ col: 1, row: 1 }] }), /entry 0 has no type/);
  assert.throws(() => parseMapObjects({ objects: [{ type: 'rock', col: 1, row: 1, scale: 0 }] }), /invalid scale/);
  assert.throws(() => parseMapObjects({ objects: [{ type: 'rock', col: 1, row: 1, mirror: 'yes' }] }), /invalid mirror/);
  assert.throws(() => parseMapObjects('nope'), /not a map objects document/);
});

// ---------------------------------------------------------------------------------------------
// 8. The import pipeline and the editor's edits
// ---------------------------------------------------------------------------------------------

test('environment import: an image + options (+ a sidecar) become one valid catalog entry; no engine change per asset', () => {
  // defaults measured from the image: a square footprint as wide as the art, the anchor at its centre
  const plain = importDefinition({ fileName: 'Oak Tree-01.png', width: 128, height: 192, opaque: { left: 8, top: 10, right: 120, bottom: 186 } });
  assert.deepEqual(plain.problems, []);
  assert.deepEqual(plain.def, { id: 'oak_tree_01', category: 'prop', texture: { path: 'assets/environment/forge/Oak Tree-01.png', width: 128, height: 192 }, anchor: { x: 64, y: 154 }, footprint: { w: 2, h: 2 } });
  assert.equal(plain.notes.length, 2);
  // a full description of a 512 x 512 generated building: every field of the pipeline
  const sidecar: Partial<EnvironmentAssetDef> = {
    id: 'guild_hall',
    category: 'building',
    footprint: { w: 6, h: 5 },
    anchor: { x: 240, y: 400 },
    display: { width: 512, height: 512 },
    offset: { x: 0, y: 2 },
    mirror: 'flip',
    collision: { mask: ['######', '######', '######', '####..', '####..'], boxes: [{ x: 4.25, y: 3.5, w: 0.5, h: 0.5 }] },
    groundAnchor: { x: 3, y: 2.5 },
    depth: { box: { x: 0, y: 0, w: 6, h: 3 }, bias: 1, fade: true },
    layers: [{ id: 'body' }, { id: 'awning', plane: 'overhead', crop: { x: 300, y: 250, w: 120, h: 60 } }],
  };
  const hall = importDefinition({ fileName: 'guild_hall.png', width: 512, height: 512 }, { sidecar, directory: 'assets/environment/town' });
  assert.deepEqual(hall.problems, []);
  assert.equal(hall.def.texture.path, 'assets/environment/town/guild_hall.png');
  assert.equal(hall.def.mirror, undefined, 'the default (flip) is not written');
  const registered = registerEnvironmentAsset(hall.def);
  const spec = environmentSpec(registered);
  assert.deepEqual([spec.w, spec.h, spec.tall, spec.anchor, spec.depth], [6, 5, true, { x: 3, y: 2.5 }, { box: { x: 0, y: 0, w: 6, h: 3 }, bias: 1 }]);
  // ... and it is placeable at once, in both orientations, with nothing else to register
  const m = new MapLayout(testMap([{ type: 'guild_hall', col: 2, row: 2 }, { type: 'guild_hall', col: 12, row: 12, mirror: true }]));
  assert.deepEqual([m.objects[1].spec.w, m.objects[1].spec.h], [5, 6]);
  assert.equal(blockedTiles(m).length, 52);
  assert.ok(environmentAsset('guild_hall') && environmentAssetIds().includes('guild_hall'));
  // explicit options beat the sidecar; a sidecar that lies about the size is refused; oversize is refused
  assert.deepEqual(importDefinition({ fileName: 'guild_hall.png', width: 512, height: 512 }, { sidecar, footprint: { w: 4, h: 4 }, collision: 'none', id: 'hall_b' }).def.footprint, { w: 4, h: 4 });
  assert.match(importDefinition({ fileName: 'a.png', width: 256, height: 256 }, { sidecar: { texture: { path: 'x.png', width: 512, height: 512 } } }).problems.join(), /sidecar says 512 x 512 but the file is 256 x 256/);
  assert.match(importDefinition({ fileName: 'big.png', width: 1024, height: 512 }).problems.join(), /outside 32 x 32 \.\. 512 x 512/);
  // the catalog is kept sorted and an id is replaced, not duplicated
  const cat = upsertCatalog(upsertCatalog({ version: 1, assets: [] }, hall.def), plain.def);
  assert.deepEqual(cat.assets.map((a) => a.id), ['guild_hall', 'oak_tree_01']);
  assert.equal(upsertCatalog(cat, { ...hall.def, category: 'landmark' }).assets.length, 2);
});

/** A minimal RGBA PNG (test fixture only). */
function writePng(file: string, width: number, height: number, paint: (x: number, y: number) => [number, number, number, number]): void {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(paint(x, y), y * (width * 4 + 1) + 1 + x * 4);
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type: string, body: Buffer): Buffer => {
    const data = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    let crc = 0xffffffff;
    for (const byte of data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    data.copy(out, 4);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

test('import tool end to end: a generated 512 x 512 PNG is copied byte for byte and described in the catalog', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xb-env-import-'));
  try {
    const keep = fixture('fixture_keep_512');
    const rgba = new Uint8ClampedArray(512 * 512 * 4);
    paintFixture(keep.id, keep, rgba);
    const source = path.join(tmp, 'Test Keep.png');
    writePng(source, 512, 512, (x, y) => [rgba[(y * 512 + x) * 4], rgba[(y * 512 + x) * 4 + 1], rgba[(y * 512 + x) * 4 + 2], rgba[(y * 512 + x) * 4 + 3]]);
    const run = (...args: string[]) => spawnSync(process.execPath, ['tools/import-environment-asset.mjs', ...args, '--root', tmp], { encoding: 'utf8' });

    const done = run(source, '--id', 'test_keep', '--category', 'landmark', '--footprint', '6x6');
    assert.equal(done.status, 0, done.stderr + done.stdout);
    const written = JSON.parse(fs.readFileSync(path.join(tmp, 'src/world/objects/environmentAssets.json'), 'utf8')) as { version: number; assets: EnvironmentAssetDef[] };
    assert.equal(written.version, 1);
    const def = written.assets[0];
    assert.deepEqual([def.id, def.category, def.texture, def.footprint], ['test_keep', 'landmark', { path: 'assets/environment/forge/Test Keep.png', width: 512, height: 512 }, { w: 6, h: 6 }]);
    // the anchor measured from the pixels is the placeholder's real ground anchor (256, 404), within a pixel or two
    assert.ok(Math.abs(def.anchor.x - 256) <= 2 && Math.abs(def.anchor.y - 404) <= 2, JSON.stringify(def.anchor));
    assert.deepEqual(environmentAssetProblems(def), []);
    assert.ok(fs.readFileSync(path.join(tmp, 'public', def.texture.path)).equals(fs.readFileSync(source)), 'pixels untouched');
    assert.equal(run('--check').status, 0);

    // too large, a bad mask and a non-PNG are refused and write nothing
    const big = path.join(tmp, 'big.png');
    writePng(big, 640, 64, () => [1, 2, 3, 255]);
    const refused = run(big);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /outside 32 x 32 \.\. 512 x 512/);
    assert.equal(run(source, '--id', 'test_keep2', '--footprint', '6x6', '--collision', 'mask:##/##').status, 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'src/world/objects/environmentAssets.json'), 'utf8')).assets.length, 1);
    // --check notices a texture that went missing
    fs.rmSync(path.join(tmp, 'public', def.texture.path));
    assert.equal(run('--check').status, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('editor edits: mask tiles, footprint resize, brush placements and image drafts', () => {
  const house = fixture('fixture_house_l_256');
  assert.deepEqual(collisionMask(house), ['####', '####', '##..']);
  assert.deepEqual(collisionMask(fixture('fixture_keep_512'))[0], '######', '`footprint` shown as an all-solid mask');
  assert.deepEqual(collisionMask(fixture('fixture_tree_96x160')), ['.'], 'boxes only: no whole tile is solid');
  // toggling the two open tiles makes it the plain footprint again; toggling one back writes a mask
  const full = toggleMaskTile(toggleMaskTile(house, 2, 2), 3, 2);
  assert.equal(full.collision, undefined);
  assert.deepEqual(toggleMaskTile(full, 0, 0).collision, { mask: ['.###', '####', '####'] });
  assert.equal(toggleMaskTile({ ...house, footprint: { w: 1, h: 1 }, collision: undefined }, 0, 0).collision, 'none');
  assert.equal(toggleMaskTile(house, 9, 9), house, 'outside the footprint: untouched');
  // a resize keeps the overlap and makes new tiles solid; the result is still a valid definition
  const bigger = resizeFootprint(house, 5, 4);
  assert.deepEqual(bigger.collision, { mask: ['#####', '#####', '##..#', '#####'] });
  assert.deepEqual(environmentAssetProblems({ ...bigger, id: 'test_resized' }), []);
  assert.deepEqual(resizeFootprint(house, 2, 2).collision, undefined);
  assert.deepEqual(resizeFootprint(house, 99, 0).footprint, { w: 24, h: 1 });

  // the brush writes compact map data
  assert.deepEqual(brushPlacement({ type: 'rock', ...DEFAULT_BRUSH }, 3, 4), { type: 'rock', col: 3, row: 4 });
  assert.deepEqual(brushPlacement({ type: house.id, mirror: true, variant: undefined, offsetX: 0, offsetY: 6, scale: 2 }, 3, 4), { type: house.id, col: 3, row: 4, mirror: true, offsetY: 6, scale: 2 });

  // a PNG dropped into the editor gets the import tool's own defaults
  const draft = draftFromImage('new_tower', 'assets/environment/forge/new_tower.png', 512, 512);
  assert.deepEqual(draft, { id: 'new_tower', category: 'prop', texture: { path: 'assets/environment/forge/new_tower.png', width: 512, height: 512 }, anchor: { x: 256, y: 384 }, footprint: { w: 8, h: 8 } });
  assert.deepEqual(environmentAssetProblems(draft), []);
});

// ---------------------------------------------------------------------------------------------
// 9. Wiring: the engine stays as it was for players
// ---------------------------------------------------------------------------------------------

test('wiring: per-instance rendering in the map, the editor only as a developer tool, no placeholder in the game catalog', () => {
  const read = (file: string): string => fs.readFileSync(file, 'utf8');
  // the catalog holds generated art only (Dawnkeep's dk2_* set): the editor's placeholders are never in it
  assert.equal(catalog.version, 1);
  assert.ok(catalog.assets.length > 0 && catalog.assets.every((a) => /^(dk2|ashen)_/.test(a.id) && !a.texture.path.startsWith('dev/')));
  assert.deepEqual(catalog.assets.map((a) => a.id), [...catalog.assets.map((a) => a.id)].sort(), 'kept sorted by id');
  assert.ok(!fs.existsSync('public/dev'), 'placeholder textures are painted at runtime, never shipped as files');
  const assets = read('src/world/objects/EnvironmentAssets.ts');
  assert.ok(!assets.includes('EditorFixtures'), 'the game never registers the placeholders');

  const map = read('src/world/IsometricMap.ts');
  assert.match(map, /if \(v\.flipX\) image\.setFlipX\(true\);/, 'flip per placed instance');
  assert.match(map, /Math\.round\(o\.world\.x \+ v\.offsetX\)/, 'whole pixels: never blurred');
  assert.match(map, /this\.structures\.register\(image, layer\.box \? layerBox\(o, layer\.box\) : o\.box/);
  assert.ok(!map.includes('setCrop('), 'layers are texture frames');
  assert.ok(!/LINEAR|setFilter/.test(map), 'no smoothing filter anywhere in the map renderer');
  assert.match(read('src/config/GameConfig.ts'), /pixelArt: true,\s+antialias: false,\s+roundPixels: true/);

  const registry = read('src/world/loading/MapRegistry.ts');
  // (of the objects the map is played with: its saved ones when there are any - tests/savedMapObjects.test.ts)
  assert.match(registry, /environmentArtAssets\(withSavedObjects\(ASHEN_CROSSROADS\)\.objects\)/);
  assert.match(registry, /environmentArtAssets\(withSavedObjects\(DAWNKEEP\)\.objects\)/);

  const scene = read('src/scenes/GameScene.ts');
  // the editor lives on its own password-protected page (tests/mapEditorAuth.test.ts): the game scene has none of it
  assert.ok(!/objectEditor|MapObjectEditor|mapeditor|KeyCodes\.F4/i.test(scene));
  // the editor itself touches no save data and no browser storage
  const editor = read('src/world/editor/MapObjectEditor.ts');
  assert.ok(!/localStorage|sessionStorage|SaveService|CharacterStore/.test(editor));
  // pure modules stay free of Phaser at runtime
  for (const file of ['ObjectGeometry', 'ObjectRegistry', 'ObjectVisual', 'EnvironmentAssets', 'EnvironmentImport', 'MapObjectData']) {
    assert.ok(!/^import (?!type)[^;]*'phaser'/m.test(read(`src/world/objects/${file}.ts`)), file);
  }
  for (const file of ['EditorFixtures', 'ObjectEditorModel']) assert.ok(!/from 'phaser'/.test(read(`src/world/editor/${file}.ts`)), file);
});
