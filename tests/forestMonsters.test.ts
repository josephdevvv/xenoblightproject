import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { MONSTER_ACTIONS, MONSTER_ART, MONSTER_FACINGS, monsterVfxOrigin, type MonsterArtId } from '../src/monsters/art/MonsterArt';
import { EliteRespawnBook, eliteSpawnKey } from '../src/monsters/EliteRespawn';
import { MONSTER_DROPS } from '../src/monsters/MonsterDrops';
import { ELITE_RESPAWN_DELAY_MS, isElite, MONSTER_DEFINITIONS, MONSTER_RESPAWN_DELAY_MS, monsterInfoName, type MonsterId } from '../src/monsters/MonsterDefinition';
import { MONSTER_SPAWNS } from '../src/monsters/MonsterSpawns';
import { monsterExpReward } from '../src/progression/MonsterExpRewards';
import { monsterGoldReward } from '../src/progression/MonsterGoldRewards';
import { MapLayout } from '../src/world/MapLayout';
import { ASHEN_FOREST1 } from '../src/world/maps/AshenForest1';
import { withSavedObjects } from '../src/world/maps/SavedMapObjects';
import { isAshenBuilding } from '../src/world/objects/AshenSet';
import { portalsOnMap } from '../src/world/Portals';
import { readPng } from './helpers/png';

const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const FORGE: MonsterArtId[] = ['mutant_deer', 'mutant_crocodile', 'undead_farmer', 'mutated_soldier', 'giant_land_jellyfish'];

// ------------------------------------------------------------------------------------------------ balance (all nine)

test('all nine monsters: Level, HP, ATK, DEF, HIT, FLEE, EXP, Gold, respawn and type exactly as specified', () => {
  const T: Record<MonsterId, [number, number, number, number, number, number, number, number, number, 'normal' | 'elite']> = {
    voidmite: [1, 24, 15, 1, 120, 70, 20, 1, 5, 'normal'],
    mutant_wolf: [3, 45, 23, 2, 200, 85, 30, 1, 5, 'normal'],
    dark_avian: [5, 77, 39, 3, 200, 95, 50, 2, 5, 'normal'],
    mutant_boar: [7, 120, 42, 4, 150, 70, 70, 2, 5, 'normal'],
    mutant_deer: [11, 180, 50, 5, 130, 108, 85, 3, 5, 'normal'],
    mutant_crocodile: [13, 250, 57, 12, 138, 103, 100, 3, 5, 'normal'],
    undead_farmer: [15, 300, 63, 8, 142, 115, 115, 4, 5, 'normal'],
    mutated_soldier: [17, 380, 70, 16, 148, 120, 130, 4, 5, 'normal'],
    giant_land_jellyfish: [19, 1000, 95, 12, 150, 118, 250, 10, 600, 'elite'],
  };
  assert.deepEqual(Object.keys(MONSTER_DEFINITIONS).sort(), Object.keys(T).sort(), 'the existing ids are kept, the five are added');
  for (const [id, row] of Object.entries(T) as [MonsterId, (typeof T)[MonsterId]][]) {
    const d = MONSTER_DEFINITIONS[id];
    const c = d.combat;
    assert.deepEqual([c.level, c.maxHp, c.atk, c.def, c.hit, c.flee, monsterExpReward(id), monsterGoldReward(id), c.respawnMs / 1000, d.tier], row, id);
    assert.equal(d.id, id);
  }
  assert.equal(MONSTER_RESPAWN_DELAY_MS, 5000);
  assert.equal(ELITE_RESPAWN_DELAY_MS, 600_000);
  // the Dark Avian keeps its id and art (it is not registered under another name)
  assert.deepEqual([MONSTER_DEFINITIONS.dark_avian.displayName, MONSTER_DEFINITIONS.dark_avian.art], ['Dark Avian', 'dark_avian']);
});

