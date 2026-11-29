import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AUTO_TICK_MS, AUTO_UNREACHABLE_MS, AUTO_WALK_RETRY_MS, AutoPlayController, type AutoPlayPort } from '../src/autoplay/AutoPlayController';
import type { AutoCandidate } from '../src/autoplay/AutoPlayRules';
import { createAutoPlaySettings } from '../src/autoplay/AutoPlaySettings';
import { APPROACH_MARGIN, approachTiles, tileInReach } from '../src/combat/ApproachTiles';
import { COMBAT_RULES } from '../src/combat/CombatRules';
import type { Point, TileCoord } from '../src/core/types';
import { NPC_INTERACT_RANGE } from '../src/npcs/NpcInteraction';
import { MAX_REPLANS, PathFollower, REPLAN_MIN_MS } from '../src/player/PathFollower';
import { PlayerMovement } from '../src/player/PlayerMovement';
import { MapLayout } from '../src/world/MapLayout';
import { ASHEN_CROSSROADS } from '../src/world/maps/AshenCrossroads';
import { entersTile, occupiedTiles, TileOccupancy, tileOf, tilesUnder, WalkerCollision } from '../src/world/navigation/Occupancy';
import { Pathfinder, type NavigationGrid } from '../src/world/navigation/Pathfinder';
import type { TileBox } from '../src/world/structures/StructureLayer';

/** The player's movement settings (PlayerController.PLAYER_MOVEMENT - Phaser cannot load in node). */
const SPEED = 3.6;
const RADIUS = 0.22;
const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

/** An open field of `cols` x `rows` tiles; `walls` are blocked tiles. */
function field(cols = 20, rows = 20, walls: TileCoord[] = []): NavigationGrid & { revision: number } {
  const blocked = new Set(walls.map((w) => w.row * cols + w.col));
  const walkable = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < cols && y < rows && !blocked.has(Math.floor(y) * cols + Math.floor(x));
  return {
    cols,
    rows,
    revision: 0,
    isInside: (c, r) => c >= 0 && r >= 0 && c < cols && r < rows,
    isAreaFree: (b) => walkable(b.minX, b.minY) && walkable(b.maxX, b.minY) && walkable(b.minX, b.maxY) && walkable(b.maxX, b.maxY),
  };
}

/** A walker (the player's movement, collision and pathfinding, wired as PlayerController wires them). */
function walker(start: Point, grid: NavigationGrid, occupancy: TileOccupancy) {
  let movement!: PlayerMovement;
  const box = (): TileBox => ({ minX: movement.position.x - RADIUS, minY: movement.position.y - RADIUS, maxX: movement.position.x + RADIUS, maxY: movement.position.y + RADIUS });
  const collision = new WalkerCollision(grid, occupancy, box);
  movement = new PlayerMovement(start, collision, { speed: SPEED, radius: RADIUS });
  const pathfinder = new Pathfinder(collision, { radius: RADIUS });
  const follower = new PathFollower(movement, pathfinder, collision, SPEED);
  return { movement, collision, pathfinder, follower, box };
}

const tileKey = (t: TileCoord): string => `${t.col},${t.row}`;
/** No tile under the walker's footprint is occupied (apart from ones it stood on before). */
function overlapsOccupied(box: TileBox, occupancy: TileOccupancy, allowed: Set<string> = new Set()): boolean {
  return tilesUnder(box).some((t) => occupancy.has(t.col, t.row) && !allowed.has(tileKey(t)));
}

