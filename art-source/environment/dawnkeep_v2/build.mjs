// Turns the generated images into game assets: copies each chosen image to final/<id>.png (pixels untouched), works
// out its definition from assets.config.mjs and registers it with tools/import-environment-asset.mjs
// (public/assets/environment/dawnkeep_v2/ + src/world/objects/environmentAssets.json). node build.mjs [id ...]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readPng } from './png.mjs';
import { BUILDINGS, DIR, PROPS } from './assets.config.mjs';

const here = import.meta.dirname;
const repo = path.resolve(here, '../../..');
const only = process.argv.slice(2);
fs.mkdirSync(path.join(here, 'final'), { recursive: true });
const r2 = (n) => Math.round(n * 100) / 100;

/** Ground anchor (the base's centre) from a measured base [xb, yb, w, h]. */
const baseAnchor = ([xb, yb, w, h]) => ({ x: Math.round(xb - (w - h) * 16), y: Math.round(yb - (w + h) * 8) });

function building(b) {
  const [lw, lh] = b.lot;
  const def = { id: b.id, category: b.category, footprint: { w: lw, h: lh } };
  if (b.base) {
    const [, , w, h] = b.base;
    def.anchor = baseAnchor(b.base);
    const box = { x: r2((lw - w) / 2), y: r2((lh - h) / 2), w, h };
    def.collision = { boxes: b.boxes ?? [box] };
    def.depth = { box: b.boxes ? { x: Math.min(...b.boxes.map((k) => k.x)), y: Math.min(...b.boxes.map((k) => k.y)), w: r2(Math.max(...b.boxes.map((k) => k.x + k.w)) - Math.min(...b.boxes.map((k) => k.x))), h: r2(Math.max(...b.boxes.map((k) => k.y + k.h)) - Math.min(...b.boxes.map((k) => k.y))) } : box };
  } else {
    def.anchor = { x: b.anchor[0], y: b.anchor[1] };
    if (b.boxes) def.collision = { boxes: b.boxes };
    if (b.depthBox) def.depth = { box: b.depthBox };
  }
  if (b.groundAnchor) def.groundAnchor = b.groundAnchor;
  if (b.fade !== undefined) def.depth = { ...def.depth, fade: b.fade };
  if (b.sw) {
    def.mirror = 'variant';
    def.mirroredBy = 'sw';
    def.variants = { sw: { anchor: b.swBase ? baseAnchor(b.swBase) : { x: b.swAnchor[0], y: b.swAnchor[1] }, transposed: true, mirroredBy: 'default' } };
  } else if (b.mirror && b.mirror !== 'flip') def.mirror = b.mirror;
  return def;
}

function prop(p) {
  const [lw, lh, collision, lift] = p.prop;
  const m = readPng(path.join(here, 'raw', `${p.raw}.png`));
  let bottom = -1;
  for (let y = m.height - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < m.width; x++) if (m.data[(y * m.width + x) * 4 + 3] >= 128) { bottom = y; break; }
  // where it stands: the middle of what touches the ground (the lowest 10 rows)
  let lo = m.width, hi = -1;
  for (let y = Math.max(0, bottom - 9); y <= bottom; y++) for (let x = 0; x < m.width; x++) if (m.data[(y * m.width + x) * 4 + 3] >= 128) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  // a prop longer than one tile stands on its middle, not on whichever end reaches lowest
  if (lw > 1 || lh > 1) {
    lo = m.width;
    hi = -1;
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.data[(y * m.width + x) * 4 + 3] >= 128) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  }
  const def = { id: p.id, category: p.category, footprint: { w: lw, h: lh }, anchor: { x: Math.round((lo + hi) / 2), y: bottom + 1 - lift } };
  if (collision !== 'tiles') {
    const [w, h] = Array.isArray(collision) ? collision : [collision, collision];
    const box = { x: r2((lw - w) / 2), y: r2((lh - h) / 2), w, h };
    def.collision = { boxes: [box] };
    def.depth = { box };
  }
  if (p.fade !== undefined) def.depth = { ...def.depth, fade: p.fade };
  return def;
}

let done = 0;
for (const item of [...BUILDINGS, ...PROPS]) {
  if (only.length && !only.includes(item.id)) continue;
  const def = item.prop ? prop(item) : building(item);
  const file = path.join(here, 'final', `${item.id}.png`);
  fs.copyFileSync(path.join(here, 'raw', `${item.raw}.png`), file);
  const args = ['tools/import-environment-asset.mjs', file, '--dir', DIR];
  if (item.sw) {
    const swFile = path.join(here, 'final', `${item.id}_sw.png`);
    fs.copyFileSync(path.join(here, 'raw', `${item.sw}.png`), swFile);
    args.push('--variant', `sw=${swFile}`);
  }
  const sidecar = path.join(here, 'final', `${item.id}.json`);
  fs.writeFileSync(sidecar, `${JSON.stringify(def, null, 1)}\n`);
  args.push('--sidecar', sidecar);
  const run = spawnSync(process.execPath, args, { cwd: repo, encoding: 'utf8' });
  if (run.status !== 0) {
    console.error(`FAILED ${item.id}\n${run.stderr}${run.stdout}`);
    process.exit(1);
  }
  done++;
}
console.log(`${done} assets imported.`);