test('Elite: a data field; only the Giant Land Jellyfish is one, and an Elite gets no extra numbers - only its label', () => {
  assert.deepEqual(Object.values(MONSTER_DEFINITIONS).filter(isElite).map((d) => d.id), ['giant_land_jellyfish']);
  assert.equal(monsterInfoName(MONSTER_DEFINITIONS.giant_land_jellyfish), '[Elite] Giant Land Jellyfish');
  assert.equal(monsterInfoName(MONSTER_DEFINITIONS.mutant_deer), 'Mutant Deer');
  // the monster info (world nameplate and the target HUD) shows it
  assert.match(read('src/monsters/MonsterEntity.ts'), /createNameLabel\(scene, monsterInfoName\(definition\), NAME_LABEL_COLORS\.monster\)/);
  assert.match(read('src/scenes/GameScene.ts'), /\{ name: monsterInfoName\(m\.definition\), hp: m\.getHp\(\), maxHp: m\.definition\.combat\.maxHp \}/);
  // the combat formulas never read the tier
  for (const file of ['src/combat/CombatRules.ts', 'src/combat/CombatSystem.ts']) assert.doesNotMatch(read(file), /tier|isElite/, file);
});

test('behaviour data: Crocodile Social Aggro 3 tiles, Undead Farmer Aggressive 3 tiles, nobody else', () => {
  const social = Object.values(MONSTER_DEFINITIONS).filter((d) => d.socialAggro).map((d) => [d.id, d.socialAggro!.radiusTiles]);
  const aggressive = Object.values(MONSTER_DEFINITIONS).filter((d) => d.aggressive).map((d) => [d.id, d.aggressive!.radiusTiles]);
  assert.deepEqual(social, [['mutant_crocodile', 3]]);
  assert.deepEqual(aggressive, [['undead_farmer', 3]]);
});

test('loot: the existing tables unchanged, no drops invented for the new monsters', () => {
  assert.deepEqual(MONSTER_DROPS.voidmite, [{ itemId: 'loot_insect_leg', chance: 0.6 }]);
  assert.deepEqual(MONSTER_DROPS.mutant_wolf, [{ itemId: 'loot_mutant_pelt', chance: 0.6 }]);
  assert.deepEqual(MONSTER_DROPS.dark_avian, [{ itemId: 'loot_vulture_feather', chance: 0.6 }]);
  assert.deepEqual(MONSTER_DROPS.mutant_boar, [{ itemId: 'loot_boar_tusk', chance: 0.6 }]);
  for (const id of ['mutant_deer', 'mutant_crocodile', 'undead_farmer', 'mutated_soldier', 'giant_land_jellyfish'] as const) assert.deepEqual(MONSTER_DROPS[id], [], id);
});

// ------------------------------------------------------------------------------------------------ art (Monster Forge)

const sha = (file: string): string => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const ANCHORS: Record<string, { x: number; y: number }> = {
  // the approved ground anchors (zero-based pixel centres) -> origin below the feet row
  mutant_deer: { x: 48, y: 89 },
  mutant_crocodile: { x: 64, y: 76 },
  undead_farmer: { x: 32, y: 57 },
  mutated_soldier: { x: 48, y: 89 },
  giant_land_jellyfish: { x: 64, y: 119 },
};
const MS: Record<string, Record<string, number>> = {
  // approved frame durations (ms): walk, attack, hit, death, vfx
  mutant_deer: { walk: 125, attack: 100, hit: 100, death: 125, vfx: 100 },
  mutant_crocodile: { walk: 150, attack: 125, hit: 100, death: 125, vfx: 125 },
  undead_farmer: { walk: 150, attack: 100, hit: 100, death: 125, vfx: 100 },
  mutated_soldier: { walk: 125, attack: 100, hit: 100, death: 125, vfx: 100 },
  giant_land_jellyfish: { walk: 150, attack: 125, hit: 100, death: 125, vfx: 125 },
};