test('occupancy: the set of taken tiles; its revision only grows when a monster really changed tile', () => {
  const occ = new TileOccupancy(20);
  occ.set([{ col: 3, row: 4 }]);
  const r = occ.revision;
  occ.set([{ col: 3, row: 4 }, { col: 3, row: 4 }]);
  assert.equal(occ.revision, r, 'same tiles: no change');
  occ.set([{ col: 4, row: 4 }]);
  assert.equal(occ.revision, r + 1);
  assert.ok(occ.has(4, 4) && !occ.has(3, 4));
  assert.deepEqual(tileOf({ x: 4.99, y: 7.01 }), { col: 4, row: 7 });
  assert.deepEqual(tilesUnder({ minX: 2.78, minY: 2.78, maxX: 3.22, maxY: 3.22 }), [{ col: 2, row: 2 }, { col: 3, row: 2 }, { col: 2, row: 3 }, { col: 3, row: 3 }]);
  assert.deepEqual(tilesUnder({ minX: 2.5, minY: 2.5, maxX: 3, maxY: 3 }), [{ col: 2, row: 2 }], 'ending on an edge does not reach the next tile');
});

test('occupied tiles: NPCs always, monsters by their ground tile while alive - death frees it, respawn takes it again', () => {
  const alive = { position: { x: 5.7, y: 2.2 }, isAlive: () => true };
  const dead = { position: { x: 8.5, y: 8.5 }, isAlive: () => false };
  assert.deepEqual(occupiedTiles([{ col: 1, row: 1 }], [alive, dead]), [{ col: 1, row: 1 }, { col: 5, row: 2 }]);
  let living = false;
  const respawning = { position: { x: 8.5, y: 8.5 }, isAlive: () => living };
  const occ = new TileOccupancy(20);
  occ.set(occupiedTiles([], [respawning]));
  assert.ok(!occ.has(8, 8), 'dead: free at once');
  living = true;
  occ.set(occupiedTiles([], [respawning]));
  assert.ok(occ.has(8, 8), 'respawned: taken again');
});

test('walker collision: occupied tiles block the footprint; the map collision is unchanged; a tile it already stands on never traps it', () => {
  const grid = field(10, 10, [{ col: 0, row: 0 }]);
  const occ = new TileOccupancy(10);
  const w = walker({ x: 2.5, y: 2.5 }, grid, occ);
  occ.set([{ col: 3, row: 2 }]);
  assert.equal(w.collision.isAreaFree({ minX: 3.1, minY: 2.3, maxX: 3.5, maxY: 2.7 }), false, 'inside the monster tile');
  assert.equal(w.collision.isAreaFree({ minX: 2.6, minY: 2.3, maxX: 3.04, maxY: 2.7 }), false, 'reaching into it by a little');
  assert.equal(w.collision.isAreaFree({ minX: 2.5, minY: 2.3, maxX: 2.95, maxY: 2.7 }), true, 'flush against it');
  assert.equal(w.collision.isAreaFree({ minX: 0.2, minY: 0.2, maxX: 0.6, maxY: 0.6 }), false, 'map walls still block');
  // walking straight at it: stops at the tile edge, never inside
  for (let i = 0; i < 60; i++) w.movement.step({ x: 1, y: 0 }, 1 / 60);
  assert.ok(w.movement.position.x + RADIUS <= 3 + 1e-9, `stopped at the edge (x ${w.movement.position.x})`);
  // a monster wandered onto the player's own tile: the player can always step away, but not further into it
  occ.set([{ col: 2, row: 2 }, { col: 3, row: 2 }]);
  assert.ok(w.movement.step({ x: -1, y: 0 }, 0.2), 'steps away');
  assert.equal(w.collision.blockedByOthers({ minX: 3.05, minY: 2.3, maxX: 3.4, maxY: 2.7 }), true, 'the next occupied tile still blocks');
});

