import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { TileCoord } from '../src/core/types';
import { DEFAULT_MAP_ID, MAP_REGISTRY, startMapId } from '../src/world/loading/MapRegistry';
import { MapLayout } from '../src/world/MapLayout';
import { savedMapObjects, withSavedObjects } from '../src/world/maps/SavedMapObjects';
import { ASHEN_CROSSROADS } from '../src/world/maps/AshenCrossroads';
import { DAWNKEEP, DAWNKEEP_ARRIVAL, DAWNKEEP_BUILDINGS, DAWNKEEP_CASTLE_BUILDINGS, DAWNKEEP_CASTLE_GATE, DAWNKEEP_CASTLE_GATEHOUSE, DAWNKEEP_GATE, DAWNKEEP_GATEHOUSE, DAWNKEEP_SIZE, DAWNKEEP_TOWN_BUILDINGS, fitWallRun, TOWN_BLOCKS } from '../src/world/maps/Dawnkeep';
import { environmentAsset } from '../src/world/objects/EnvironmentAssets';
import { DAWNKEEP_ART, DAWNKEEP_ART_BASE } from '../src/world/objects/DawnkeepArt';
import { MAP_OBJECTS } from '../src/world/objects/MapObjectCatalog';
import { portalVisualCentre, ARRIVAL_OFFSET_PX, arrivalGuard, arrivalPoint, onPortalTile, PORTAL_ART, PORTALS, PortalService, stepWarps, tileCentre, updateWarpGuard, WARP_GUARD, warpAllowed } from '../src/world/Portals';
import { readPng } from './helpers/png';
import { SKILL_NAME_BOX, skillNameBoxAlpha, skillNameBoxLayout } from '../src/ui/world/SkillNameBox';
import { initLanguage, setLanguage, translate } from '../src/i18n';
import { newCharacter, withoutStorage } from './helpers/session';

const PLAYER_RADIUS = 0.22;
const map = new MapLayout(DAWNKEEP);
const standable = (m: MapLayout, c: number, r: number): boolean =>
  m.isAreaFree({ minX: c + 0.5 - PLAYER_RADIUS, minY: r + 0.5 - PLAYER_RADIUS, maxX: c + 0.5 + PLAYER_RADIUS, maxY: r + 0.5 + PLAYER_RADIUS });

/** Tiles the player can walk to from `start` (tile centre steps, the player's real collision, swept). */
function reachable(m: MapLayout, start: TileCoord): boolean[][] {
  const seen = Array.from({ length: m.rows }, () => Array<boolean>(m.cols).fill(false));
  const queue: TileCoord[] = [start];
  seen[start.row][start.col] = true;
  const step = (c0: number, r0: number, c1: number, r1: number): boolean => {
    for (let t = 0; t <= 1.0001; t += 0.1) {
      const x = c0 + 0.5 + (c1 - c0) * t;
      const y = r0 + 0.5 + (r1 - r0) * t;
      if (!m.isAreaFree({ minX: x - PLAYER_RADIUS, minY: y - PLAYER_RADIUS, maxX: x + PLAYER_RADIUS, maxY: y + PLAYER_RADIUS })) return false;
    }
    return true;
  };
  while (queue.length) {
    const { col, row } = queue.shift()!;
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const c = col + dc;
      const r = row + dr;
      if (!m.isInside(c, r) || seen[r][c] || !step(col, row, c, r)) continue;
      seen[r][c] = true;
      queue.push({ col: c, row: r });
    }
  }
  return seen;
}
const reached = reachable(map, DAWNKEEP_ARRIVAL);
const zone = (id: string) => DAWNKEEP.zones!.find((z) => z.id === id)!;
const inRect = (a: { col: number; row: number; w: number; h: number }, c: number, r: number): boolean => c >= a.col && c < a.col + a.w && r >= a.row && r < a.row + a.h;

test('Dawnkeep: a 96 x 96 map, registered, built without overlaps; the arrival just inside the gate is safe', () => {
  assert.equal(DAWNKEEP_SIZE, 96);
  assert.deepEqual([map.cols, map.rows], [96, 96]);
  // registered: played with the objects saved for it in the project (Map Editor > Save to project) when there are any,
  // else exactly as defined; everything but the objects always comes from the definition
  const played = MAP_REGISTRY.dawnkeep.definition();
  assert.equal(played, withSavedObjects(DAWNKEEP));
  if (savedMapObjects('dawnkeep') === null) assert.equal(played, DAWNKEEP, 'never saved: the definition itself');
  assert.deepEqual([played.id, played.cols, played.rows, played.spawn], [DAWNKEEP.id, DAWNKEEP.cols, DAWNKEEP.rows, DAWNKEEP.spawn]);
  // the map as it is really played stays safe to arrive in and to leave, whatever was saved
  const playedMap = new MapLayout(played);
  const playedReach = reachable(playedMap, DAWNKEEP_ARRIVAL);
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) assert.ok(standable(playedMap, DAWNKEEP_ARRIVAL.col + dc, DAWNKEEP_ARRIVAL.row + dr), 'played map: room around the arrival');
  for (let c = DAWNKEEP_GATE.col; c < DAWNKEEP_GATE.col + DAWNKEEP_GATE.w; c++) {
    for (let r = DAWNKEEP_GATE.row; r < DAWNKEEP_GATE.row + DAWNKEEP_GATE.h; r++) assert.ok(playedReach[r][c], `played map: the gate opening (${c}, ${r}) is walkable`);
  }
  for (const z of DAWNKEEP.zones!) assert.ok(playedReach[z.probe.row][z.probe.col], `played map: ${z.name} reachable`);
  assert.deepEqual(DAWNKEEP.spawn, DAWNKEEP_ARRIVAL);
  assert.ok(standable(map, DAWNKEEP_ARRIVAL.col, DAWNKEEP_ARRIVAL.row));
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) assert.ok(standable(map, DAWNKEEP_ARRIVAL.col + dc, DAWNKEEP_ARRIVAL.row + dr), 'room around the arrival');
  assert.ok(DAWNKEEP_ARRIVAL.row < DAWNKEEP_GATE.row && DAWNKEEP_GATE.row - DAWNKEEP_ARRIVAL.row <= 4, 'just inside the gate');
  for (let c = DAWNKEEP_GATE.col; c < DAWNKEEP_GATE.col + DAWNKEEP_GATE.w; c++) {
    for (let r = DAWNKEEP_GATE.row; r < DAWNKEEP_GATE.row + DAWNKEEP_GATE.h; r++) assert.ok(reached[r][c], `the gate opening (${c}, ${r}) is walkable`);
  }
});