for (const id of FORGE) {
  const art = MONSTER_ART[id];
  type Src = { sha256: string; imported: string; stackedFromOneRow?: boolean };
  const source = (art.meta as unknown as { source: { sha256: Record<string, Src> } }).source.sha256;

  test(`${id}: the approved sheets as imported (4 facings, sizes, frames), unchanged since the import, binary alpha`, () => {
    const frames = { idle: 1, walk: 6, attack: 8, hit: 6, death: 8 } as const;
    for (const action of MONSTER_ACTIONS) {
      const m = art.meta.actions[action];
      const file = path.join(process.cwd(), 'public', art.basePath, m.file);
      const img = readPng(file);
      assert.equal(m.frames, frames[action], `${action} frames`);
      assert.deepEqual([img.width, img.height], [m.frameWidth * m.frames, m.frameHeight * 4], `${action} size`);
      assert.equal(sha(file), source[action]!.imported, `${action}: the imported file`);
      for (let i = 3; i < img.data.length; i += 4) assert.ok(img.data[i] === 0 || img.data[i] === 255, `${action}: binary alpha`);
      for (const facing of MONSTER_FACINGS) assert.deepEqual(m.anchors[facing], ANCHORS[id], `${action} ${facing} anchor`);
    }
    assert.ok(source.idle!.stackedFromOneRow, 'the one-row static stacked into rows');
    for (const action of ['walk', 'attack', 'hit', 'death', 'vfx']) assert.equal(source[action]!.sha256 === source[action]!.imported, true, `${action}: a byte copy of the approved atlas`);
  });

  test(`${id}: timing, impact and reaction frames from the approved metadata; the hit VFX is its own sheet, on the target at its pivot`, () => {
    const t = art.timing;
    const ms = MS[id]!;
    assert.deepEqual(t.idle, { frameRate: 1, repeat: -1 });
    assert.deepEqual(t.walk, { frameRate: 1000 / ms.walk!, repeat: -1 }, 'walk loops');
    for (const a of ['attack', 'hit', 'death'] as const) assert.deepEqual(t[a], { frameRate: 1000 / ms[a]!, repeat: 0 }, `${a} once`);
    assert.equal(art.impactFrame, 6);
    assert.deepEqual([...art.hitTintFrames], [1, 2], 'red flash up to the reactionFrame (2)');
    assert.equal(art.vfxFrameRate, 1000 / ms.vfx!);
    const v = art.meta.vfx;
    const vfx = readPng(path.join(process.cwd(), 'public', art.basePath, v.file));
    assert.deepEqual([vfx.width, vfx.height], [v.frameWidth * v.frames, v.frameHeight * 4]);
    assert.equal(sha(path.join(process.cwd(), 'public', art.basePath, v.file)), source.vfx!.imported);
    for (const facing of MONSTER_FACINGS) {
      const p = v.pivots![facing];
      assert.ok(p.x >= 0 && p.x < v.frameWidth && p.y >= 0 && p.y < v.frameHeight, `${facing} pivot in the frame`);
      assert.deepEqual(monsterVfxOrigin(id, facing), { x: (p.x + 0.5) / v.frameWidth, y: (p.y + 0.5) / v.frameHeight });
    }
  });

  test(`${id}: the static stands on its ground anchor in every facing${id === 'giant_land_jellyfish' ? ' (floating 8 px above it)' : ''}`, () => {
    const m = art.meta.actions.idle;
    const img = readPng(path.join(process.cwd(), 'public', art.basePath, m.file));
    MONSTER_FACINGS.forEach((facing, row) => {
      let low = -1;
      for (let y = 0; y < m.frameHeight; y++) for (let x = 0; x < m.frameWidth; x++) if (img.data[((row * m.frameHeight + y) * img.width + x) * 4 + 3]) low = y;
      const gap = m.anchors[facing].y - (low + 1);
      assert.equal(gap, id === 'giant_land_jellyfish' ? 8 : 0, `${facing}: ${gap} px above the ground`);
    });
  });
}

test('the older monsters keep their art and timing; their hit VFX stay centred on the target', () => {
  for (const id of ['void_mite', 'mutant_wolf', 'dark_avian', 'mutant_boar'] as const) {
    assert.equal(MONSTER_ART[id].meta.vfx.pivots, undefined, id);
    assert.deepEqual(monsterVfxOrigin(id, 'SE'), { x: 0.5, y: 0.5 });
  }
  const combat = read('src/combat/CombatSystem.ts');
  assert.match(combat, /target: this\.playerTarget, origin: monsterVfxOrigin\(art, facing\) \}\);/);
  assert.match(read('src/combat/vfx/AttackVfxLayer.ts'), /\.setOrigin\(request\.origin\?\.x \?\? 0\.5, request\.origin\?\.y \?\? 0\.5\)/);
});

// ------------------------------------------------------------------------------------------------ Ashen Forest 1 spawns