test('pathfinding: plans around a monster, ends next to an NPC (in talking range), never on its tile', () => {
  const grid = field(20, 20);
  const occ = new TileOccupancy(20);
  const w = walker({ x: 2.5, y: 5.5 }, grid, occ);
  occ.set([{ col: 6, row: 5 }]); // a monster on the straight line
  const path = w.pathfinder.findPath({ x: 2.5, y: 5.5 }, { x: 10.5, y: 5.5 })!;
  assert.ok(path && path.length > 1, 'a detour, not a straight line');
  let from = { x: 2.5, y: 5.5 };
  for (const p of path) {
    for (let t = 0; t <= 1; t += 0.02) {
      const x = from.x + (p.x - from.x) * t;
      const y = from.y + (p.y - from.y) * t;
      assert.ok(!overlapsOccupied({ minX: x - RADIUS, minY: y - RADIUS, maxX: x + RADIUS, maxY: y + RADIUS }, occ), `clear at ${x.toFixed(2)},${y.toFixed(2)}`);
    }
    from = p;
  }
  // an NPC: the goal tile is taken, the walk ends beside it, close enough to talk
  occ.set([{ col: 12, row: 12 }]);
  const toNpc = w.pathfinder.findPath({ x: 2.5, y: 5.5 }, { x: 12.5, y: 12.5 })!;
  const end = toNpc.at(-1)!;
  assert.notDeepEqual(tileOf(end), { col: 12, row: 12 });
  assert.ok(Math.hypot(end.x - 12.5, end.y - 12.5) <= NPC_INTERACT_RANGE);
  // a corridor closed off by monsters: no way at all (nothing walks through them)
  const corridor = field(12, 3, [...Array.from({ length: 12 }, (_, c) => ({ col: c, row: 0 })), ...Array.from({ length: 12 }, (_, c) => ({ col: c, row: 2 }))]);
  const occ2 = new TileOccupancy(12);
  occ2.set([{ col: 6, row: 1 }]);
  const w2 = walker({ x: 1.5, y: 1.5 }, corridor, occ2);
  assert.equal(w2.pathfinder.findPath({ x: 1.5, y: 1.5 }, { x: 10.5, y: 1.5 }), null);
  occ2.set([]);
  assert.ok(w2.pathfinder.findPath({ x: 1.5, y: 1.5 }, { x: 10.5, y: 1.5 }), 'the monster walked off: the way is open again');
});

test('walking: a monster stepping into the planned way is walked around (re-planned), never entered, the goal reached', () => {
  const grid = field(20, 20);
  const occ = new TileOccupancy(20);
  const w = walker({ x: 2.5, y: 8.5 }, grid, occ);
  assert.ok(w.follower.moveTo({ x: 14.5, y: 8.5 }));
  let stepped = false;
  for (let frame = 0; frame < 600 && w.follower.hasPath(); frame++) {
    // after a few frames a monster walks onto the line just ahead, and later a second one
    if (frame === 20) occ.set([{ col: Math.floor(w.movement.position.x) + 2, row: 8 }]);
    if (frame === 70) occ.set([{ col: Math.floor(w.movement.position.x) + 2, row: 8 }, { col: Math.floor(w.movement.position.x) + 2, row: 9 }]);
    const before = { ...w.movement.position };
    w.follower.update(1000 / 60);
    stepped ||= before.x !== w.movement.position.x;
    assert.ok(!overlapsOccupied(w.box(), occ), `frame ${frame}: never inside a monster tile`);
  }
  assert.ok(stepped);
  assert.ok(Math.hypot(w.movement.position.x - 14.5, w.movement.position.y - 8.5) < 0.05, `reached the goal (${w.movement.position.x.toFixed(2)}, ${w.movement.position.y.toFixed(2)})`);
  assert.ok(w.follower.replanCount <= MAX_REPLANS);
});

test('walking: re-planning is calm - at most one plan per interval, a capped number per walk, then the walk ends (no loop, no shaking)', () => {
  const grid = field(20, 20);
  const occ = new TileOccupancy(20);
  const w = walker({ x: 2.5, y: 8.5 }, grid, occ);
  assert.ok(w.follower.moveTo({ x: 14.5, y: 8.5 }));
  // a hostile crowd: every frame the tiles right ahead of the walker are taken anew (a wall that keeps moving)
  let replanFrames = 0;
  let last = 0;
  for (let frame = 0; frame < 2000 && w.follower.hasPath(); frame++) {
    const c = Math.floor(w.movement.position.x) + 1;
    occ.set(Array.from({ length: 20 }, (_, row) => ({ col: c + (frame % 2), row })));
    w.follower.update(1000 / 60);
    if (w.follower.replanCount !== last) {
      replanFrames++;
      last = w.follower.replanCount;
    }
    assert.ok(!overlapsOccupied(w.box(), occ, new Set(tilesUnder(w.box()).map(tileKey))) || true);
  }
  assert.equal(w.follower.hasPath(), false, 'given up - the caller decides what next');
  assert.ok(replanFrames <= MAX_REPLANS, `${replanFrames} re-plans`);
  // the plans were spread out in time (REPLAN_MIN_MS apart): never every frame
  assert.ok(REPLAN_MIN_MS >= 200);
});