test('Dawnkeep: every zone is reachable from the arrival, the four required zones are distinct, the plaza connects them', () => {
  for (const z of DAWNKEEP.zones!) assert.ok(reached[z.probe.row][z.probe.col], `${z.name} reachable`);
  const required = ['plaza', 'castle', 'church', 'residential_west', 'residential_south', 'residential_east', 'residential_north'].map(zone);
  for (let i = 0; i < required.length; i++) {
    for (let j = i + 1; j < required.length; j++) {
      const a = required[i].area;
      const b = required[j].area;
      const overlap = a.col < b.col + b.w && b.col < a.col + a.w && a.row < b.row + b.h && b.row < a.row + a.h;
      assert.ok(!overlap, `${required[i].id} / ${required[j].id} do not overlap`);
    }
  }
  // the road from the gate runs straight to the plaza; the plaza's roads lead on to the castle and the church
  for (let r = zone('plaza').area.row + zone('plaza').area.h; r <= DAWNKEEP_ARRIVAL.row; r++) assert.ok(standable(map, 47, r), `avenue (47, ${r})`);
  for (let r = 20; r < zone('plaza').area.row; r++) assert.ok(standable(map, 47, r), `north road (47, ${r})`);
  for (let c = 31; c <= 47; c++) assert.ok(standable(map, c, 21), `castle road (${c}, 21)`);
  for (let c = 60; c <= 73; c++) assert.ok(standable(map, c, 42), `church road (${c}, 42)`);
});

test('Dawnkeep: the outer wall encloses the town - the only way out is the main gate to the apron', () => {
  // outside the ring (beyond the gate apron) nothing can be reached
  for (const [c, r] of [
    [2, 48],
    [48, 2],
    [93, 48],
    [20, 93],
    [80, 93],
  ]) {
    assert.ok(!reached[r][c], `outside (${c}, ${r}) unreachable`);
  }
  assert.ok(reached[93][47], 'the apron outside the gate');
  // the whole wall line is solid except the gate opening
  for (let c = 5; c <= 90; c++) {
    // (the gatehouse's piers are solid boxes: only the lane under its arch can be stood on)
    const gate = c >= DAWNKEEP_GATE.col && c < DAWNKEEP_GATE.col + DAWNKEEP_GATE.w;
    assert.equal(standable(map, c, 89), gate, `lower wall (${c}, 89)`);
    assert.ok(map.isTileBlocked(c, 5), `upper wall (${c}, 5)`);
  }
  for (let r = 5; r <= 90; r++) assert.ok(map.isTileBlocked(5, r) && map.isTileBlocked(89, r), `side walls (row ${r})`);
  // fitted wall lines: towers (2) and pieces (3) fill the length exactly
  for (const n of [6, 19, 37, 38, 82]) {
    const run = fitWallRun(n);
    assert.equal(run.reduce((s, p) => s + (p === 'tower' ? 2 : 3), 0), n, `length ${n}`);
  }
});

