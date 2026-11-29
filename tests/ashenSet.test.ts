import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import type { MapDefinition, MapObjectPlacement } from '../src/world/MapData';
import { MapLayout, type ObjectInstance } from '../src/world/MapLayout';
import { ASHEN_CROSSROADS } from '../src/world/maps/AshenCrossroads';
import { Pathfinder } from '../src/world/navigation/Pathfinder';
import { ashen, ASHEN_FAMILIES, ASHEN_HOUSES, ashenWallRun, isAshenBuilding, isAshenEnterable, type AshenHouse } from '../src/world/objects/AshenSet';
import { environmentAsset, environmentAssetProblems, type EnvironmentAssetDef } from '../src/world/objects/EnvironmentAssets';
import { isBuiltInObject } from '../src/world/objects/ObjectRegistry';
import { environmentArt, resolveVisual } from '../src/world/objects/ObjectVisual';
import { depthRelation, type TileBox } from '../src/world/structures/StructureGeometry';

// The Ashen environment set: the reusable object library of the Ashen maps (objects/AshenSet + the `ashen_*` entries of
// environmentAssets.json, built by art-source/environment/ashen/build.mjs from generated art).

const R = 0.22; // the player's collision radius
const box = (x: number, y: number, r = R): TileBox => ({ minX: x - r, minY: y - r, maxX: x + r, maxY: y + r });
const all = Object.values(ASHEN_FAMILIES).flat();
const def = (id: string): EnvironmentAssetDef => {
  const d = environmentAsset(id);
  assert.ok(d, `${id} is in the catalog`);
  return d;
};

/** An empty 24 x 24 map with the given objects (spawn in a corner): "another Ashen map". */
function ashenMap(objects: MapObjectPlacement[]): MapDefinition {
  return { id: 'ashen_test', name: 'Ashen test', cols: 24, rows: 24, seed: 3, paths: [], vents: [], objects, structures: [], spawn: { col: 0, row: 0 } };
}
const walk = (m: MapLayout, from: [number, number], to: [number, number]) => new Pathfinder(m, { radius: R, goalSearchRadius: 0 }).findPath({ x: from[0] + 0.5, y: from[1] + 0.5 }, { x: to[0] + 0.5, y: to[1] + 0.5 });

test('the set: every family member is a valid catalog asset under assets/environment/ashen, drawn 1:1', () => {
  assert.ok(all.length >= 120, `${all.length} assets in the set`);
  assert.equal(new Set(all).size, all.length, 'no id twice');
  for (const id of all) {
    const d = def(id);
    assert.deepEqual(environmentAssetProblems(d), [], id);
    assert.match(d.texture.path, /^assets\/environment\/ashen\/ashen_[a-z0-9_]+\.png$/, `${id}: in the Ashen asset folder`);
    assert.ok(fs.existsSync(`public/${d.texture.path}`), `${id}: its image is in the game`);
    assert.equal(d.display, undefined, `${id}: never scaled - drawn at the size it was made for the 64 x 32 tile grid`);
    assert.ok((d.mirror ?? 'flip') === 'flip', `${id}: can be placed mirrored`);
    assert.ok(!isBuiltInObject(id));
  }
  // sizes follow the tile grid: a one-tile prop is no wider than about two tiles of art, a house spans its lot
  for (const id of [...ASHEN_FAMILIES.rocks, ...ASHEN_FAMILIES.rubble, ...ASHEN_FAMILIES.supplies, ...ASHEN_FAMILIES.graves, ...ASHEN_FAMILIES.decor]) assert.ok(def(id).texture.width <= 64, `${id}: fits a tile`);
  for (const h of Object.values(ASHEN_HOUSES)) {
    const d = def(h.id);
    assert.deepEqual(d.footprint, { w: h.w, h: h.h });
    assert.ok(Math.abs(d.texture.width - (h.w + h.h) * 32) <= 48, `${h.id}: ${d.texture.width} px wide on a ${h.w} x ${h.h} lot`);
  }
  // every asset of the catalog that calls itself ashen_ is in a family (nothing is left out of the library)
  const catalog = JSON.parse(fs.readFileSync('src/world/objects/environmentAssets.json', 'utf8')) as { assets: { id: string }[] };
  assert.deepEqual(catalog.assets.map((a) => a.id).filter((id) => id.startsWith('ashen_')).sort(), [...all].sort());
});

