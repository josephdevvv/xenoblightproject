import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { Point, TileCoord } from '../src/core/types';
import { MAX_REPLANS, PathFollower, SAME_GOAL_TILES, STUCK_MS } from '../src/player/PathFollower';
import { PlayerMovement } from '../src/player/PlayerMovement';
import { MapLayout } from '../src/world/MapLayout';
import { ASHEN_CROSSROADS } from '../src/world/maps/AshenCrossroads';
import { ASHEN_FOREST1 } from '../src/world/maps/AshenForest1';
import { DAWNKEEP } from '../src/world/maps/Dawnkeep';
import { withSavedObjects } from '../src/world/maps/SavedMapObjects';
import type { MapDefinition } from '../src/world/MapData';
import { AVOID_MS, AvoidedTiles, AvoidingGrid } from '../src/world/navigation/AvoidedTiles';
import { TileOccupancy, WalkerCollision } from '../src/world/navigation/Occupancy';
import { Pathfinder, type NavigationGrid } from '../src/world/navigation/Pathfinder';
import type { TileBox } from '../src/world/structures/StructureLayer';
import { onPortalTile, portalsOnMap, tileCentre } from '../src/world/Portals';

/** The player's movement settings (PlayerController.PLAYER_MOVEMENT - Phaser cannot load in node). */
const SPEED = 3.6;
const R = 0.22;
const FRAME = 1000 / 60;
const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const box = (p: Point, r = R): TileBox => ({ minX: p.x - r, minY: p.y - r, maxX: p.x + r, maxY: p.y + r });
const overlap = (a: TileBox, b: TileBox): boolean => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

/** An open field: `walls` are blocked tiles, `posts` thin collision boxes (an object's ground collision). */
function field(cols: number, rows: number, walls: TileCoord[] = [], posts: TileBox[] = []): NavigationGrid & { revision: number } {
  const blocked = new Set(walls.map((w) => w.row * cols + w.col));
  const walkable = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < cols && y < rows && !blocked.has(Math.floor(y) * cols + Math.floor(x));
  return {
    cols,
    rows,
    revision: 0,
    isInside: (c, r) => c >= 0 && r >= 0 && c < cols && r < rows,
    isAreaFree: (b) => walkable(b.minX, b.minY) && walkable(b.maxX, b.minY) && walkable(b.minX, b.maxY) && walkable(b.maxX, b.maxY) && !posts.some((p) => overlap(b, p)),
  };
}

/** A walker wired exactly as PlayerController wires it: real collision for moving, plus avoided tiles for planning. */
function walker(start: Point, grid: NavigationGrid, occupancy = new TileOccupancy(grid.cols), movementGrid: NavigationGrid = grid) {
  let movement!: PlayerMovement;
  const self = (): TileBox => box(movement.position);
  const collision = new WalkerCollision(grid, occupancy, self);
  const moving = movementGrid === grid ? collision : new WalkerCollision(movementGrid, occupancy, self);
  movement = new PlayerMovement(start, moving, { speed: SPEED, radius: R });
  const avoided = new AvoidedTiles(grid.cols);
  const planning = new AvoidingGrid(collision, avoided, self);
  const pathfinder = new Pathfinder(planning, { radius: R });
  const follower = new PathFollower(movement, pathfinder, planning, SPEED, planning);
  return { movement, pathfinder, follower, avoided, planning };
}

/** Walks until the path ends (or `maxMs`); returns the time taken and whether it ever stood still for 3 s on a path. */
function walk(w: ReturnType<typeof walker>, maxMs = 120_000, each?: (ms: number) => void): { ms: number; stalled: boolean } {
  let ms = 0;
  let anchor = { ...w.movement.position };
  let still = 0;
  while (w.follower.hasPath() && ms < maxMs) {
    each?.(ms);
    w.follower.update(FRAME);
    ms += FRAME;
    if (Math.hypot(w.movement.position.x - anchor.x, w.movement.position.y - anchor.y) > 0.1) {
      anchor = { ...w.movement.position };
      still = 0;
    } else if ((still += FRAME) > 3000) return { ms, stalled: true };
  }
  return { ms, stalled: false };
}