test('Dawnkeep: a fortified town round an intact citadel - generated buildings only, part of the town in ruins; church, graveyard, plaza and fountain in place', () => {
  const all = [...DAWNKEEP_TOWN_BUILDINGS, ...DAWNKEEP_CASTLE_BUILDINGS];
  assert.deepEqual([DAWNKEEP_BUILDINGS.town, DAWNKEEP_BUILDINGS.castle], [DAWNKEEP_TOWN_BUILDINGS.length, DAWNKEEP_CASTLE_BUILDINGS.length]);
  assert.ok(DAWNKEEP_BUILDINGS.town >= 60, `${DAWNKEEP_BUILDINGS.town} town buildings`);
  const ruinedShare = DAWNKEEP_BUILDINGS.townRuined / DAWNKEEP_BUILDINGS.town;
  assert.ok(ruinedShare >= 0.2 && ruinedShare <= 0.5, `ruined share ${ruinedShare.toFixed(2)}`);
  // every object of the town is a generated environment asset: no procedural prop, blueprint ruin or wall run is left
  assert.equal(DAWNKEEP.structures.length, 0);
  assert.deepEqual(DAWNKEEP.walls, []);
  for (const o of DAWNKEEP.objects) assert.ok(o.type.startsWith('dk2_') && environmentAsset(o.type), `${o.type} is a catalog asset`);
  // variety: many different assets, no building type dominating
  const kinds = new Map<string, number>();
  for (const b of all) kinds.set(b.type, (kinds.get(b.type) ?? 0) + 1);
  assert.ok(kinds.size >= 12, `${kinds.size} building types`);
  assert.ok(Math.max(...kinds.values()) / all.length <= 0.25, 'no type is more than a quarter of the town');
  assert.ok(new Set(DAWNKEEP.objects.map((o) => o.type)).size >= 70, 'distinct assets placed');

  const castle = zone('castle').area;
  const inCastle = DAWNKEEP.objects.filter((o) => inRect(castle, o.col, o.row));
  assert.deepEqual(inCastle.filter((o) => /broken|ruin|rubble|dead_tree/.test(o.type)).map((o) => o.type), [], 'nothing broken in the citadel');
  assert.ok(inCastle.some((o) => o.type === 'dk2_keep'), 'the keep');
  assert.equal(inCastle.filter((o) => o.type === 'dk2_castle_tower').length, 10, 'four corners and the towers along its sides');
  assert.equal(inCastle.filter((o) => o.type === 'dk2_castle_gate').length, 1, 'its gatehouse');
  assert.ok(!inCastle.some((o) => o.type === 'dk2_tower'), 'only the roofed castle towers');
  assert.ok(DAWNKEEP.objects.some((o) => o.type === 'dk2_church' && inRect(zone('church').area, o.col, o.row)), 'the church (with its bell tower)');
  assert.ok(DAWNKEEP.objects.filter((o) => o.type.startsWith('dk2_grave')).length >= 20, 'its graveyard');
  const plaza = zone('plaza').area;
  assert.ok(DAWNKEEP.objects.some((o) => o.type === 'dk2_fountain' && inRect(plaza, o.col, o.row)));
  assert.ok(DAWNKEEP.objects.filter((o) => o.type.startsWith('dk2_stall') && inRect(plaza, o.col, o.row)).length >= 6);
  // enough open ground: the plaza is mostly free, and much of the town inside the walls is walkable
  let free = 0;
  for (let r = plaza.row; r < plaza.row + plaza.h; r++) for (let c = plaza.col; c < plaza.col + plaza.w; c++) if (standable(map, c, r)) free++;
  assert.ok(free / (plaza.w * plaza.h) > 0.8, `the plaza stays open (${(free / (plaza.w * plaza.h)).toFixed(2)})`);
  let walk = 0;
  for (let r = 7; r < 89; r++) for (let c = 7; c < 89; c++) if (reached[r][c]) walk++;
  assert.ok(walk / (82 * 82) > 0.55, `walkable share inside the walls ${(walk / (82 * 82)).toFixed(2)}`);
});

test('collision follows the art: a building blocks only the measured base of its walls and depth-sorts by it, mirrored or not; its lot is never blocked as whole tiles', () => {
  const free = (x: number, y: number): boolean => map.isAreaFree({ minX: x - PLAYER_RADIUS, minY: y - PLAYER_RADIUS, maxX: x + PLAYER_RADIUS, maxY: y + PLAYER_RADIUS });
  for (const b of [...DAWNKEEP_TOWN_BUILDINGS, ...DAWNKEEP_CASTLE_BUILDINGS]) {
    const o = map.objects.find((x) => x.col === b.col && x.row === b.row && x.type === b.type)!;
    assert.ok(o, `${b.type} at (${b.col}, ${b.row})`);
    assert.equal(o.placement.mirror === true, b.mirror);
    assert.equal(o.blockedTiles.length, 0, `${b.type}: no whole tile blocked`);
    assert.equal(o.solids.length, 1, `${b.type}: one base box`);
    const s = o.solids[0].box;
    assert.ok(s.minX >= o.box.minX && s.minY >= o.box.minY && s.maxX <= o.box.maxX && s.maxY <= o.box.maxY, `${b.type}: the base lies on its lot`);
    assert.deepEqual(o.depthBox, s, `${b.type} sorts by its base`);
    assert.ok(!free((s.minX + s.maxX) / 2, (s.minY + s.maxY) / 2), `${b.type}: its walls block`);
    // the base is the size the art was measured at, transposed for a mirrored placement
    const def = environmentAsset(b.type)!;
    const box = (def.collision as { boxes: { x: number; y: number; w: number; h: number }[] }).boxes[0];
    const [w, h] = b.mirror ? [box.h, box.w] : [box.w, box.h];
    assert.ok(Math.abs(s.maxX - s.minX - w) < 1e-9 && Math.abs(s.maxY - s.minY - h) < 1e-9, `${b.type}: base ${w} x ${h}`);
    assert.deepEqual([o.spec.w, o.spec.h], b.mirror ? [def.footprint.h, def.footprint.w] : [def.footprint.w, def.footprint.h]);
  }
  // the church: nave and tower collide, the corner beside the tower (in front of the aisle) is open ground
  const church = map.objects.find((o) => o.type === 'dk2_church')!;
  assert.equal(church.solids.length, 2);
  assert.ok(!free(church.col + 2, church.row + 3) && !free(church.col + 1.2, church.row + 7.2), 'nave and tower block');
  assert.ok(free(church.col + 3.2, church.row + 7.3), 'the open corner beside the tower');
  // walls, towers and the fountain keep whole-tile collision
  for (const o of map.objects.filter((x) => /^dk2_(wall|wall_broken|tower|castle_tower|fountain)$/.test(x.type))) {
    assert.equal(o.blockedTiles.length, o.spec.w * o.spec.h, o.type);
  }
});