test('walk-in houses: a floor to stand on, an open doorway, solid walls - as drawn and mirrored', () => {
  for (const kind of Object.keys(ASHEN_HOUSES) as AshenHouse[]) {
    const h = ASHEN_HOUSES[kind];
    assert.ok(isAshenEnterable(h.id) && isAshenBuilding(h.id));
    for (const mirror of [false, true]) {
      const at = `${h.id}${mirror ? ' (mirrored)' : ''}`;
      const m = new MapLayout(ashenMap([ashen.house(kind, 8, 8, mirror)]));
      const o = m.objects[0];
      assert.deepEqual([o.spec.w, o.spec.h], mirror ? [h.h, h.w] : [h.w, h.h], `${at}: lot`);
      assert.equal(o.blockedTiles.length, 0, `${at}: no whole tile is blocked - its walls are boxes`);
      const floor: [number, number][] = [];
      for (let r = 8; r < 8 + o.spec.h; r++) for (let c = 8; c < 8 + o.spec.w; c++) if (m.isAreaFree(box(c + 0.5, r + 0.5))) floor.push([c, r]);
      assert.ok(floor.length >= 4, `${at}: ${floor.length} floor tiles`);
      const doors = h.doors.map((d) => (mirror ? { x: d.y, y: d.x } : d));
      // every floor tile is reached from outside, and only through the doorways
      for (const t of floor) assert.ok(walk(m, [0, 0], t), `${at}: floor tile (${t[0] - 8}, ${t[1] - 8}) can be walked to`);
      for (const d of doors) {
        assert.ok(m.isAreaFree(box(8 + d.x + 0.5, 8 + d.y + 0.5)), `${at}: the tile outside its doorway is open`);
        const inward = d.x >= o.spec.w ? [8 + d.x - 1, 8 + d.y] : [8 + d.x, 8 + d.y - 1];
        assert.ok(m.isAreaFree(box(inward[0] + 0.5, inward[1] + 0.5)), `${at}: the doorway itself is not blocked`);
      }
      const closed = new MapLayout({ ...ashenMap([ashen.house(kind, 8, 8, mirror)]), blocked: doors.map((d) => ({ col: 8 + d.x, row: 8 + d.y })) });
      for (const t of floor) assert.equal(walk(closed, [0, 0], t), null, `${at}: with its doorways shut there is no way in - the walls hold`);
      // the back walls cannot be walked through: straight across the back corner is blocked
      // every wall box is solid: no walking through a wall, front or back
      assert.ok(o.solids.length >= 4, `${at}: its walls`);
      for (const s of o.solids) assert.equal(m.isAreaFree(box((s.box.minX + s.box.maxX) / 2, (s.box.minY + s.box.maxY) / 2, 0.05)), false, `${at}: a wall box`);
    }
  }
});