const layouts = new Map<string, MapLayout>();
function layoutOf(def: MapDefinition): MapLayout {
  if (!layouts.has(def.id)) layouts.set(def.id, new MapLayout(withSavedObjects(def)));
  return layouts.get(def.id)!;
}

test('root cause 1: a straight line is swept - a thin object piece between two samples is never on an accepted line', () => {
  // Dawnkeep: this line passes a piece of object collision narrower than the old 0.1-tile sample step
  const layout = layoutOf(DAWNKEEP);
  const pf = new Pathfinder(layout, { radius: R });
  const a = { x: 44.52, y: 27.7 };
  const b = { x: 49.5, y: 29.5 };
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.ceil(d / 0.1);
  const pointsFree = Array.from({ length: steps + 1 }, (_, i) => i / steps).every((t) => layout.isAreaFree(box({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })));
  assert.ok(pointsFree, 'every 0.1-tile sample point is free (what the old check looked at)');
  const fine = Array.from({ length: 2001 }, (_, i) => i / 2000).some((t) => !layout.isAreaFree(box({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })));
  assert.ok(fine, 'yet the walker would touch a piece between them');
  assert.equal(pf.clearLine(a, b), false, 'the swept line check sees it');
  // a synthetic post 0.04 tiles wide, right between two sample points
  const g = field(10, 3, [], [{ minX: 4.53, minY: 1.4, maxX: 4.57, maxY: 1.6 }]);
  const p = new Pathfinder(g, { radius: R });
  assert.equal(p.clearLine({ x: 1.5, y: 1.5 }, { x: 8.5, y: 1.5 }), false);
  assert.equal(p.clearLine({ x: 1.5, y: 1.5 }, { x: 4.2, y: 1.5 }), true, 'short of it: clear');
  // walking along a wall flush with it is still fine (the swept box adds nothing sideways)
  const wall = field(10, 3, [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }, { col: 3, row: 0 }, { col: 4, row: 0 }, { col: 5, row: 0 }]);
  assert.equal(new Pathfinder(wall, { radius: R }).clearLine({ x: 0.5, y: 1 + R + 1e-6 }, { x: 5.5, y: 1 + R + 1e-6 }), true);
});

test('root cause 2: the search starts where the walker stands - a blocked tile centre under it is no dead end', () => {
  // a post on the centre of the walker's own tile: the walker stands beside it
  const g = field(12, 12, [], [{ minX: 5.4, minY: 5.4, maxX: 5.6, maxY: 5.6 }]);
  const pf = new Pathfinder(g, { radius: R });
  const start = { x: 5.1, y: 5.1 };
  assert.ok(g.isAreaFree(box(start)) && !pf.standable(5, 5), 'standing free, the tile centre blocked');
  const path = pf.findPath(start, { x: 10.5, y: 10.5 });
  assert.ok(path && path.length, 'a way is found');
  // the real maps: walks from such spots (once dead ends) now reach their goal
  for (const [def, s, goal] of [[DAWNKEEP, { x: 64.97, y: 49.98 }, { x: 55.5, y: 23.5 }], [DAWNKEEP, { x: 15.12, y: 35.03 }, { x: 53.5, y: 30.5 }]] as const) {
    const layout = layoutOf(def);
    assert.ok(!new Pathfinder(layout, { radius: R }).standable(Math.floor(s.x), Math.floor(s.y)), 'start tile centre blocked');
    const w = walker(s, layout);
    assert.ok(w.follower.moveTo(goal), `${def.id}: a way from ${s.x},${s.y}`);
    const r = walk(w);
    assert.ok(!r.stalled && Math.hypot(w.movement.position.x - goal.x, w.movement.position.y - goal.y) < 0.15, `${def.id}: arrived`);
  }
});

test('the walk that used to stop flush against a post now goes all the way (Dawnkeep)', () => {
  const layout = layoutOf(DAWNKEEP);
  for (const [s, goal] of [[{ x: 44.52, y: 27.7 }, { x: 67.5, y: 40.5 }], [{ x: 88.22, y: 16.43 }, { x: 48.5, y: 44.5 }]] as const) {
    const w = walker(s, layout);
    assert.ok(w.follower.moveTo(goal));
    const r = walk(w);
    assert.ok(!r.stalled, 'never stood still on its path');
    assert.ok(Math.hypot(w.movement.position.x - goal.x, w.movement.position.y - goal.y) < 0.15, `arrived at ${goal.x},${goal.y}`);
    assert.equal(w.follower.replanCount, 0, 'no re-plan needed: the planned lines are really walkable');
  }
});