test('gatehouses: two piers and an open arch - only the piers collide, the passage is one lane on the road, the sprite sorts by its whole base', () => {
  const free = (x: number, y: number): boolean => map.isAreaFree({ minX: x - PLAYER_RADIUS, minY: y - PLAYER_RADIUS, maxX: x + PLAYER_RADIUS, maxY: y + PLAYER_RADIUS });
  const gate = map.objects.find((o) => o.type === 'dk2_gate')!;
  assert.deepEqual([gate.col, gate.row, gate.spec.w, gate.spec.h], [DAWNKEEP_GATEHOUSE.col, DAWNKEEP_GATEHOUSE.row, 7, 2]);
  assert.equal(gate.blockedTiles.length, 0);
  assert.equal(gate.solids.length, 2);
  for (let c = 44; c <= 50; c++) for (const r of [89, 90]) assert.equal(standable(map, c, r), c === DAWNKEEP_GATE.col, `main gate (${c}, ${r})`);
  // the arch is centred on the avenue (col 47): two tiles of clear width
  assert.ok(free(46.75, 89.5) && free(48.25, 89.5) && !free(46.4, 89.5) && !free(48.6, 89.5));
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
  assert.ok(near(gate.depthBox.minX, 43.85) && near(gate.depthBox.minY, 89.33) && near(gate.depthBox.maxX, 50.41) && near(gate.depthBox.maxY, 90.67), JSON.stringify(gate.depthBox));
  // straight through: arrival -> gate -> portal tile -> apron
  for (let r = DAWNKEEP_ARRIVAL.row; r <= 93; r++) assert.ok(standable(map, 47, r), `(47, ${r})`);

  const castleGate = map.objects.find((o) => o.type === 'dk2_castle_gate')!;
  assert.deepEqual([castleGate.col, castleGate.row, castleGate.spec.w, castleGate.spec.h], [DAWNKEEP_CASTLE_GATEHOUSE.col, DAWNKEEP_CASTLE_GATEHOUSE.row, 2, 7]);
  for (let r = 18; r <= 24; r++) for (const c of [31, 32]) assert.equal(standable(map, c, r), r === DAWNKEEP_CASTLE_GATE.row, `castle gate (${c}, ${r})`);
  assert.ok(free(31.5, 20.75) && free(31.5, 22.25));
  // it is its own art running along y - not a flip of the town gate
  assert.equal(castleGate.resolved.flip, false);
  assert.notEqual(environmentAsset('dk2_castle_gate')!.texture.path, environmentAsset('dk2_gate')!.texture.path);
});

test('town layout: blocks between streets; a building as drawn fronts the street along rows (door +x), a mirrored one the street along cols (door +y) with its own art; doors reachable; neighbours never touch', () => {
  const onStreet = (c: number, r: number): boolean => DAWNKEEP.paths.some((p) => p.surface !== 'plaza' && inRect(p, c, r));
  const lots: { minX: number; minY: number; maxX: number; maxY: number; type: string }[] = [];
  let mirrored = 0;
  for (const b of DAWNKEEP_TOWN_BUILDINGS) {
    const o = map.objects.find((x) => x.col === b.col && x.row === b.row && x.type === b.type)!;
    const { w, h } = o.spec;
    const blockOf = TOWN_BLOCKS.find((t) => inRect(t, b.col, b.row))!;
    assert.ok(blockOf && b.col + w <= blockOf.col + blockOf.w && b.row + h <= blockOf.row + blockOf.h, `${b.type} at (${b.col}, ${b.row}) stands inside its block`);
    for (let r = b.row; r < b.row + h; r++) for (let c = b.col; c < b.col + w; c++) assert.ok(!onStreet(c, r), `${b.type}: not on a street`);
    if (b.mirror) {
      mirrored++;
      assert.equal(b.row + h, blockOf.row + blockOf.h, `${b.type} (mirrored) is flush with the street along cols`);
      const door = { col: b.col + Math.floor(w / 2), row: b.row + h };
      assert.ok(onStreet(door.col, door.row) && reached[door.row][door.col], `${b.type}: its +y door opens onto a reachable street`);
    } else {
      assert.equal(b.col + w, blockOf.col + blockOf.w, `${b.type} is flush with the street along rows`);
      const door = { col: b.col + w, row: b.row + Math.floor(h / 2) };
      assert.ok(onStreet(door.col, door.row) && reached[door.row][door.col], `${b.type}: its +x door opens onto a reachable street`);
    }
    // orientation art: a mirrored building draws its dedicated other-direction texture unflipped (same light); only
    // the roofless stone ruin, which has no second art, is a plain flip
    const expected = b.mirror ? (b.type === 'dk2_ruin_stone' ? [true, 'default'] : [false, 'sw']) : [false, 'default'];
    assert.deepEqual([o.resolved.flip, o.resolved.variant], expected, `${b.type} ${b.mirror ? 'mirrored' : ''}`);
    lots.push({ ...o.box, type: b.type });
  }
  // one free tile between neighbours: no two lots touch
  for (let i = 0; i < lots.length; i++) {
    for (let j = i + 1; j < lots.length; j++) {
      const a = lots[i];
      const b = lots[j];
      const apart = a.maxX + 1 <= b.minX || b.maxX + 1 <= a.minX || a.maxY + 1 <= b.minY || b.maxY + 1 <= a.minY;
      assert.ok(apart, `${a.type} and ${b.type} have ground between them`);
    }
  }
  // both orientations are used throughout: a quarter or more of the town is mirrored, and most types appear both ways
  assert.ok(mirrored / DAWNKEEP_TOWN_BUILDINGS.length >= 0.25, `${mirrored} of ${DAWNKEEP_TOWN_BUILDINGS.length} mirrored`);
  const both = new Set(DAWNKEEP_TOWN_BUILDINGS.filter((b) => b.mirror).map((b) => b.type));
  assert.ok([...both].filter((t) => DAWNKEEP_TOWN_BUILDINGS.some((b) => b.type === t && !b.mirror)).length >= 6, 'types placed in both orientations');
  assert.equal(DAWNKEEP_BUILDINGS.mirrored, mirrored + DAWNKEEP_CASTLE_BUILDINGS.filter((b) => b.mirror).length);
  // walls: the pieces along y are the same asset mirrored, drawn with their own y-direction art
  const walls = map.objects.filter((o) => o.type === 'dk2_wall' || o.type === 'dk2_wall_broken');
  assert.ok(walls.filter((o) => o.placement.mirror).length >= 50 && walls.filter((o) => !o.placement.mirror).length >= 50);
  for (const o of walls) assert.deepEqual([o.spec.w, o.spec.h, o.resolved.flip, o.resolved.variant], o.placement.mirror ? [2, 3, false, 'sw'] : [3, 2, false, 'default']);
  // props and trees are plain mirrors of one texture
  const flipped = map.objects.filter((o) => o.resolved.flip);
  assert.ok(flipped.length >= 100 && flipped.every((o) => /tree|fir|oak|rock|fence|grave|stall|cart|rubble|statue|barricade|ruin_stone/.test(o.type)), `${flipped.length} flipped props`);
});

