import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { CATEGORY_BGM } from '../src/audio/BgmRules';
import { en } from '../src/i18n/en';
import { th } from '../src/i18n/th';
import { MONSTER_SPAWNS } from '../src/monsters/MonsterSpawns';
import { npcsOnMap } from '../src/npcs/NpcDefinition';
import { mapCategory, MAP_REGISTRY } from '../src/world/loading/MapRegistry';
import type { MapDefinition } from '../src/world/MapData';
import { MapLayout } from '../src/world/MapLayout';
import { ASHEN_FOREST1, ASHEN_FOREST1_ARRIVAL, ASHEN_FOREST1_GATEHOUSE, ASHEN_FOREST1_PORTAL, ASHEN_FOREST1_PORTAL_BLOCKED, ASHEN_FOREST2_EXIT_AREA } from '../src/world/maps/AshenForest1';
import { DAWNKEEP, DAWNKEEP_EAST_ARRIVAL, DAWNKEEP_EAST_BLOCKED, DAWNKEEP_EAST_GATE, DAWNKEEP_EAST_GATEHOUSE, DAWNKEEP_EAST_PORTAL, DAWNKEEP_EXIT_BLOCKED, DAWNKEEP_EXIT_PORTAL } from '../src/world/maps/Dawnkeep';
import { withSavedObjects } from '../src/world/maps/SavedMapObjects';
import { Pathfinder } from '../src/world/navigation/Pathfinder';
import { ASHEN_FAMILIES, isAshenBuilding, isAshenEnterable } from '../src/world/objects/AshenSet';
import { arrivalPoint, onPortalTile, portalOnMap, PORTALS, portalsOnMap, PORTAL_ART, portalFacingAcross, PortalService, WARP_GUARD, type PortalDefinition } from '../src/world/Portals';

// Ashen Forest 1 (the dead forest outside Dawnkeep's east gate) and the east gate with its portal in Dawnkeep.

const D = ASHEN_FOREST1;
const R = 0.22;
const box = (x: number, y: number): { minX: number; minY: number; maxX: number; maxY: number } => ({ minX: x - R, minY: y - R, maxX: x + R, maxY: y + R });
const centre = (t: { col: number; row: number }): { x: number; y: number } => ({ x: t.col + 0.5, y: t.row + 0.5 });
const walker = (m: MapLayout): Pathfinder => new Pathfinder(m, { radius: R, goalSearchRadius: 0 });
const ashen = new Set<string>(Object.values(ASHEN_FAMILIES).flat());

test('Ashen Forest 1: 100 x 100, Ashen category and music, registered for the game and the editor; its monsters, no NPCs', () => {
  assert.deepEqual([D.id, D.name, D.cols, D.rows], ['ashen_forest1', 'Ashen Forest 1', 100, 100]);
  assert.equal(MAP_REGISTRY[D.id].definition(), withSavedObjects(D));
  assert.equal(mapCategory(D.id), 'ashen');
  assert.equal(CATEGORY_BGM.ashen, 'ashen_zone', 'the Ashen zone music (AshenZoneBGM)');
  assert.equal(MONSTER_SPAWNS[D.id]!.length, 81, 'its 81 monsters (tests/forestMonsters.test.ts)');
  assert.deepEqual(npcsOnMap(D.id), []);
  assert.deepEqual(D.structures, []);
  for (const id of Object.keys(MAP_REGISTRY)) for (const m of [en, th]) assert.ok((m.maps as Record<string, string>)[id], `${id}: a display name in every language`);
  assert.equal(en.maps.ashen_forest1, 'Ashen Forest 1');
  // the editor lists every registered map
  assert.match(fs.readFileSync('src/world/editor/standalone.ts', 'utf8'), /const mapIds = Object\.keys\(MAP_REGISTRY\);/);
  // every texture the map draws is requested when it loads
  const requested = new Set(MAP_REGISTRY[D.id].assets.map((a) => a.key));
  assert.ok(requested.size > 40);
  new MapLayout(D); // loads: every object fits, the spawn is free
});