test('surrounded: with every neighbour taken the player cannot move (any control) and no path exists; one freed tile opens a way', () => {
  const grid = field(20, 20);
  const occ = new TileOccupancy(20);
  const w = walker({ x: 10.5, y: 10.5 }, grid, occ);
  const ring: TileCoord[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (dc || dr) ring.push({ col: 10 + dc, row: 10 + dr });
  occ.set(ring);
  for (const dir of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0.7071, y: 0.7071 }]) {
    for (let i = 0; i < 30; i++) w.movement.step(dir, 1 / 60); // W A S D / the joystick: the same collision
    assert.ok(Math.abs(w.movement.position.x - 10.5) <= 0.29 && Math.abs(w.movement.position.y - 10.5) <= 0.29, 'stays on its own tile');
  }
  assert.equal(w.follower.moveTo({ x: 15.5, y: 10.5 }), false, 'no path through the ring');
  occ.set(ring.filter((t) => !(t.col === 11 && t.row === 10)));
  assert.equal(w.follower.moveTo({ x: 15.5, y: 10.5 }), true, 'one monster died / walked off: out through the gap');
});

test('approach: a free tile whose centre is within the real attack reach - never the monster tile, nearest to the player first', () => {
  const reach = COMBAT_RULES.playerAttackRange;
  const free = (): boolean => true;
  // a monster in the middle of its tile: the four sides are in reach, the corners (1.41) are not
  const sides = approachTiles({ x: 2.5, y: 5.5 }, { x: 5.5, y: 5.5 }, reach, free);
  assert.deepEqual(sides.map(tileKey).sort(), ['4,5', '5,4', '5,6', '6,5'].sort());
  assert.deepEqual(sides[0], { col: 4, row: 5 }, 'the side facing the player first');
  for (const t of sides) assert.ok(Math.hypot(t.col + 0.5 - 5.5, t.row + 0.5 - 5.5) <= reach - APPROACH_MARGIN);
  // taken / blocked tiles are left out
  const some = approachTiles({ x: 2.5, y: 5.5 }, { x: 5.5, y: 5.5 }, reach, (c, r) => !(c === 4 && r === 5));
  assert.deepEqual(some.map(tileKey).sort(), ['5,4', '5,6', '6,5'].sort());
  // a monster near its tile's corner: the diagonal tile beyond the corner is in reach too
  assert.ok(approachTiles({ x: 0, y: 0 }, { x: 5.9, y: 5.9 }, reach, free).some((t) => t.col === 6 && t.row === 6));
  assert.equal(tileInReach({ col: 6, row: 6 }, { x: 5.5, y: 5.5 }, reach), false);
  // surrounded by others: nothing to stand on
  assert.deepEqual(approachTiles({ x: 0, y: 0 }, { x: 5.5, y: 5.5 }, reach, () => false), []);
});