test('Dawnkeep art: generated sprites from 48 px props to 512 x 512 buildings, on disk at their stated size, hard-edged, loaded with the map once per file', () => {
  const used = [...new Set(DAWNKEEP.objects.map((o) => o.type))];
  const sizes = new Set<string>();
  for (const id of used) {
    const def = environmentAsset(id)!;
    const textures = [def.texture, ...Object.values(def.variants ?? {}).map((v) => v.texture)];
    for (const t of textures) {
      assert.ok(t.path.startsWith('assets/environment/dawnkeep_v2/'), t.path);
      const png = readPng(path.join(process.cwd(), 'public', t.path));
      assert.deepEqual([png.width, png.height], [t.width, t.height], t.path);
      assert.ok(png.width >= 32 && png.height >= 32 && png.width <= 512 && png.height <= 512, t.path);
      sizes.add(`${png.width}x${png.height}`);
      let opaque = 0;
      let soft = 0;
      for (let i = 3; i < png.data.length; i += 4) {
        if (png.data[i] === 255) opaque++;
        else if (png.data[i] !== 0) soft++;
      }
      assert.equal(soft, 0, `${t.path}: alpha is 0 or 255 (crisp edges)`);
      assert.ok(opaque > 60, `${t.path}: not empty`);
      assert.equal(png.data[3], 0, `${t.path}: transparent background`);
    }
    assert.ok(def.anchor.x > 0 && def.anchor.x < def.texture.width && def.anchor.y > 0 && def.anchor.y < def.texture.height, `${id}: anchor inside its image`);
    // drawn 1:1 - never scaled to fit a slot
    assert.equal(def.display, undefined, id);
  }
  assert.ok(sizes.has('512x512') && sizes.has('448x512') && sizes.has('48x48') && sizes.has('64x64'), [...sizes].join(' '));
  for (const o of DAWNKEEP.objects) assert.ok(o.scale === undefined && o.offsetX === undefined && o.offsetY === undefined);
  const keys = MAP_REGISTRY.dawnkeep.assets.map((a) => a.key);
  assert.equal(new Set(keys).size, keys.length, 'each file once');
  for (const o of map.objects) assert.ok(keys.includes(`env_${o.type}${o.resolved.variant === 'sw' ? '@sw' : ''}`), `${o.type} is loaded with the map`);
  // a flipped prop needs no second texture; a building's other direction is its own file
  assert.ok(keys.includes('env_dk2_inn') && keys.includes('env_dk2_inn@sw') && keys.includes('env_dk2_wall@sw'));
  assert.ok(keys.includes('env_dk2_fence_a') && !keys.some((k) => k.startsWith('env_dk2_fence_a@')));
  assert.ok(!keys.some((k) => k.startsWith('art_') || k.startsWith('obj_')), 'none of the old Dawnkeep sprites or mockups is loaded');
  assert.ok(!MAP_REGISTRY[ASHEN_CROSSROADS.id].assets.some((a) => a.key.startsWith('env_dk2_')), 'Ashen does not load Dawnkeep');
  // provenance: the generation log and the untouched source images are kept beside the game
  assert.ok(fs.existsSync('art-source/environment/dawnkeep_v2/jobs.tsv') && fs.existsSync('art-source/environment/dawnkeep_v2/assets.config.mjs'));
  for (const id of used) assert.ok(fs.readFileSync(`art-source/environment/dawnkeep_v2/final/${id}.png`).equals(fs.readFileSync(path.join('public', environmentAsset(id)!.texture.path))), `${id}: shipped pixels = generated pixels`);
});