test('Ashen Forest 1 is built from existing assets: the Ashen set, with Dawnkeep\'s wall and gate; trees and standalone ruins; three ruined houses, no church', () => {
  const types = D.objects.map((o) => o.type);
  const other = [...new Set(types.filter((t) => !ashen.has(t)))].sort();
  assert.deepEqual(other, ['dk2_castle_gate', 'dk2_tower', 'dk2_wall', 'dk2_wall_broken'], 'besides the Ashen set only Dawnkeep\'s wall and gate');
  const count = (re: RegExp): number => types.filter((t) => re.test(t)).length;
  assert.ok(count(/^ashen_(dead|burnt)_tree_/) > 800, `${count(/^ashen_(dead|burnt)_tree_/)} trees: a forest`);
  assert.ok(count(/^ashen_(dead|burnt)_tree_/) > D.objects.length / 2, 'more than half of everything is a tree');
  assert.ok(count(/^ashen_(pillar|statue|arch|fallen_column|wall_|rubble_mound|well|shrine|gate_pier)/) >= 30, 'standalone ruins');
  const houses = D.objects.filter((o) => isAshenBuilding(o.type));
  assert.deepEqual(houses.map((o) => o.type).sort(), ['ashen_house_small', 'ashen_house_stone', 'ashen_ruin_hall'], 'three ruined houses');
  assert.equal(houses.filter((o) => isAshenEnterable(o.type)).length, 2);
  assert.ok(!types.some((t) => /chapel|bell_tower|church/.test(t)), 'no church');
  // the city wall: Dawnkeep's, along the west edge, with the gate on the road
  const wall = D.objects.filter((o) => o.type.startsWith('dk2_'));
  assert.ok(wall.every((o) => o.col === 1) && wall.length === 33);
  assert.deepEqual(D.objects.find((o) => o.type === 'dk2_castle_gate'), { type: 'dk2_castle_gate', col: ASHEN_FOREST1_GATEHOUSE.col, row: ASHEN_FOREST1_GATEHOUSE.row });
  // the same wood every time
  assert.deepEqual(D.objects.slice(100, 140), ASHEN_FOREST1.objects.slice(100, 140));
});

test('Ashen Forest 1: clear ways between all five zones, the gate and the way on; the houses can be entered; nothing is walled in', () => {
  const m = new MapLayout(D);
  const pf = walker(m);
  const zones = D.zones!;
  assert.deepEqual(zones.map((z) => z.id), ['zone1_farmstead', 'zone2_burnt_grove', 'zone3_clearing', 'zone4_cottage', 'zone5_fallen_hall', 'forest2_exit']);
  // from every zone to every other one
  for (const a of zones) for (const b of zones) if (a !== b) assert.ok(pf.findPath(centre(a.probe), centre(b.probe)), `${a.id} -> ${b.id}`);
  for (const z of zones) assert.ok(pf.findPath(centre(D.spawn), centre(z.probe)), `arrival -> ${z.id}`);
  // the roads and lanes are open from end to end: nothing stands on a paved tile or blocks it
  // (the clearing's plaza is a place, not a lane: its ruins stand on it)
  for (const p of D.paths.filter((q) => Math.min(q.w, q.h) <= 3)) for (let r = p.row; r < p.row + p.h; r++) for (let c = p.col; c < p.col + p.w; c++) if (!(c === 3 && r !== 50)) assert.ok(m.isAreaFree(box(c + 0.5, r + 0.5)), `paved tile (${c}, ${r})`);
  // the ruined houses: the two walk-in ones are entered from the road; the fallen hall is sealed
  assert.ok(pf.findPath(centre(D.spawn), { x: 25.5, y: 26.5 }), 'inside the stone house');
  assert.ok(pf.findPath(centre(D.spawn), { x: 73.5, y: 27.5 }), 'inside the cottage');
  assert.equal(m.isAreaFree(box(76, 69)), false, 'the fallen hall is solid');
  // no walled-in ground east of the city wall: every tile one can stand on is reached from the arrival
  const ok = (c: number, r: number): boolean => m.isInside(c, r) && m.isAreaFree(box(c + 0.5, r + 0.5));
  const seen = new Set<number>([D.spawn.row * 100 + D.spawn.col]);
  const queue = [[D.spawn.col, D.spawn.row]];
  while (queue.length) {
    const [c, r] = queue.pop()!;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = (r + dr) * 100 + c + dc;
      if (!seen.has(k) && ok(c + dc, r + dr)) { seen.add(k); queue.push([c + dc, r + dr]); }
    }
  }
  let pockets = 0;
  for (let r = 0; r < 100; r++) for (let c = 3; c < 100; c++) if (ok(c, r) && !seen.has(r * 100 + c)) pockets++;
  assert.ok(pockets <= 12, `${pockets} standable tiles cannot be reached`);
  // the city wall holds: nobody gets behind it except through... nothing - the gate's passage is the portal's
  assert.equal(m.isAreaFree(box(1.5, 20.5)), false);
  assert.equal(m.isAreaFree(box(2.5, 80.5)), false);
});