test('walk-in houses: whoever is inside stands in front of the back walls and behind the front walls', () => {
  for (const h of Object.values(ASHEN_HOUSES)) {
    const d = def(h.id);
    const layers = d.layers ?? [];
    const back = layers.filter((l) => l.id.startsWith('back_'));
    const front = layers.filter((l) => l.id.startsWith('front_'));
    assert.equal(back.length, 2, `${h.id}: the picture split at the back corner into its two back walls`);
    assert.ok(front.length >= 2, `${h.id}: its front walls are layers of their own`);
    const lot = (b: { x: number; y: number; w: number; h: number }): TileBox => ({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h });
    const inside = box(h.w / 2 + 0.3, h.h / 2 + 0.3);
    for (const l of back) {
      assert.equal(depthRelation(lot(l.box!), inside), 'behind', `${h.id} ${l.id}: behind someone inside`);
      assert.equal(l.fade, true, 'a tall back wall fades when it hides the player');
      assert.equal(l.at, undefined, 'cut from the picture itself');
    }
    // someone standing outside behind a back wall is hidden by it
    assert.equal(depthRelation(lot(back[0].box!), box(-0.6, h.h / 2)), 'front');
    assert.equal(depthRelation(lot(back[1].box!), box(h.w / 2, -0.6)), 'front');
    for (const l of front) {
      const b = lot(l.box!);
      const rel = depthRelation(b, inside);
      assert.ok(rel === 'front' || rel === 'none', `${h.id} ${l.id}: never behind someone inside (${rel})`);
      // right behind this wall segment, on the floor: the wall is in front
      const alongX = l.box!.w > l.box!.h;
      const behindIt = alongX ? box((b.minX + b.maxX) / 2, b.minY - 0.3) : box(b.minX - 0.3, (b.minY + b.maxY) / 2);
      assert.equal(depthRelation(b, behindIt), 'front', `${h.id} ${l.id}: in front of someone standing behind it`);
      const beforeIt = alongX ? box((b.minX + b.maxX) / 2, b.maxY + 0.3) : box(b.maxX + 0.3, (b.minY + b.maxY) / 2);
      assert.equal(depthRelation(b, beforeIt), 'behind', `${h.id} ${l.id}: behind someone standing outside in front of it`);
      // drawn from its copy below the picture, exactly over the pixels it repeats
      assert.ok(l.crop && l.at, `${h.id} ${l.id}: a copy placed with "at"`);
      assert.ok(l.crop!.y >= l.at!.y + 1 && l.at!.y + l.crop!.h <= l.crop!.y + l.crop!.h, 'stored below the picture');
      assert.equal(l.fade, false, 'a low front wall never fades');
    }
    // the layer maths: a copy lands on the pixels it repeats, as drawn and mirrored
    const art = environmentArt(h.id, undefined, d);
    for (const flip of [false, true]) {
      const v = resolveVisual(art, { flip });
      for (const l of front) {
        const vl = v.layers.find((x) => x.id === l.id)!;
        const inFrame = d.anchor.x - l.at!.x;
        assert.equal(vl.originX, (flip ? l.crop!.w - inFrame : inFrame) / l.crop!.w, `${h.id} ${l.id}: origin x${flip ? ' (mirrored)' : ''}`);
        assert.equal(vl.originY, (d.anchor.y - l.at!.y) / l.crop!.h);
      }
    }
  }
  // a layer with "at" but no crop, or a broken "at", is refused
  const stone = def('ashen_house_stone');
  assert.match(environmentAssetProblems({ ...stone, id: 'x_test', layers: [{ id: 'a', at: { x: 1, y: 1 } }] }).join(' '), /"at" without a crop/);
  assert.match(environmentAssetProblems({ ...stone, id: 'x_test', layers: [{ id: 'a', crop: { x: 0, y: 0, w: 4, h: 4 }, at: { x: 1 } }] }).join(' '), /at needs x and y/);
});

test('sealed ruins are solid; one-tile props block their tile; ashland decor never blocks', () => {
  const m = new MapLayout(ashenMap([ashen.ruin('collapsed', 4, 4), ashen.ruin('hall', 12, 4, true), ashen.rock(4, 14), ashen.tree(6, 14), ashen.decor(8, 14), ashen.sign(10, 14), ashen.mound(12, 14), ashen.cart(16, 14, 'x'), ashen.column(16, 18, 'y')]));
  assert.equal(m.isAreaFree(box(6, 6)), false, 'collapsed ruin: its middle');
  assert.equal(m.isAreaFree(box(14, 6)), false, 'collapsed hall: its middle');
  assert.ok(!isAshenEnterable('ashen_ruin_collapsed') && isAshenBuilding('ashen_ruin_hall'));
  assert.ok(m.isTileBlocked(4, 14) && m.isTileBlocked(6, 14), 'rock and tree');
  assert.ok(!m.isTileBlocked(8, 14) && m.isAreaFree(box(8.5, 14.5)), 'decor is walked over');
  assert.ok(!m.isTileBlocked(10, 14) && !m.isAreaFree(box(10.5, 14.5)) && m.isAreaFree(box(10.1, 14.1, 0.05)), 'a signpost blocks only its post');
  assert.deepEqual([12, 13].flatMap((c) => [14, 15].map((r) => m.isTileBlocked(c, r))), [true, true, true, true], 'a 2 x 2 mound');
  assert.ok(m.isTileBlocked(16, 14) && m.isTileBlocked(17, 14) && !m.isTileBlocked(16, 15), 'a cart along x: two tiles of one row');
  assert.ok(m.isTileBlocked(16, 18) && m.isTileBlocked(16, 19) && !m.isTileBlocked(17, 18), 'a fallen column along y: two tiles of one column');
});