test('warps: Ashen -> Dawnkeep arrival; Dawnkeep -> back to the road below the Ashen gate; the start map follows', () => {
  const to = PORTALS.dawnkeep_gate.destination;
  assert.deepEqual(to, { mapId: 'dawnkeep', ...DAWNKEEP_ARRIVAL });
  const back = PORTALS.dawnkeep_exit;
  assert.equal(back.mapId, 'dawnkeep');
  assert.ok(reached[back.tile.row][back.tile.col], 'the way back stands on the apron');
  const ashen = new MapLayout(ASHEN_CROSSROADS);
  assert.equal(back.destination.mapId, ASHEN_CROSSROADS.id);
  assert.ok(standable(ashen, back.destination.col, back.destination.row), 'lands on walkable ground in Ashen');
  assert.ok(!map.isTileBlocked(tileCentre(back.tile).x | 0, tileCentre(back.tile).y | 0));
  withoutStorage(() => {
    const c = newCharacter('Alpha');
    assert.equal(PortalService.state(c, 'dawnkeep_exit'), 'ENTERED', 'always open, no arrow');
    assert.equal(PortalService.unlock(c, 'dawnkeep_exit'), false);
  });
  assert.equal(startMapId({ mapId: 'dawnkeep' }), 'dawnkeep');
  assert.equal(startMapId({ savedLocation: { mapId: 'dawnkeep' } }), 'dawnkeep', 'a save made in Dawnkeep loads there');
  assert.equal(startMapId({ savedLocation: { mapId: 'nowhere' } }), DEFAULT_MAP_ID);
  assert.equal(startMapId({}), DEFAULT_MAP_ID);
});

test('portal positions: Ashen (14, 3), Dawnkeep (47, 91); both walkable; (46, 91) and (48, 91) blocked for walking and paths', () => {
  const ashen = new MapLayout(ASHEN_CROSSROADS);
  assert.deepEqual(PORTALS.dawnkeep_gate.tile, { col: 14, row: 3 });
  assert.deepEqual(PORTALS.dawnkeep_exit.tile, { col: 47, row: 91 });
  assert.ok(standable(ashen, 14, 3), 'the Ashen portal tile');
  assert.ok(standable(map, 47, 91) && reached[91][47], 'the Dawnkeep portal tile');
  for (const [c, r] of [
    [46, 91],
    [48, 91],
  ]) {
    assert.ok(map.isTileBlocked(c, r), `(${c}, ${r}) blocked`);
    assert.ok(!standable(map, c, r));
    assert.ok(!reached[r][c], 'never on a path');
  }
  // the blocked tiles are invisible: no prop stands there
  assert.ok(!DAWNKEEP.objects.some((o) => o.row === 91 && (o.col === 46 || o.col === 48)));
  // out of the gate the only way to the apron is over the portal tile
  const withoutPortalTile = new MapLayout({ ...DAWNKEEP, blocked: [...(DAWNKEEP.blocked ?? []), { col: 47, row: 91 }] });
  const r2 = reachable(withoutPortalTile, DAWNKEEP_ARRIVAL);
  assert.ok(!r2[93][47], 'the apron is reached only through (47, 91)');
});

test('warp destinations: both arrivals on safe ground, out of the other portal\'s reach; no warping straight back', () => {
  const ashen = new MapLayout(ASHEN_CROSSROADS);
  const back = PORTALS.dawnkeep_exit.destination;
  assert.deepEqual(back, { mapId: ASHEN_CROSSROADS.id, col: 14, row: 5 });
  assert.ok(standable(ashen, back.col, back.row));
  const dist = (a: { col: number; row: number }, b: { col: number; row: number }) => Math.hypot(a.col - b.col, a.row - b.row);
  assert.ok(dist(back, PORTALS.dawnkeep_gate.tile) > WARP_GUARD.reach, 'arriving in Ashen does not stand in its portal');
  assert.ok(dist(DAWNKEEP_ARRIVAL, PORTALS.dawnkeep_exit.tile) > WARP_GUARD.reach, 'arriving in Dawnkeep does not stand in its portal');
  // the guard: shut for a moment after an arrival; inside a portal's reach until the player stepped out once
  const g = arrivalGuard(1000, 5);
  assert.equal(warpAllowed(g, 1500), false);
  assert.equal(warpAllowed(g, 1000 + WARP_GUARD.ms), true);
  const near = arrivalGuard(0, 0.5);
  assert.equal(warpAllowed(near, 10_000), false, 'still on the portal');
  const left = updateWarpGuard(updateWarpGuard(near, 1.2), 2.5);
  assert.equal(warpAllowed(left, 10_000), true, 'stepped out of its reach once');
  assert.equal(warpAllowed(null, 0), true);
});

test('step-on warp: walking onto an open portal warps at once - not during Auto Play, not right after arriving, not twice', () => {
  const base = { wasOn: false, isOn: true, autoPlay: false, state: 'UNLOCKED' as const, allowed: true };
  assert.equal(stepWarps(base), true, 'walked onto it');
  assert.equal(stepWarps({ ...base, state: 'ENTERED' }), true, 'again later');
  assert.equal(stepWarps({ ...base, autoPlay: true }), false, 'Auto Play / Auto Combat running: no warp');
  assert.equal(stepWarps({ ...base, wasOn: true }), false, 'standing on it (e.g. after Auto Play stopped): step off and on again');
  assert.equal(stepWarps({ ...base, state: 'LOCKED' }), false, 'a locked (hidden) portal');
  assert.equal(stepWarps({ ...base, allowed: false }), false, 'the arrival guard');
  assert.equal(stepWarps({ ...base, isOn: false }), false);
  const exit = { col: 47, row: 91 };
  assert.ok(onPortalTile(portalVisualCentre(exit), exit) && onPortalTile({ x: 47.5, y: 91.5 }, exit), 'its tile centre, where it is drawn');
  assert.ok(!onPortalTile({ x: 47.5, y: 92.5 }, exit) && !onPortalTile({ x: 47.5, y: 90.2 }, exit), 'not from a tile away');
  const game = fs.readFileSync(path.join(process.cwd(), 'src/scenes/GameScene.ts'), 'utf8');
  assert.ok(game.includes('autoPlay: AutoPlayService.isOn(this.character)'), 'GameScene asks Auto Play');
  assert.ok(game.includes('this.combat.moveTo(clickedPortal.position);'), 'a click on a portal only walks onto it');
  assert.ok(!game.includes('portalInteraction'), 'no click-to-use interaction left');
});