test('an unreachable manual destination: the walk ends on the reachable tile nearest to it; other walks fail as before', () => {
  // a walled-in room: its inside cannot be reached
  const walls: TileCoord[] = [];
  for (let c = 10; c <= 14; c++) walls.push({ col: c, row: 10 }, { col: c, row: 14 });
  for (let r = 11; r <= 13; r++) walls.push({ col: 10, row: r }, { col: 14, row: r });
  const g = field(20, 20, walls);
  const pf = new Pathfinder(g, { radius: R });
  const inside = { x: 12.5, y: 12.5 };
  assert.equal(pf.findPath({ x: 2.5, y: 12.5 }, inside), null, 'strict (combat, Navigate, Auto Play): no way');
  const near = pf.findPath({ x: 2.5, y: 12.5 }, inside, { nearest: true })!;
  const end = near[near.length - 1]!;
  assert.deepEqual([end.x, end.y], [9.5, 12.5], 'next to the wall, as close as it gets');
  // already as close as it gets: nothing to walk
  assert.equal(pf.findPath({ x: 9.5, y: 12.5 }, inside, { nearest: true }), null);
  // the walker goes there and stops calmly
  const w = walker({ x: 2.5, y: 12.5 }, g);
  assert.ok(w.follower.moveTo(inside, { nearest: true }));
  const r = walk(w);
  assert.ok(!r.stalled && Math.hypot(w.movement.position.x - 9.5, w.movement.position.y - 12.5) < 0.05);
  // Dawnkeep: a click outside the city wall from inside the walls ends at the wall (no detour forever, no stall)
  const layout = layoutOf(DAWNKEEP);
  const dk = walker({ x: 8.09, y: 64.42 }, layout);
  assert.equal(new Pathfinder(layout, { radius: R }).findPath(dk.movement.position, { x: 6.5, y: 91.5 }), null);
  assert.ok(dk.follower.moveTo({ x: 6.5, y: 91.5 }, { nearest: true }));
  assert.equal(walk(dk).stalled, false);
  assert.ok(Math.hypot(dk.movement.position.x - 6.5, dk.movement.position.y - 91.5) < Math.hypot(8.09 - 6.5, 64.42 - 91.5));
});

test('no diagonal step through a blocked corner; diagonal steps follow their line; the speed is unchanged', () => {
  // two blocked tiles touching at a corner: the gap between them is closed for a diagonal step
  const g = field(10, 10, [{ col: 5, row: 4 }, { col: 4, row: 5 }]);
  const m = new PlayerMovement({ x: 4.5 - 0.5 + R + 0.01, y: 4.5 - 0.5 + R + 0.01 }, g, { speed: SPEED, radius: R });
  for (let i = 0; i < 120; i++) m.step({ x: Math.SQRT1_2, y: Math.SQRT1_2 }, 1 / 60);
  assert.ok(!(m.position.x > 5 && m.position.y > 5), `never through the corner (${m.position.x.toFixed(2)}, ${m.position.y.toFixed(2)})`);
  const pf = new Pathfinder(g, { radius: R });
  assert.equal(pf.clearLine({ x: 4.5, y: 4.5 }, { x: 5.5, y: 5.5 }), false);
  // open ground: 3.6 tiles per second straight and diagonally, exactly on the line
  for (const dir of [{ x: 1, y: 0 }, { x: Math.SQRT1_2, y: Math.SQRT1_2 }]) {
    const open = new PlayerMovement({ x: 1.5, y: 1.5 }, field(20, 20), { speed: SPEED, radius: R });
    for (let i = 0; i < 60; i++) open.step(dir, 1 / 60);
    assert.ok(Math.abs(Math.hypot(open.position.x - 1.5, open.position.y - 1.5) - SPEED) < 1e-9, 'one second, 3.6 tiles');
    assert.ok(Math.abs((open.position.y - 1.5) * dir.x - (open.position.x - 1.5) * dir.y) < 1e-9, 'on the line');
  }
});