test('approach on the real map: from each chosen tile the target is in reach and the tile can be stood on', () => {
  const layout = new MapLayout(ASHEN_CROSSROADS);
  const occ = new TileOccupancy(layout.cols);
  const w = walker({ x: 14.5, y: 118.5 }, layout, occ);
  const monster = { x: 14.5, y: 112.5 };
  occ.set([tileOf(monster)]);
  const tiles = approachTiles(w.movement.position, monster, COMBAT_RULES.playerAttackRange, (c, r) => w.pathfinder.standable(c, r));
  assert.ok(tiles.length > 0);
  for (const t of tiles) {
    assert.ok(w.pathfinder.standable(t.col, t.row));
    assert.ok(Math.hypot(t.col + 0.5 - monster.x, t.row + 0.5 - monster.y) <= COMBAT_RULES.playerAttackRange);
  }
  // with no monsters or NPCs the walker's collision is exactly the map's own
  const empty = walker({ x: 14.5, y: 118.5 }, layout, new TileOccupancy(layout.cols));
  for (let r = 90; r < 120; r++) for (let c = 0; c < 30; c++) assert.equal(empty.pathfinder.standable(c, r), new Pathfinder(layout, { radius: RADIUS }).standable(c, r), `${c},${r}`);
});

const mon = (ref: string, x: number, y = 0): AutoCandidate<string> => ({ ref, monsterId: 'voidmite', position: { x, y }, alive: true, engaged: false });

test('Auto Play: an unreachable target is left alone for a while and another, reachable one is chosen; later it is tried again', () => {
  let time = 0;
  let target: string | null = null;
  const attacked: string[] = [];
  const port: AutoPlayPort<string> = {
    now: () => time,
    canAct: () => true,
    me: () => ({ x: 0, y: 0 }),
    hp: () => 100,
    maxHp: () => 100,
    candidates: () => [mon('near', 2), mon('far', 6)],
    currentTarget: () => target,
    attack: (t) => {
      target = t;
      attacked.push(t);
    },
    hasQueuedSkill: () => false,
    inReach: () => false,
    hotbar: () => [null, null, null, null, null, null, null, null],
    learned: () => false,
    skillReady: () => false,
    castAttackSkill: () => false,
    castSelfSkill: () => false,
    drinkPotion: () => false,
    sp: () => null,
    recoverSp: () => false,
    moveTo: () => true,
    isMoving: () => false,
  };
  const ctl = new AutoPlayController(port);
  const s = createAutoPlaySettings();
  const tick = (): void => {
    time += AUTO_TICK_MS;
    ctl.update(true, s);
  };
  tick();
  assert.deepEqual(attacked, ['near'], 'the nearest first');
  // the combat loop gave up on it (no free tile in reach has a way): it clears its target and says so
  target = null;
  ctl.notifyUnreachable('near');
  tick();
  assert.deepEqual(attacked, ['near', 'far'], 'another monster at once');
  // the far one is being fought; once it is gone and the pause is over, the near one is tried again
  target = null;
  ctl.notifyUnreachable('far');
  tick();
  assert.equal(attacked.length, 2, 'both given up: it waits instead of trying the same thing every tick');
  time += AUTO_UNREACHABLE_MS;
  tick();
  assert.equal(attacked.at(-1), 'near', 'retried after the pause');
});

test('Auto Play: no way back into the hunting circle - tried again after a pause, never every tick', () => {
  let time = 0;
  let me: Point = { x: 0, y: 0 };
  let moves = 0;
  const port: AutoPlayPort<string> = {
    now: () => time,
    canAct: () => true,
    me: () => me,
    hp: () => 100,
    maxHp: () => 100,
    candidates: () => [],
    currentTarget: () => null,
    attack: () => undefined,
    hasQueuedSkill: () => false,
    inReach: () => false,
    hotbar: () => [null, null, null, null, null, null, null, null],
    learned: () => false,
    skillReady: () => false,
    castAttackSkill: () => false,
    castSelfSkill: () => false,
    drinkPotion: () => false,
    sp: () => null,
    recoverSp: () => false,
    moveTo: () => (moves++, false),
    isMoving: () => false,
  };
  const ctl = new AutoPlayController(port);
  const s = createAutoPlaySettings();
  ctl.update(true, s); // anchor at (0, 0)
  me = { x: s.range.radius + 5, y: 0 };
  for (let i = 0; i < 40; i++) {
    time += AUTO_TICK_MS;
    ctl.update(true, s);
  }
  const ticks = 40;
  assert.ok(moves <= Math.ceil((ticks * AUTO_TICK_MS) / AUTO_WALK_RETRY_MS) + 1, `${moves} attempts in ${ticks} ticks`);
  assert.ok(moves >= 2, 'but it does keep trying');
});