test('ruined wall lines stand on tile edges: every stretch is covered exactly, gaps stay open, both directions', () => {
  // along x on the edge y = 10: tiles 2-6 walled, 7-8 open, 9-15 walled
  const heights = ['low', 'mid', 'tall', 'tall', 'low', null, null, 'mid', 'low', 'low', 'low', 'low', 'tall', 'mid'] as const;
  const run = ashenWallRun('x', 2, 10, heights);
  const length = (p: MapObjectPlacement): number => def(p.type).footprint.h;
  assert.ok(run.every((p) => p.mirror === true && p.row === 10), 'x: the pieces are mirrored (the art runs along y)');
  // the lots tile each stretch exactly
  const covered = new Set<number>();
  for (const p of run) for (let i = 0; i < length(p); i++) { assert.ok(!covered.has(p.col + i), 'no overlap'); covered.add(p.col + i); }
  assert.deepEqual([...covered].sort((a, b) => a - b), [2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15]);
  assert.ok(run.length <= 6, `${run.length} pieces: long ones where they fit`);
  const m = new MapLayout(ashenMap(run));
  for (let c = 2; c <= 15; c++) {
    const open = c === 7 || c === 8;
    assert.equal(m.isAreaFree(box(c + 0.5, 10)), open, `edge at column ${c}: ${open ? 'gap' : 'wall'}`);
    assert.ok(m.isAreaFree(box(c + 0.5, 10.5)) && m.isAreaFree(box(c + 0.5, 9.5)), 'the tiles beside the wall stay walkable');
  }
  // whoever crosses the line does it at the gap or round the wall's ends - never through the wall
  const route = [{ x: 4.5, y: 12.5 }, ...walk(m, [4, 12], [4, 8])!];
  for (let i = 1; i < route.length; i++) {
    const [p, q] = [route[i - 1], route[i]];
    if ((p.y - 10) * (q.y - 10) >= 0) continue;
    const x = p.x + ((q.x - p.x) * (10 - p.y)) / (q.y - p.y);
    assert.ok(x < 2 || (x > 7 && x < 9) || x > 16, `crossed the wall line at x = ${x.toFixed(2)}`);
  }
  // along y on the edge x = 12
  const down = ashenWallRun('y', 12, 14, ['mid', 'mid', null, 'low', 'low', 'low']);
  assert.ok(down.every((p) => !p.mirror && p.col === 12));
  const n = new MapLayout(ashenMap(down));
  assert.deepEqual([14, 15, 16, 17, 18, 19].map((r) => n.isAreaFree(box(12, r + 0.5))), [false, false, true, false, false, false]);
  // a single tile is a stub; the same line always gives the same pieces
  assert.deepEqual(ashenWallRun('y', 3, 3, ['low']).map((p) => p.type), ['ashen_wall_stub']);
  assert.deepEqual(ashenWallRun('x', 2, 10, heights), run);
  // an arch: its piers stand on the outer tiles, the middle tile is the way through
  const a = new MapLayout(ashenMap([ashen.arch(5, 5, 'x')]));
  assert.deepEqual([5, 6, 7].map((c) => a.isAreaFree(box(c + 0.5, 5))), [false, true, false]);
});