const D = withSavedObjects(ASHEN_FOREST1);
const map = new MapLayout(D);
const points = MONSTER_SPAWNS[D.id]!;
const zone = (id: string) => D.zones.find((z) => z.id === id)!.area;
const inRect = (r: { col: number; row: number; w: number; h: number }, c: number, row: number, m = 0): boolean => c >= r.col - m && c < r.col + r.w + m && row >= r.row - m && row < r.row + r.h + m;
const ZONE_OF: Partial<Record<MonsterId, string>> = {
  mutant_deer: 'zone1_farmstead', // upper left
  mutant_crocodile: 'zone2_burnt_grove', // lower left
  giant_land_jellyfish: 'zone3_clearing', // centre
  mutated_soldier: 'zone4_cottage', // upper right
  undead_farmer: 'zone5_fallen_hall', // lower right
};

function walkingDistance(from: { col: number; row: number }): number[][] {
  const walk = (c: number, r: number): boolean => map.isInside(c, r) && map.isAreaFree({ minX: c + 0.28, minY: r + 0.28, maxX: c + 0.72, maxY: r + 0.72 });
  const d = Array.from({ length: D.rows }, () => Array<number>(D.cols).fill(Infinity));
  const queue: [number, number][] = [[from.col, from.row]];
  d[from.row]![from.col] = 0;
  while (queue.length) {
    const [c, r] = queue.shift()!;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nc = c + dc, nr = r + dr;
      if (walk(nc, nr) && d[nr]![nc] === Infinity) { d[nr]![nc] = d[r]![c]! + 1; queue.push([nc, nr]); }
    }
  }
  return d;
}

test('Ashen Forest 1: 20 Mutant Deer (Zone 1), 20 Mutant Crocodiles (Zone 2), 1 Giant Land Jellyfish (Zone 3), 20 Mutated Soldiers (Zone 4), 20 Undead Farmers (Zone 5) - 81', () => {
  const count = (id: MonsterId) => points.filter((p) => p.monster === id).length;
  assert.deepEqual(
    [count('mutant_deer'), count('mutant_crocodile'), count('giant_land_jellyfish'), count('mutated_soldier'), count('undead_farmer'), points.length],
    [20, 20, 1, 20, 20, 81],
  );
  for (const p of points) assert.ok(inRect(zone(ZONE_OF[p.monster]!), p.col, p.row), `${p.monster} (${p.col}, ${p.row}) in its zone`);
  assert.equal(new Set(points.map((p) => `${p.col},${p.row}`)).size, points.length, 'no two on one tile');
  // the zones as laid out on the map grid: 1 upper left, 2 lower left, 3 centre, 4 upper right, 5 lower right
  const [z1, z2, z3, z4, z5] = ['zone1_farmstead', 'zone2_burnt_grove', 'zone3_clearing', 'zone4_cottage', 'zone5_fallen_hall'].map(zone);
  assert.ok(z1!.col < z4!.col && z2!.col < z5!.col && z1!.row < z2!.row && z4!.row < z5!.row);
  assert.ok(z3!.col > z1!.col && z3!.col < z4!.col && z3!.row > z1!.row && z3!.row < z2!.row);
  // the only Elite of the map: at most one alive at any time
  assert.equal(points.filter((p) => isElite(MONSTER_DEFINITIONS[p.monster])).length, 1);
});