test('stuck by real progress: something the plan did not know about is walked around, not pushed against', () => {
  // the planner sees open ground; the ground really has a wall across the straight way (a hidden obstacle)
  const hidden: TileCoord[] = [{ col: 6, row: 3 }, { col: 6, row: 4 }, { col: 6, row: 5 }, { col: 6, row: 6 }];
  const w = walker({ x: 2.5, y: 4.5 }, field(12, 10), undefined, field(12, 10, hidden));
  assert.ok(w.follower.moveTo({ x: 10.5, y: 4.5 }));
  const r = walk(w, 60_000);
  assert.equal(r.stalled, false);
  // the walk got stuck once at the hidden wall: what is ahead was avoided, and the walk went on another way
  assert.ok(w.avoided.size > 0 || w.follower.replanCount > 0 || Math.hypot(w.movement.position.x - 10.5, w.movement.position.y - 4.5) < 0.15);
  // a dead end that no plan can solve ends within a bounded number of plans, never forever
  const boxed = walker({ x: 2.5, y: 4.5 }, field(12, 10), undefined, field(12, 10, [{ col: 4, row: 0 }, { col: 4, row: 1 }, { col: 4, row: 2 }, { col: 4, row: 3 }, { col: 4, row: 4 }, { col: 4, row: 5 }, { col: 4, row: 6 }, { col: 4, row: 7 }, { col: 4, row: 8 }, { col: 4, row: 9 }]));
  assert.ok(boxed.follower.moveTo({ x: 10.5, y: 4.5 }));
  const end = walk(boxed, 60_000);
  assert.equal(boxed.follower.hasPath(), false, 'the walk ended');
  assert.ok(end.ms < 30_000, `it gave up in ${Math.round(end.ms)} ms`);
  assert.ok(boxed.movement.position.x < 4, 'never through the wall');
});

test('combat re-plans its approach every 350 ms: being stuck still counts and the blocked way is not taken again', () => {
  const hidden: TileCoord[] = [{ col: 6, row: 2 }, { col: 6, row: 3 }, { col: 6, row: 4 }, { col: 6, row: 5 }, { col: 6, row: 6 }];
  const w = walker({ x: 2.5, y: 4.5 }, field(12, 10), undefined, field(12, 10, hidden));
  const goal = { x: 10.5, y: 4.5 };
  assert.ok(w.follower.moveTo(goal));
  let since = 0;
  const r = walk(w, 60_000, () => {
    if ((since += FRAME) >= 350) {
      since = 0;
      w.follower.moveTo({ x: goal.x + 0.2, y: goal.y }); // the combat loop: the same goal, a hair off (the target moved)
    }
  });
  assert.equal(r.stalled, false, 'never pushed against the hidden wall for good');
  assert.ok(w.avoided.size > 0, 'the tile it got stuck at was avoided');
  assert.ok(SAME_GOAL_TILES >= 1 && STUCK_MS <= 500);
});