test('reuse on another Ashen map: a map written only with the helpers loads, and the same tile always gets the same object', () => {
  const objects: MapObjectPlacement[] = [
    ashen.house('stone', 2, 2), ashen.house('timber', 8, 2, true), ashen.house('hall', 14, 2), ashen.house('small', 19, 3, true), ashen.ruin('collapsed', 2, 9), ashen.ruin('hall', 8, 9),
    ...ashen.wall('x', 13, 9, ['low', 'low', 'low', null, 'tall', 'tall', 'tall']), ...ashen.wall('y', 22, 10, ['mid', 'mid', null, 'low']),
    ashen.monument(14, 12), ashen.bellTower(19, 12), ashen.shrine(2, 15), ashen.well(4, 15), ashen.pier(6, 15), ashen.arch(8, 16, 'y'),
    ...[0, 1, 2, 3, 4, 5].map((i) => ashen.tree(1 + i * 2, 20)), ...[0, 1, 2].map((i) => ashen.grave(14 + i * 2, 20)), ashen.statue(13, 17), ashen.pillar(15, 17), ashen.brazier(17, 17),
    ashen.fence(19, 17, 'x'), ashen.fence(20, 17, 'y'), ashen.supplies(11, 22), ashen.furniture(12, 22), ashen.beams(13, 22), ashen.rubble(14, 22), ashen.burntTree(15, 22), ashen.decor(16, 22), ashen.sign(17, 22),
  ];
  const m = new MapLayout(ashenMap(objects));
  assert.equal(m.objects.length, objects.length);
  for (const o of m.objects as ObjectInstance[]) assert.ok(all.includes(o.type), `${o.type} is a member of the set`);
  // deterministic variety: the same tile always picks the same variant; a row of trees is not one tree repeated
  assert.deepEqual(ashen.tree(7, 20), ashen.tree(7, 20));
  assert.ok(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ashen.tree(i, 5).type)).size >= 3);
  assert.ok([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].some((i) => ashen.rock(i, 5).mirror) && [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].some((i) => !ashen.rock(i, 5).mirror), 'symmetric props are mirrored on some tiles');
  // the houses can be entered here exactly as on Ashen Crossroads
  for (const o of m.objects.filter((x) => isAshenEnterable(x.type))) {
    const floor: [number, number][] = [];
    for (let r = o.row; r < o.row + o.spec.h; r++) for (let c = o.col; c < o.col + o.spec.w; c++) if (m.isAreaFree(box(c + 0.5, r + 0.5))) floor.push([c, r]);
    assert.ok(floor.length >= 4 && floor.every((t) => walk(m, [0, 0], t)), `${o.type} at (${o.col}, ${o.row})`);
  }
});

test('Ashen Crossroads is built from the set: its props, houses and wall lines are Ashen objects', () => {
  const D = ASHEN_CROSSROADS;
  const types = new Set(D.objects.map((o) => o.type));
  const other = [...types].filter((t) => !all.includes(t));
  assert.deepEqual(other.sort(), ['city_gate', 'city_tower', 'city_wall', 'city_wall_broken'], 'only the hand-made far city wall is not of the set');
  assert.deepEqual(D.structures, [], 'no structure blueprints: the chapel is the walk-in landmark of the set');
  assert.ok(D.objects.some((o) => o.type === 'ashen_chapel' && o.col === 4 && o.row === 7));
  assert.equal(D.walls, undefined, 'wall lines are objects');
  // most families are used, and houses come in every kind
  const used = (ids: readonly string[]): boolean => ids.some((id) => types.has(id));
  for (const [family, ids] of Object.entries(ASHEN_FAMILIES)) assert.ok(used(ids), `${family} appears on the map`);
  for (const h of Object.values(ASHEN_HOUSES)) assert.ok(types.has(h.id), h.id);
  // Roland's house: he stands on its floor, with room around him
  const m = new MapLayout(D);
  const house = m.objects.find((o) => o.type === 'ashen_house_stone' && o.col === 7 && o.row === 75);
  assert.ok(house);
  assert.ok(m.isAreaFree(box(8.5, 77.5)) && m.isAreaFree(box(9.5, 77.5)), 'his tile and the one beside him are floor');
  // the map file itself places through the helpers
  const source = fs.readFileSync('src/world/maps/AshenCrossroads.ts', 'utf8');
  assert.ok(!/type: '(rock|dead_tree|pillar|rubble_heap|crate|barrel)'/.test(source) && !/obj\('(?!city_)/.test(source), 'no legacy prop ids');
  assert.match(source, /import \{ ashen as A, type AshenWallHeight \} from '\.\.\/objects\/AshenSet';/);
});