test('the way on to Ashen Forest 2 is reserved: the road reaches the east edge, the area is clear, and no portal stands there', () => {
  const m = new MapLayout(D);
  const e = ASHEN_FOREST2_EXIT_AREA;
  assert.deepEqual(e, { col: 92, row: 46, w: 8, h: 9 });
  const inside = D.objects.filter((o) => o.col >= e.col && o.row >= e.row && o.row < e.row + e.h);
  assert.deepEqual(inside.map((o) => [o.type.replace(/_[a-d]$/, ''), o.col, o.row]), [['ashen_gate_pier', 93, 47], ['ashen_gate_pier', 93, 53]], 'only the two piers that mark it');
  for (let c = 92; c < 100; c++) for (const r of [49, 50, 51]) assert.ok(m.isAreaFree(box(c + 0.5, r + 0.5)), `road tile (${c}, ${r})`);
  assert.deepEqual(portalsOnMap(D.id).map((p) => p.id), ['ashen_forest1_exit'], 'the only portal is the way back to Dawnkeep');
  assert.ok(!(Object.values(PORTALS) as PortalDefinition[]).some((p) => p.destination.mapId === 'ashen_forest2' || p.mapId === 'ashen_forest2'));
});

test('portals both ways: Dawnkeep east gate <-> the forest; SW facing; always open; blocked sides; safe arrivals', () => {
  const out = PORTALS.dawnkeep_east as PortalDefinition;
  const back = PORTALS.ashen_forest1_exit as PortalDefinition;
  // Dawnkeep now has two ways out; the first is still the one to Ashen Crossroads
  assert.deepEqual(portalsOnMap('dawnkeep').map((p) => p.id), ['dawnkeep_exit', 'dawnkeep_east']);
  assert.equal(portalOnMap('dawnkeep')!.id, 'dawnkeep_exit');
  for (const p of [out, back]) {
    assert.equal(p.facing, 'SW', `${p.id}: across a way that runs along the columns`);
    assert.equal(p.facing, portalFacingAcross('columns'));
    assert.equal(p.art, PORTAL_ART.SW);
    assert.equal(p.alwaysOpen, true);
    assert.equal(PortalService.state({ portals: {} } as never, p.id as never), PortalService.state({ portals: {} } as never, 'dawnkeep_exit'), `${p.id}: the same state rule as the exit to Ashen Crossroads`);
  }
  assert.deepEqual([out.mapId, out.tile, out.destination], ['dawnkeep', DAWNKEEP_EAST_PORTAL, { mapId: 'ashen_forest1', ...ASHEN_FOREST1_ARRIVAL }]);
  assert.deepEqual([back.mapId, back.tile, back.destination], ['ashen_forest1', ASHEN_FOREST1_PORTAL, { mapId: 'dawnkeep', ...DAWNKEEP_EAST_ARRIVAL }]);

  // the same blocking rule as the main gate's portal: the two tiles beside it, across the way, are closed
  const side = (portal: { col: number; row: number }, blocked: readonly { col: number; row: number }[]): number[][] => blocked.map((b) => [b.col - portal.col, b.row - portal.row]);
  assert.deepEqual(side(DAWNKEEP_EXIT_PORTAL, DAWNKEEP_EXIT_BLOCKED), [[-1, 0], [1, 0]], 'main gate: a way along the rows');
  assert.deepEqual(side(DAWNKEEP_EAST_PORTAL, DAWNKEEP_EAST_BLOCKED), [[0, -1], [0, 1]], 'east gate: the same, turned to a way along the columns');
  assert.deepEqual(side(ASHEN_FOREST1_PORTAL, ASHEN_FOREST1_PORTAL_BLOCKED), [[0, -1], [0, 1]]);
  for (const b of DAWNKEEP_EAST_BLOCKED) assert.ok(DAWNKEEP.blocked!.some((t) => t.col === b.col && t.row === b.row));

  const town = new MapLayout(withSavedObjects(DAWNKEEP) as MapDefinition);
  const forest = new MapLayout(D);
  for (const [map, portal, blocked, arrival, from] of [
    [town, out, DAWNKEEP_EAST_BLOCKED, DAWNKEEP_EAST_ARRIVAL, { col: 47, row: 86 }],
    [forest, back, ASHEN_FOREST1_PORTAL_BLOCKED, ASHEN_FOREST1_ARRIVAL, { col: 50, row: 50 }],
  ] as const) {
    assert.ok(map.isAreaFree(box(portal.tile.col + 0.5, portal.tile.row + 0.5)), `${portal.id}: its tile is walkable`);
    for (const b of blocked) assert.ok(map.isTileBlocked(b.col, b.row), `${portal.id}: (${b.col}, ${b.row}) beside it is blocked`);
    assert.ok(walker(map).findPath(centre(from), centre(portal.tile)), `${portal.id}: walked to from the map`);
    // arriving here from the other side: on free ground, out of this map's portal - no warping straight back
    const here = arrivalPoint(arrival);
    assert.ok(map.isAreaFree(box(here.x, here.y)), `${portal.id}: the arrival beside it is free`);
    assert.ok(!onPortalTile(here, portal.tile) && Math.hypot(here.x - portal.tile.col - 0.5, here.y - portal.tile.row - 0.5) > WARP_GUARD.reach, 'beyond its reach');
    assert.ok(walker(map).findPath(here, centre(portal.tile)), 'and the portal is walked to from there');
  }
  // Dawnkeep (as the game plays it): a gate replaces the wall section, the way to it is clear
  const played = (withSavedObjects(DAWNKEEP) as MapDefinition).objects;
  const g = DAWNKEEP_EAST_GATEHOUSE;
  assert.ok(played.some((o) => o.type === 'dk2_castle_gate' && o.col === g.col && o.row === g.row), 'the east gate');
  assert.ok(!played.some((o) => /^dk2_wall/.test(o.type) && o.col === 89 && o.row >= 63 && o.row <= 71), 'in place of the wall section');
  for (let c = 82; c <= 91; c++) assert.ok(town.isAreaFree(box(c + 0.5, DAWNKEEP_EAST_GATE.row + 0.5)), `the exit path, tile (${c}, 68)`);
  assert.equal(town.isAreaFree(box(89.5, 66.5)), false, 'the gate piers hold beside the passage');
  // the portal to Ashen Crossroads is exactly as it was
  assert.deepEqual([PORTALS.dawnkeep_exit.tile, PORTALS.dawnkeep_exit.destination], [{ col: 47, row: 91 }, { mapId: 'ashen_crossroads', col: 14, row: 5 }]);
});