test('Ashen Forest 1: every point walkable for its monster, off roads, houses, vents and portals, reachable, spread out', () => {
  const houses = map.objects.filter((o) => isAshenBuilding(o.type)).map((o) => ({ minX: o.col, minY: o.row, maxX: o.col + o.spec.w, maxY: o.row + o.spec.h }));
  const anchors = [{ name: 'arrival', ...D.spawn }, ...portalsOnMap(D.id).map((p) => ({ name: p.id, ...p.tile }))];
  assert.ok(anchors.length >= 2, 'the arrival and the portal back to Dawnkeep');
  const walks = anchors.map((a) => walkingDistance(a));
  for (const p of points) {
    const at = `${p.monster} (${p.col}, ${p.row})`;
    assert.ok(map.isInside(p.col, p.row) && !map.isTileBlocked(p.col, p.row), `${at}: free tile`);
    const r = MONSTER_DEFINITIONS[p.monster].footprintRadius + 0.1;
    assert.ok(map.isAreaFree({ minX: p.col + 0.5 - r, minY: p.row + 0.5 - r, maxX: p.col + 0.5 + r, maxY: p.row + 0.5 + r }), `${at}: room for its footprint (no tree, wall or object)`);
    const plazaOk = p.monster === 'giant_land_jellyfish';
    assert.ok(!D.paths.some((q) => !(plazaOk && q.surface === 'plaza') && inRect(q, p.col, p.row, 1)), `${at}: not on or beside a road`);
    for (const f of houses) assert.ok(!(p.col >= f.minX - 1 && p.col < f.maxX + 1 && p.row >= f.minY - 1 && p.row < f.maxY + 1), `${at}: clear of houses`);
    assert.ok(!(D.vents ?? []).some((v) => Math.abs(v.col - p.col) <= 1 && Math.abs(v.row - p.row) <= 1), `${at}: not on a vent`);
    anchors.forEach((a, i) => {
      const straight = Math.hypot(a.col - p.col, a.row - p.row);
      assert.ok(straight >= 8 && walks[i]![p.row]![p.col]! >= 8, `${at}: ${straight.toFixed(1)} tiles from ${a.name}`);
    });
    assert.ok(Number.isFinite(walks[0]![p.row]![p.col]!), `${at}: reachable on foot`);
    assert.ok(!inRect(zone('forest2_exit'), p.col, p.row), `${at}: the way to Ashen Forest 2 stays clear`);
  }
  // spacing: 6 tiles between monsters; the crocodiles stand in packs instead (below)
  for (const p of points) {
    const others = points.filter((q) => q !== p && !(p.monster === 'mutant_crocodile' && q.monster === 'mutant_crocodile'));
    const nearest = Math.min(...others.map((q) => Math.hypot(q.col - p.col, q.row - p.row)));
    assert.ok(nearest >= 6, `${p.monster} (${p.col}, ${p.row}): ${nearest.toFixed(1)} tiles from the next monster`);
  }
});

test('Ashen Forest 1: crocodiles in packs inside the Social Aggro radius - 2 to 2.8 tiles apart, packs of at most 3', () => {
  const crocs = points.filter((p) => p.monster === 'mutant_crocodile');
  const radius = MONSTER_DEFINITIONS.mutant_crocodile.socialAggro!.radiusTiles;
  for (const p of crocs) {
    const near = crocs.filter((q) => q !== p && Math.hypot(q.col - p.col, q.row - p.row) <= radius);
    assert.ok(near.length >= 1 && near.length <= 2, `(${p.col}, ${p.row}): ${near.length} pack mates within ${radius} tiles`);
    for (const q of near) assert.ok(Math.hypot(q.col - p.col, q.row - p.row) >= 2, 'no overlapping bodies');
  }
});

// ------------------------------------------------------------------------------------------------ Elite respawn

test('Elite respawn book: back exactly 600 s after the death (wall clock), never before, kept across map visits', () => {
  let now = 1_000_000;
  const book = new EliteRespawnBook(() => now);
  const key = eliteSpawnKey('ashen_forest1', 'giant_land_jellyfish', 50, 47);
  assert.equal(key, 'ashen_forest1:giant_land_jellyfish@50,47');
  assert.equal(book.remainingMs(key), 0, 'never died: there');
  book.died(key, ELITE_RESPAWN_DELAY_MS);
  assert.equal(book.remainingMs(key), 600_000);
  now += 599_999;
  assert.equal(book.remainingMs(key), 1, 'one millisecond early: still gone');
  now += 1;
  assert.equal(book.remainingMs(key), 0, 'exactly 600 s: it may come back');
  book.respawned(key);
  assert.equal(book.remainingMs(key), 0);
  book.died(key, ELITE_RESPAWN_DELAY_MS);
  book.clear();
  assert.equal(book.remainingMs(key), 0);
});