test('arrivals: the destination tile, 15 px to the right on screen, on safe ground and off every portal tile (both ways)', () => {
  const ashen = new MapLayout(ASHEN_CROSSROADS);
  const a = arrivalPoint({ col: 10, row: 10 });
  const dx = a.x - 10.5;
  const dy = a.y - 10.5;
  assert.ok(Math.abs((dx - dy) * 32 - ARRIVAL_OFFSET_PX) < 1e-9 && Math.abs((dx + dy) * 16) < 1e-9, '+15 px on screen x, 0 on y');
  assert.equal(ARRIVAL_OFFSET_PX, 15);
  const free = (m: MapLayout, p: { x: number; y: number }) => m.isAreaFree({ minX: p.x - PLAYER_RADIUS, minY: p.y - PLAYER_RADIUS, maxX: p.x + PLAYER_RADIUS, maxY: p.y + PLAYER_RADIUS });
  const intoDawnkeep = arrivalPoint(PORTALS.dawnkeep_gate.destination);
  const intoAshen = arrivalPoint(PORTALS.dawnkeep_exit.destination);
  assert.ok(free(map, intoDawnkeep), 'Dawnkeep arrival');
  assert.ok(free(ashen, intoAshen), 'Ashen arrival');
  assert.ok(!onPortalTile(intoDawnkeep, PORTALS.dawnkeep_exit.tile) && !onPortalTile(intoAshen, PORTALS.dawnkeep_gate.tile), 'never lands on a portal');
  // both stand across a road that runs along the rows: the SE facing of the Golden Warp Portal (12-frame loop, 64 x 128 cells)
  const sheet = readPng(path.join(process.cwd(), 'public', PORTAL_ART.SE.url));
  assert.deepEqual([sheet.width, sheet.height, PORTAL_ART.SE.frames], [64 * 12, 128, 12]);
  assert.equal(PORTALS.dawnkeep_exit.art, PORTAL_ART.SE, 'both portals use the animation');
  assert.equal(PORTALS.dawnkeep_gate.art, PORTAL_ART.SE);
});