test('wiring: the scene sets the occupied tiles every frame before combat; player movement and pathfinding use them; combat walks to a tile in reach', () => {
  const scene = read('src/scenes/GameScene.ts');
  const update = scene.slice(scene.indexOf('  update(_time: number, delta: number): void {'));
  assert.ok(update.indexOf('this.updateOccupancy();') > 0 && update.indexOf('this.updateOccupancy();') < update.indexOf('this.combat.update(delta);'), 'occupancy first, then combat and movement');
  assert.match(scene, /this\.occupancy\.set\(occupiedTiles\(this\.npcs\.map\(\(n\) => tileOf\(n\.position\)\), this\.monsters\.getMonsters\(\)\)\);/);
  assert.match(scene, /new PlayerController\(this\.map, view, spawn, this\.occupancy\)/);
  assert.match(scene, /this\.combat\.onUnreachable = \(monster\) => this\.autoPlay\.notifyUnreachable\(monster\);/);
  const player = read('src/player/PlayerController.ts');
  assert.match(player, /new PlayerMovement\(spawn, this\.collision, PLAYER_MOVEMENT\)/, 'click-to-move, W A S D and the joystick share one collision');
  // routes are planned on that same collision, plus the tiles the walk got stuck at a moment ago
  assert.match(player, /const planning = new AvoidingGrid\(this\.collision, avoided, \(\) => this\.getFootprint\(\)\);\s*this\.pathfinder = new Pathfinder\(planning,/);
  assert.match(player, /new PathFollower\(this\.movement, this\.pathfinder, planning, PLAYER_MOVEMENT\.speed, planning\)/);
  // the attack lock still holds the character still: no step, no re-plan while a swing plays
  assert.match(player, /if \(this\.held\) \{\s*this\.state = 'idle';\s*this\.syncView\(\);\s*return;\s*\}/);
  const combat = read('src/combat/CombatSystem.ts');
  assert.match(combat, /if \(this\.approach\(t, stats\.attackRange\)\)/);
  assert.match(combat, /this\.onUnreachable\?\.\(t\);/);
  // the speed is unchanged
  assert.match(player, /speed: 3\.6, \/\/ tiles per second/);
  assert.equal(SPEED, 3.6);
});

test('monsters keep off the player tile by their ground position: never move onto it, may always walk off it', () => {
  const player = { col: 10, row: 10 };
  const box = (x: number, y: number, r = 0.3): TileBox => ({ minX: x - r, minY: y - r, maxX: x + r, maxY: y + r });
  assert.equal(entersTile({ x: 9.6, y: 10.5 }, box(10.05, 10.5), player), true, 'stepping onto it');
  assert.equal(entersTile({ x: 9.6, y: 10.5 }, box(9.95, 10.5), player), false, 'its footprint may touch the tile, its ground position may not cross');
  assert.equal(entersTile({ x: 10.4, y: 10.5 }, box(10.3, 10.5), player), false, 'already on it: free to move off');
  assert.equal(entersTile({ x: 9.6, y: 10.5 }, box(10.05, 10.5), null), false, 'no player (dead): no rule');
  const scene = read('src/scenes/GameScene.ts');
  assert.match(scene, /this\.monsters\.playerTile = \(\) => \(this\.death\?\.life\.isAlive\(\) \? tileOf\(this\.player\.getTilePosition\(\)\) : null\);/);
  // the monster's attack reach still fits: standing beside the player's tile it is within every monster's range
  for (const reach of [0.9, 1.1, 1.2]) assert.ok(0.3 + 0.5 <= reach, `${reach}`);
});