test('wiring: an Elite counts its respawn on the book, starts gone on a new visit while waiting; Normals keep the 5 s rule', () => {
  const entity = read('src/monsters/MonsterEntity.ts');
  assert.match(entity, /if \(this\.eliteKey\) ELITE_RESPAWNS\.died\(this\.eliteKey, this\.definition\.combat\.respawnMs\);/);
  assert.match(entity, /if \(this\.eliteKey && !this\.isAlive\(\)\) this\.respawnInMs = ELITE_RESPAWNS\.remainingMs\(this\.eliteKey\);/);
  assert.match(entity, /if \(this\.eliteKey\) ELITE_RESPAWNS\.respawned\(this\.eliteKey\);/);
  assert.match(entity, /case 'gone':\s*if \(!this\.eliteKey\) this\.respawnInMs -= deltaMs;/);
  const spawner = read('src/monsters/MonsterSpawner.ts');
  assert.match(spawner, /if \(isElite\(definition\) && constraints\.mapId\) \{\s*monster\.eliteKey = eliteSpawnKey\(constraints\.mapId, point\.monster, point\.col, point\.row\);\s*[^]*?if \(ELITE_RESPAWNS\.remainingMs\(monster\.eliteKey\) > 0\) monster\.startGone\(\);/);
  assert.match(read('src/scenes/GameScene.ts'), /reserved: \[this\.player\.getFootprint\(\), \.\.\.npcTiles\],\s*mapId: this\.mapId,/);
});

// ------------------------------------------------------------------------------------------------ behaviours

test('wiring: Social Aggro - an attacked crocodile (hit, miss or kill) calls the pack; joiners never call further', () => {
  const entity = read('src/monsters/MonsterEntity.ts');
  assert.match(entity, /if \(!this\.isAlive\(\)\) return false;\s*this\.onProvoked\?\.\(this\);[^\n]*\n\s*this\.hp = Math\.max\(0, this\.hp - amount\);/, 'before the damage: the killing blow alerts too');
  const join = entity.slice(entity.indexOf('joinFight(): boolean {'), entity.indexOf('getChaseReason(): ChaseReason'));
  assert.doesNotMatch(join, /onProvoked|alertPack/, 'no chain');
  assert.match(join, /if \(this\.mode !== 'wander' && this\.mode !== 'return'\) return false;/, 'only the living that are not fighting yet');
  const spawner = read('src/monsters/MonsterSpawner.ts');
  assert.match(spawner, /if \(definition\.socialAggro\) monster\.onProvoked = \(m\) => this\.alertPack\(m\);/);
  assert.match(spawner, /m !== attacked && m\.definition\.id === attacked\.definition\.id && m\.isAlive\(\) && Math\.hypot\(m\.position\.x - at\.x, m\.position\.y - at\.y\) <= social\.radiusTiles && m\.joinFight\(\)/);
  // every attack on a monster goes through takeDamage (0 for a miss): skills, basic attacks and counters alike
  assert.match(read('src/combat/CombatSystem.ts'), /target\.takeDamage\(0\); \/\/ provokes it all the same/);
});

test('wiring: Aggressive - chases within its radius, gives up beyond it, never retries an unreachable target at once', () => {
  const entity = read('src/monsters/MonsterEntity.ts');
  assert.match(entity, /case 'wander':\s*if \(this\.seesPlayer\(ctx\.player\)\) \{\s*this\.startChase\(\);\s*this\.chaseReason = 'aggro';/);
  assert.match(entity, /if \(Math\.hypot\(player\.x - p\.x, player\.y - p\.y\) > a\.radiusTiles\) return false;/);
  assert.match(entity, /if \(this\.chaseReason === 'aggro' && aggro && dist > aggro\.radiusTiles && !this\.animator\.isAttacking\(\)\) \{\s*this\.startReturn\(\);/);
  assert.match(entity, /this\.aggroBlockedMs = AGGRO_RETRY_MS;\s*this\.unreachableSpot = \{ \.\.\.target \};\s*\}\s*this\.startReturn\(\);/);
  assert.match(entity, /if \(spot && Math\.hypot\(player\.x - spot\.x, player\.y - spot\.y\) <= AGGRO_SAME_SPOT_TILES\) return false;/);
  // attacked: the normal retaliation (leash) rules take over
  assert.match(entity, /this\.chaseReason = 'retaliate'; \/\/ attacked:/);
  // returning home it does not re-aggro (only a wandering monster looks for the player)
  assert.doesNotMatch(entity.slice(entity.indexOf('private updateReturn'), entity.indexOf('private moveTowards')), /seesPlayer/);
});