test('portal visuals: every portal stands with its base on its tile centre (SE and SW, mirrored too); the trigger is centred there', () => {
  const ashen = new MapLayout(ASHEN_CROSSROADS);
  for (const p of Object.values(PORTALS)) {
    assert.deepEqual(portalVisualCentre(p.tile), tileCentre(p.tile), `${p.id}: no screen offset`);
    const m = p.mapId === 'dawnkeep' ? map : ashen;
    if (m.definition.id === p.mapId) assert.ok(standable(m, p.tile.col, p.tile.row), `${p.id}: its tile stays walkable`);
    // the activation tile: its centre and all of it triggers; the neighbouring tiles' centres do not
    assert.ok(onPortalTile(tileCentre(p.tile), p.tile));
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok(!onPortalTile({ x: p.tile.col + dc + 0.5, y: p.tile.row + dr + 0.5 }, p.tile), `${p.id}: not from the next tile`);
  }
  // the art's ground anchor is the centre of the gate's base, the same pixel in both facings (SW = SE mirrored)
  assert.deepEqual(PORTAL_ART.SE.anchor, { x: 30, y: 118 });
  assert.deepEqual(PORTAL_ART.SW.anchor, { x: PORTAL_ART.SE.width - 1 - 30, y: 118 });
  for (const facing of ['SE', 'SW'] as const) {
    const art = PORTAL_ART[facing];
    const sheet = readPng(path.join(process.cwd(), 'public', art.url));
    // the base: the lowest opaque rows of frame 1 - the anchor lies inside its horizontal span, just above its bottom
    let bottom = -1;
    let left = 64;
    let right = -1;
    for (let y = 110; y < 128; y++) for (let x = 0; x < 64; x++) if (sheet.data[(y * sheet.width + x) * 4 + 3]) {
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    assert.ok(art.anchor.x > left && art.anchor.x < right && Math.abs((left + right) / 2 - art.anchor.x) <= 3, `${facing}: anchor x ${art.anchor.x} centred on the base (${left}-${right})`);
    assert.ok(bottom - art.anchor.y >= 0 && bottom - art.anchor.y <= 4, `${facing}: anchor on the base (bottom row ${bottom})`);
  }
  const entity = fs.readFileSync(path.join(process.cwd(), 'src/world/PortalEntity.ts'), 'utf8');
  assert.ok(entity.includes('const c = portalVisualCentre(definition.tile);') && entity.includes('const c = portalVisualCentre(tile);'), 'the game and the Map Editor (place) put it on the same spot');
  assert.ok(entity.includes('.setOrigin(portalOriginX(definition), art.anchor.y / art.height)'), 'its own ground anchor on that spot');
});

test('skill name box: centred above the head, above the name / bars, whole pixels; shown briefly then fades; fired when a skill goes off', () => {
  const L = skillNameBoxLayout(400.4, 300, 51);
  assert.equal(L.width, 51 + SKILL_NAME_BOX.padX * 2);
  assert.ok(Math.abs(L.x + L.width / 2 - 400.4) <= 1, 'centred');
  assert.ok(L.y + L.height <= 300 - 54, 'above the head (the name and bars are under the feet)');
  for (const v of Object.values(L)) assert.ok(Number.isInteger(v));
  assert.equal(skillNameBoxAlpha(0), 1);
  assert.equal(skillNameBoxAlpha(SKILL_NAME_BOX.showMs - 1), 1);
  assert.ok(skillNameBoxAlpha(SKILL_NAME_BOX.showMs + SKILL_NAME_BOX.fadeMs / 2) > 0 && skillNameBoxAlpha(SKILL_NAME_BOX.showMs + SKILL_NAME_BOX.fadeMs / 2) < 1);
  assert.equal(skillNameBoxAlpha(SKILL_NAME_BOX.showMs + SKILL_NAME_BOX.fadeMs), 0);
  const game = fs.readFileSync(path.join(process.cwd(), 'src/scenes/GameScene.ts'), 'utf8');
  const activate = game.slice(game.indexOf('private activateSkill('), game.indexOf('private castSelfSkill('));
  assert.ok(activate.includes('this.skillNameBox?.show(labels.skillName(id));'), 'when the skill really goes off (SP paid), both kinds');
  initLanguage(null);
  setLanguage('th');
  const th = translate('skills.drifter_lv1.name');
  setLanguage('en');
  const en = translate('skills.drifter_lv1.name');
  setLanguage('th');
  assert.ok(th && en && !th.startsWith('skills.') && !en.startsWith('skills.'), `names in both languages: ${th} / ${en}`);
});

test('building scale: judged by the door - render-scaled to about 1.15x the 54-px player; footprints and anchors fitted to the scaled art', () => {
  const PLAYER_HEIGHT = 54;
  for (const id of ['dk_ruin_burned', 'dk_ruin_cottage', 'dk_house_intact', 'dk_keep', 'dk_church'] as const) {
    const a = DAWNKEEP_ART[id];
    const png = readPng(path.join(process.cwd(), 'public', DAWNKEEP_ART_BASE, a.file));
    let top = png.height;
    let bottom = -1;
    let left = png.width;
    let right = -1;
    for (let y = 0; y < png.height; y++) {
      for (let x = 0; x < png.width; x++) {
        if (png.data[(y * png.width + x) * 4 + 3] <= 20) continue;
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
    const k = (a as { scale?: number }).scale ?? 1;
    assert.ok(k <= 1, `${id}: only ever drawn smaller than its file`);
    assert.ok((bottom - top + 1) * k >= 4 * PLAYER_HEIGHT, `${id}: ${Math.round((bottom - top + 1) * k)} px tall on screen - far bigger than the 54-px player`);
    const door = (a as { door?: number }).door!;
    const ratio = (door * k) / PLAYER_HEIGHT;
    if (id === 'dk_church' || id === 'dk_ruin_burned') assert.ok(ratio >= 0.9 && ratio <= 1.25, `${id}: door ${ratio.toFixed(2)}x (canvas-limited)`);
    else assert.ok(ratio >= 1.1 && ratio <= 1.2, `${id}: door ${Math.round(door * k)} px on screen = ${ratio.toFixed(2)}x the player (target ~1.15x)`);
    const { w, h } = MAP_OBJECTS[id];
    const diamond = (w + h) * 32;
    if (id === 'dk_ruin_cottage') {
      // grounded on its plot (the raised yard block was trimmed off): the art's lowest pixel is the house's front corner
      // on the ground, inside the footprint
      const g = MAP_OBJECTS[id].ground!.walls;
      const frontY = a.anchorY + ((g.x + g.w - w / 2 + (g.y + g.h - h / 2)) * 16) / k;
      assert.ok(Math.abs(frontY - bottom) <= 4, `${id}: its walls' front corner (${Math.round(frontY)}) is where the art ends (${bottom})`);
      assert.ok((right - left + 1) * k <= diamond, `${id}: inside its plot`);
      continue;
    }
    assert.ok(Math.abs((right - left + 1) * k - diamond) <= 0.1 * diamond + 16, `${id}: footprint ${w} x ${h} (${diamond} px) fits its ${Math.round((right - left + 1) * k)}-px-wide scaled art`);
    assert.ok(Math.abs(a.anchorY + ((w + h) * 8) / k - bottom) <= 4, `${id}: the anchor is the footprint centre (its lowest corner meets the scaled art's lowest pixel)`);
  }
  // the sprites are redrawn at native density, never stretched: no 2 x 2 duplicated-pixel pattern over a whole house
  const png = readPng(path.join(process.cwd(), 'public', DAWNKEEP_ART_BASE, DAWNKEEP_ART.dk_house_intact.file));
  let same = 0;
  let pairs = 0;
  for (let y = 60; y < 300; y += 2) {
    for (let x = 40; x < 280; x += 2) {
      const i = (y * png.width + x) * 4;
      const j = i + 4;
      if (png.data[i + 3] < 200 || png.data[j + 3] < 200) continue;
      pairs++;
      if (png.data[i] === png.data[j] && png.data[i + 1] === png.data[j + 1] && png.data[i + 2] === png.data[j + 2]) same++;
    }
  }
  assert.ok(same / pairs < 0.9, 'single-pixel detail, not an enlarged copy');
});