test('monsters stepping into the way: walked around; no shaking, no endless re-planning (three maps, moving monsters)', () => {
  let seed = 99;
  const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  for (const def of [DAWNKEEP, ASHEN_CROSSROADS, ASHEN_FOREST1]) {
    const layout = layoutOf(def);
    const free = (x: number, y: number): boolean => layout.isAreaFree(box({ x, y }));
    let reached = 0;
    let fair = 0;
    for (let trial = 0; trial < 12; trial++) {
      let s: Point;
      let g: Point;
      do s = { x: rnd() * layout.cols, y: rnd() * layout.rows };
      while (!free(s.x, s.y));
      do g = { x: Math.floor(rnd() * layout.cols) + 0.5, y: Math.floor(rnd() * layout.rows) + 0.5 };
      while (!free(g.x, g.y));
      const occ = new TileOccupancy(layout.cols);
      const w = walker(s, layout, occ);
      if (!new Pathfinder(layout, { radius: R }).findPath(s, g)) continue; // not reachable at all: another test
      fair++;
      // 12 monsters along the way, each stepping to a free neighbour tile every 400 ms (never onto the walker or the goal)
      const mons: TileCoord[] = [];
      for (let k = 0; k < 12; k++) {
        const t = rnd();
        const c = Math.floor(s.x + (g.x - s.x) * t + (rnd() - 0.5) * 4);
        const r = Math.floor(s.y + (g.y - s.y) * t + (rnd() - 0.5) * 4);
        if (free(c + 0.5, r + 0.5) && Math.hypot(c + 0.5 - g.x, r + 0.5 - g.y) > 2 && Math.hypot(c + 0.5 - s.x, r + 0.5 - s.y) > 1.5) mons.push({ col: c, row: r });
      }
      occ.set(mons);
      assert.ok(w.follower.moveTo(g, { nearest: true }));
      let clock = 0;
      let maxReplans = 0;
      const res = walk(w, 200_000, () => {
        maxReplans = Math.max(maxReplans, w.follower.replanCount);
        if ((clock += FRAME) < 400) return;
        clock = 0;
        const me = { col: Math.floor(w.movement.position.x), row: Math.floor(w.movement.position.y) };
        for (const m of mons) {
          const c = m.col + Math.floor(rnd() * 3) - 1;
          const r = m.row + Math.floor(rnd() * 3) - 1;
          if (free(c + 0.5, r + 0.5) && !(c === me.col && r === me.row) && Math.hypot(c + 0.5 - g.x, r + 0.5 - g.y) > 2) {
            m.col = c;
            m.row = r;
          }
        }
        occ.set(mons);
      });
      assert.equal(res.stalled, false, `${def.id}: never stood still on a path`);
      assert.ok(maxReplans <= MAX_REPLANS, 'plans in a row stay capped');
      if (Math.hypot(w.movement.position.x - g.x, w.movement.position.y - g.y) < 0.15) reached++;
    }
    assert.ok(fair > 0 && reached >= fair - 1, `${def.id}: ${reached} of ${fair} walks through moving monsters arrived`);
  }
});

test('avoided tiles expire; a tile the walker stands on is never avoided for it', () => {
  const avoided = new AvoidedTiles(10);
  avoided.add({ col: 3, row: 3 });
  const v = avoided.version;
  const grid = field(10, 10);
  let at: Point = { x: 1.5, y: 1.5 };
  const planning = new AvoidingGrid(grid, avoided, () => box(at));
  assert.equal(planning.isAreaFree(box({ x: 3.5, y: 3.5 })), false);
  at = { x: 3.5, y: 3.5 };
  assert.equal(planning.isAreaFree(box({ x: 3.6, y: 3.5 })), true, 'standing on it: it can always step off');
  avoided.tick(AVOID_MS - 1);
  assert.ok(avoided.has(3, 3));
  avoided.tick(1);
  assert.ok(!avoided.has(3, 3) && avoided.version > v, 'gone after AVOID_MS');
});

test('static obstacles on the three maps: every walk arrives, or ends at the nearest reachable tile - never stuck', () => {
  let seed = 4242;
  const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  for (const def of [DAWNKEEP, ASHEN_CROSSROADS, ASHEN_FOREST1]) {
    const layout = layoutOf(def);
    const free = (x: number, y: number): boolean => layout.isAreaFree(box({ x, y }));
    for (let trial = 0; trial < 25; trial++) {
      let s: Point;
      let g: Point;
      do s = { x: rnd() * layout.cols, y: rnd() * layout.rows };
      while (!free(s.x, s.y));
      do g = { x: Math.floor(rnd() * layout.cols) + 0.5, y: Math.floor(rnd() * layout.rows) + 0.5 };
      while (!free(g.x, g.y));
      const w = walker(s, layout);
      const reachable = !!new Pathfinder(layout, { radius: R }).findPath(s, g);
      if (!w.follower.moveTo(g, { nearest: true })) {
        assert.equal(reachable, false, `${def.id}: a reachable goal always gets a path`);
        continue;
      }
      const r = walk(w);
      assert.equal(r.stalled, false, `${def.id}: from ${s.x.toFixed(2)},${s.y.toFixed(2)} to ${g.x},${g.y}`);
      const arrived = Math.hypot(w.movement.position.x - g.x, w.movement.position.y - g.y) < 0.15;
      assert.ok(arrived || !reachable, `${def.id}: a reachable goal is reached (${s.x.toFixed(2)},${s.y.toFixed(2)} -> ${g.x},${g.y})`);
    }
  }
});