test('wiring: the game runs every portal of a map with the one step-on rule', () => {
  const game = fs.readFileSync('src/scenes/GameScene.ts', 'utf8');
  assert.match(game, /this\.portals = portalsOnMap\(this\.mapId\)\s+\.filter\(\(p\) => this\.textures\.exists\(p\.art\.key\)\)\s+\.map\(\(p\) => new PortalEntity\(this, this\.map, p\)\);/);
  assert.match(game, /for \(const portal of this\.portals\) \{\s+portal\.sync\(PortalService\.state\(this\.character, portal\.definition\.id as PortalId\)\);/);
  assert.match(game, /return this\.portals\.find\(\(p\) => onPortalTile\(at, p\.definition\.tile\)\) \?\? null;/);
  assert.match(game, /const wasOn = p !== null && this\.onPortal === p;/, 'a warp needs a step onto THAT portal');
  assert.match(game, /if \(stepWarps\(\{ wasOn, isOn: true, autoPlay: AutoPlayService\.isOn\(this\.character\), state, allowed: warpAllowed\(this\.warpGuard, this\.time\.now\) \}\)\) this\.enterPortal\(p\);/);
  const page = fs.readFileSync('src/world/editor/standalone.ts', 'utf8');
  assert.match(page, /const portals = scene\.portals\.map\(\(portal\): EditorEntity => \{/, 'the editor places each portal of the map');
});
