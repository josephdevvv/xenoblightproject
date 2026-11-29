// Turns the generated images into game assets: writes final/<id>.png (+ the sheet of a walk-in ruin) and the definition
// each is imported with, then registers it with tools/import-environment-asset.mjs
// (public/assets/environment/ashen/ + src/world/objects/environmentAssets.json). node build.mjs [id ...]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readPng, writePng } from './png.mjs';
import { buildHouse } from './houses.mjs';
import { BUILDINGS, DIR, HOUSES, PROPS, WALLS } from './assets.config.mjs';

const here = import.meta.dirname;
const repo = path.resolve(here, '../../..');
const only = process.argv.slice(2);
fs.mkdirSync(path.join(here, 'final'), { recursive: true });
const r2 = (n) => Math.round(n * 100) / 100;
const raw = (name) => readPng(path.join(here, 'raw', `${name}.png`));
const solidAt = (m, x, y) => m.data[(y * m.width + x) * 4 + 3] >= 128;

/** Ground anchor (the base's centre) from a measured base [xb, yb, w, h]. */
const baseAnchor = ([xb, yb, w, h]) => ({ x: Math.round(xb - (w - h) * 16), y: Math.round(yb - (w + h) * 8) });

function building(b) {
  const [lw, lh] = b.lot;
  const [, , w, h] = b.base;
  const def = { id: b.id, category: b.category, footprint: { w: lw, h: lh }, anchor: baseAnchor(b.base) };
  if (!b.solid) {
    const box = { x: r2((lw - w) / 2), y: r2((lh - h) / 2), w, h };
    def.collision = { boxes: [box] };
    def.depth = { box };
  }
  if (b.fade !== undefined) def.depth = { ...def.depth, fade: b.fade };
  return def;
}

function prop(p) {
  const [lw, lh, collision, lift] = p.prop;
  const m = raw(p.raw);
  let bottom = -1;
  let lo = m.width;
  let hi = -1;
  for (let y = m.height - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < m.width; x++) if (solidAt(m, x, y)) { bottom = y; break; }
  // where it stands: the middle of what touches the ground (the lowest rows); a long prop stands on its middle
  const from = lw > 1 || lh > 1 ? 0 : Math.max(0, bottom - 9);
  for (let y = from; y <= bottom; y++) for (let x = 0; x < m.width; x++) if (solidAt(m, x, y)) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  const def = { id: p.id, category: p.category, footprint: { w: lw, h: lh }, anchor: { x: Math.round((lo + hi) / 2), y: bottom + 1 - lift } };
  if (collision === 'none') def.collision = 'none';
  else if (collision !== 'tiles') {
    const [w, h] = Array.isArray(collision) ? collision : [collision, collision];
    const box = { x: r2((lw - w) / 2), y: r2((lh - h) / 2), w, h };
    def.collision = { boxes: [box] };
    def.depth = { box };
  }
  if (p.fade !== undefined) def.depth = { ...def.depth, fade: p.fade };
  return def;
}

/**
 * A wall running along +y, standing on its lot's minimum-x edge. The wall's ground line is read off the picture: the
 * long straight 2:1 run of its lower silhouette is the near edge of its base; the base's centre line lies half its
 * thickness behind that.
 */
function wall(wl) {
  const m = raw(wl.raw);
  const T = 0.26;
  const low = new Array(m.width).fill(-1);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (solidAt(m, x, y)) low[x] = y;
  const bins = new Map();
  for (let x = 0; x < m.width; x++) if (low[x] >= 0) { const k = Math.round((low[x] + x / 2) / 3); bins.set(k, (bins.get(k) ?? 0) + 1); }
  let best = null;
  for (const [k, n] of bins) { const score = n + ((bins.get(k - 1) ?? 0) + (bins.get(k + 1) ?? 0)) * 0.5; if (!best || score > best.score) best = { k, score }; }
  const d = best.k * 3; // near base edge: y = d - x / 2
  let x0 = m.width;
  let x1 = -1;
  for (let x = 0; x < m.width; x++) if (low[x] >= 0 && Math.abs(low[x] + x / 2 - d) <= 7) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const length = (x1 - x0 + 1) / 32;
  const xm = (x0 + x1) / 2;
  const half = (T / 2) * 32; // the centre line: half the thickness towards -x (left and up on screen)
  const anchor = { x: Math.round(xm - half), y: Math.round(d - xm / 2 - half / 2) + 1 };
  const len = wl.len;
  // the wall collides along its whole lot edge, however far the art's broken ends reach (or fall short)
  const line = { x: r2(-T / 2), y: 0, w: T, h: len };
  const def = { id: wl.id, category: 'wall', footprint: { w: 1, h: len }, anchor, groundAnchor: { x: 0, y: len / 2 } };
  if (wl.arch) {
    const pad = Math.max(0, (len - length) / 2);
    const pier = 0.6;
    def.collision = { boxes: [{ x: line.x, y: r2(pad), w: T, h: pier }, { x: line.x, y: r2(len - pad - pier), w: T, h: pier }] };
  } else def.collision = { boxes: [line] };
  def.depth = { box: line, fade: wl.tall === true };
  console.log(`  ${wl.id}: length ${length.toFixed(2)} tiles, anchor ${anchor.x},${anchor.y}`);
  return def;
}

let done = 0;
const items = [
  ...HOUSES.map((h) => ({ id: h.id, house: h })),
  ...BUILDINGS.map((b) => ({ id: b.id, raw: b.raw, def: () => building(b) })),
  ...WALLS.map((w) => ({ id: w.id, raw: w.raw, def: () => wall(w) })),
  ...PROPS.map((p) => ({ id: p.id, raw: p.raw, def: () => prop(p) })),
];
for (const item of items) {
  if (only.length && !only.includes(item.id)) continue;
  const file = path.join(here, 'final', `${item.id}.png`);
  let def;
  if (item.house) {
    const b = buildHouse(item.house);
    writePng(file, b.W, b.SH, b.sheet);
    def = b.def;
  } else {
    fs.copyFileSync(path.join(here, 'raw', `${item.raw}.png`), file);
    def = item.def();
  }
  const sidecar = path.join(here, 'final', `${item.id}.json`);
  fs.writeFileSync(sidecar, `${JSON.stringify(def, null, 1)}\n`);
  const run = spawnSync(process.execPath, ['tools/import-environment-asset.mjs', file, '--dir', DIR, '--sidecar', sidecar], { cwd: repo, encoding: 'utf8' });
  if (run.status !== 0) {
    console.error(`FAILED ${item.id}\n${run.stderr}${run.stdout}`);
    process.exit(1);
  }
  done++;
}
console.log(`${done} assets imported.`);