test('portals: routes never cross one (stepping on it warps) unless the walk goes to that portal; a click may search the whole map', () => {
  const layout = layoutOf(DAWNKEEP);
  const portals = portalsOnMap('dawnkeep').map((p) => p.tile);
  assert.ok(portals.length >= 2, 'the main gate and the east gate');
  const start = { x: 41.5, y: 52.5 };
  const outside = { x: 6.5, y: 91.5 }; // the ring outside the walls: only past a portal
  // without keeping off portals, a manual click would find the long way round - out through the east gate's portal
  const open = walker(start, layout);
  const round = open.pathfinder.findPath(start, outside, { nearest: true })!;
  assert.deepEqual(round[round.length - 1], outside, 'the whole map was searched (the long way round needs more than the usual budget)');
  assert.equal(open.pathfinder.findPath(start, outside), null, 'a strict search (combat) keeps its budget');
  // the player's routes keep off the portals: the click ends inside the walls, never warping
  const w = walker(start, layout);
  w.planning.keepOff(portals);
  assert.ok(w.follower.moveTo(outside, { nearest: true }));
  let warped = false;
  const r = walk(w, 120_000, () => {
    if (portals.some((t) => onPortalTile(w.movement.position, t))) warped = true;
  });
  assert.equal(r.stalled, false);
  assert.equal(warped, false, 'never within a portal trigger');
  assert.ok(w.movement.position.y < 89, `stopped inside the walls (${w.movement.position.x.toFixed(1)}, ${w.movement.position.y.toFixed(1)})`);
  // a click on a portal itself still walks onto it
  const gate = portals[0]!;
  const toPortal = walker({ x: gate.col + 0.5, y: gate.row - 6.5 }, layout);
  toPortal.planning.keepOff(portals);
  assert.ok(toPortal.follower.moveTo(tileCentre(gate)), 'the portal is the destination');
  walk(toPortal);
  assert.ok(onPortalTile(toPortal.movement.position, gate), 'on the portal');
});

test('wiring: click-to-move ends at the nearest reachable tile; combat, Navigate and Auto Play keep strict routes', () => {
  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /const moving = this\.combat\.moveTo\(tile, \{ nearest: true \}\);/);
  assert.match(scene, /this\.combat\.moveTo\(clickedPortal\.position\);/);
  assert.match(scene, /this\.player\.keepOff\(portalsOnMap\(this\.mapId\)\.map\(\(p\) => p\.tile\)\);/, 'routes keep off this map\'s portals');
  const combat = read('src/combat/CombatSystem.ts');
  assert.match(combat, /moveTo\(point: Point, opts: \{ nearest\?: boolean \} = \{\}\): boolean \{[^]*?return this\.player\.moveTo\(point, opts\);/);
  assert.match(combat, /if \(this\.player\.moveTo\(tileCentre\(tile\)\)\) \{/, 'the approach: strict, so an unreachable target fails and Auto Play picks another');
  assert.match(combat, /this\.onUnreachable\?\.\(t\);/);
  assert.match(scene, /this\.combat\.onUnreachable = \(monster\) => this\.autoPlay\.notifyUnreachable\(monster\);/);
  assert.match(read('src/navigation/QuestNavigation.ts'), /if \(!this\.player\.moveTo\(npc\.position\)\) return 'unreachable';/);
  const player = read('src/player/PlayerController.ts');
  assert.match(player, /speed: 3\.6, \/\/ tiles per second/);
  assert.match(player, /if \(this\.held\) \{\s*this\.state = 'idle';\s*this\.syncView\(\);\s*return;\s*\}/, 'the attack animation lock still holds the walker');
  // nothing ever puts the walker anywhere to get it unstuck
  const follower = read('src/player/PathFollower.ts');
  assert.doesNotMatch(follower, /position\.(x|y)\s*=|teleport|place\(/);
});
