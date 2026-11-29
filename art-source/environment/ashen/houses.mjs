// Walk-in ruins: turns a generated house picture into a game asset a character can enter.
//
//   node houses.mjs            builds final/<id>.png + final/<id>.json for every house in assets.config.mjs
//   node houses.mjs --review   also writes review/house_<id>.png (front pieces tinted, collision boxes, lot grid)
//
// A house is described by its measured base ([xb, yb, w, h]: bottom corner pixel + size in tiles, see grid.mjs), where
// that base lies on its whole-tile lot, its wall thickness and its FRONT wall segments (the two walls nearest the
// viewer: `sw` runs along x on the base's far y edge, `se` along y on its far x edge), each with its height in px.
// A gap between segments is a doorway.
//
// From that this script derives
//   - collision: one box per wall segment (back walls whole, front walls without their gaps) + extra solid spots
//   - the sheet: the picture, and below it a copy of the pixels of every front wall segment
//   - layers: the picture split at the back corner into the two back walls (each sorted by its own wall base, so
//     whoever is inside stands in front of both), and one layer per front segment drawn from its copy `at` the place it
//     repeats (sorted by that segment's base, so whoever is inside stands behind it and whoever is outside in front)
import fs from 'node:fs';
import path from 'node:path';
import { readPng, writePng } from './png.mjs';
import { HOUSES } from './assets.config.mjs';

const here = import.meta.dirname;
const review = process.argv.includes('--review');
const r2 = (n) => Math.round(n * 100) / 100;

export function buildHouse(house) {
  const m = readPng(path.join(here, 'raw', `${house.raw}.png`));
  const { width: W, height: H, data } = m;
  const [xb, yb, w, h] = house.base;
  const [lw, lh] = house.lot;
  const [ox, oy] = house.offset ?? [r2((lw - w) / 2), r2((lh - h) / 2)];
  const t = house.thickness ?? 0.3;
  const tb = house.backThickness ?? t;
  // base tile coords -> picture pixel (z = height above the ground, px)
  const px = (x, y, z = 0) => [xb + ((x - w) - (y - h)) * 32, yb + ((x - w) + (y - h)) * 16 - z];
  // picture pixel (at a given height) -> base tile coords
  const ground = (X, Y, z = 0) => {
    const a = (X + 0.5 - xb) / 32, b = (Y + 0.5 + z - yb) / 16;
    return [w + (a + b) / 2, h + (b - a) / 2];
  };
  const opaque = (X, Y) => data[(Y * W + X) * 4 + 3] >= 128;

  // --- front segments: which pixels belong to each -------------------------------------------------------------
  const segments = house.front.map((s, i) => ({ ...s, index: i, pixels: [], heightAt: (a) => (Array.isArray(s.h) ? s.h[0] + ((s.h[1] - s.h[0]) * (a - s.from)) / (s.to - s.from || 1) : s.h) }));
  const owner = new Int16Array(W * H).fill(-1);
  for (let Y = 0; Y < H; Y++) {
    for (let X = 0; X < W; X++) {
      if (!opaque(X, Y)) continue;
      for (const s of segments) {
        let hit = false;
        if (s.wall === 'sw') {
          // outer face: on the plane y = h
          const a = w + (X + 0.5 - xb) / 32 + ((Y + 0.5 - yb) / 16 - (X + 0.5 - xb) / 32) * 0; // x where the column meets the edge
          const xe = w + (X + 0.5 - xb) / 32;
          const z = px(xe, h)[1] - (Y + 0.5);
          void a;
          if (xe >= s.from && xe <= s.to && z >= -1 && z <= s.heightAt(xe)) hit = true;
          if (!hit) {
            // top face: at the wall's height, y within the wall's thickness (tried at the height of this spot)
            for (const zz of [s.heightAt(Math.min(s.to, Math.max(s.from, xe)))]) {
              const [gx, gy] = ground(X, Y, zz);
              if (gx >= s.from && gx <= s.to && gy >= h - t && gy <= h && Math.abs(s.heightAt(gx) - zz) < 3) hit = true;
            }
          }
        } else {
          const ye = h - (X + 0.5 - xb) / 32;
          const z = px(w, ye)[1] - (Y + 0.5);
          if (ye >= s.from && ye <= s.to && z >= -1 && z <= s.heightAt(ye)) hit = true;
          if (!hit) {
            const zz = s.heightAt(Math.min(s.to, Math.max(s.from, ye)));
            const [gx, gy] = ground(X, Y, zz);
            if (gy >= s.from && gy <= s.to && gx >= w - t && gx <= w && Math.abs(s.heightAt(gy) - zz) < 3) hit = true;
          }
        }
        if (hit) {
          owner[Y * W + X] = s.index;
          s.pixels.push([X, Y]);
          break;
        }
      }
    }
  }

  // --- layers of the front: touching segments of one wall are one layer ---------------------------------------
  const groups = [];
  for (const s of [...segments].sort((a, b) => (a.wall === b.wall ? a.from - b.from : a.wall < b.wall ? -1 : 1))) {
    const last = groups[groups.length - 1];
    if (last && last.wall === s.wall && s.from <= last.to + 0.02) {
      last.to = Math.max(last.to, s.to);
      last.pixels.push(...s.pixels);
    } else groups.push({ wall: s.wall, from: s.from, to: s.to, pixels: [...s.pixels] });
  }
  for (const g of groups) {
    g.x0 = Math.min(...g.pixels.map((p) => p[0])); g.x1 = Math.max(...g.pixels.map((p) => p[0]));
    g.y0 = Math.min(...g.pixels.map((p) => p[1])); g.y1 = Math.max(...g.pixels.map((p) => p[1]));
  }

  // --- the sheet: the picture (empty rows above it cut off) + the front pieces below it (packed left to right) ---
  let top = 0;
  while (top < H - 1 && !Array.from({ length: W }, (_, X) => X).some((X) => opaque(X, top))) top++;
  const HP = H - top; // the picture's height on the sheet
  let cx = 0, cy = HP, rowH = 0;
  for (const g of groups) {
    const gw = g.x1 - g.x0 + 1, gh = g.y1 - g.y0 + 1;
    if (cx + gw > W) { cx = 0; cy += rowH + 1; rowH = 0; }
    g.sx = cx; g.sy = cy;
    cx += gw + 1; rowH = Math.max(rowH, gh);
  }
  const SH = cy + rowH;
  const sheet = new Uint8Array(W * SH * 4);
  sheet.set(data.subarray(top * W * 4, H * W * 4));
  for (const g of groups) for (const [X, Y] of g.pixels) sheet.set(data.subarray((Y * W + X) * 4, (Y * W + X) * 4 + 4), ((g.sy + Y - g.y0) * W + g.sx + X - g.x0) * 4);

  // --- definition -------------------------------------------------------------------------------------------------
  const box = (x, y, bw, bh) => ({ x: r2(ox + x), y: r2(oy + y), w: r2(bw), h: r2(bh) });
  const backLeft = box(0, 0, tb, h), backRight = box(0, 0, w, tb);
  const frontBox = (g) => (g.wall === 'sw' ? box(g.from, h - t, g.to - g.from, t) : box(w - t, g.from, t, g.to - g.from));
  const xT = Math.round(px(0, 0)[0]);
  const anchor = { x: Math.round(xb - (w - h) * 16), y: Math.round(yb - (w + h) * 8) - top }; // the base's centre
  const def = {
    id: house.id,
    category: house.category ?? 'building',
    footprint: { w: lw, h: lh },
    anchor,
    groundAnchor: { x: r2(ox + w / 2), y: r2(oy + h / 2) },
    collision: { boxes: [backLeft, backRight, ...groups.map(frontBox), ...(house.solid ?? []).map((b) => box(b.x, b.y, b.w, b.h))] },
    depth: { box: box(0, 0, w, h), fade: true },
    layers: [
      { id: 'back_left', crop: { x: 0, y: 0, w: xT, h: HP }, box: backLeft, fade: true },
      { id: 'back_right', crop: { x: xT, y: 0, w: W - xT, h: HP }, box: backRight, fade: true },
      ...groups.map((g, i) => ({ id: `front_${g.wall}_${i}`, crop: { x: g.sx, y: g.sy, w: g.x1 - g.x0 + 1, h: g.y1 - g.y0 + 1 }, at: { x: g.x0, y: g.y0 - top }, box: frontBox(g), fade: false })),
    ],
  };
  if (house.mirror) def.mirror = house.mirror;
  return { def, sheet, W, SH, H, owner, px, m, ox, oy, lw, lh, w, h };
}

if (process.argv[1].endsWith('houses.mjs')) {
  fs.mkdirSync(path.join(here, 'final'), { recursive: true });
  if (review) fs.mkdirSync(path.join(here, 'review'), { recursive: true });
  for (const house of HOUSES) {
    const b = buildHouse(house);
    writePng(path.join(here, 'final', `${house.id}.png`), b.W, b.SH, b.sheet);
    fs.writeFileSync(path.join(here, 'final', `${house.id}.json`), `${JSON.stringify(b.def, null, 1)}\n`);
    console.log(`${house.id}: sheet ${b.W} x ${b.SH}, ${b.def.layers.length} layers, ${b.def.collision.boxes.length} boxes, doors on the lot: ${JSON.stringify(house.front.map((s) => [s.wall, r2((s.wall === 'sw' ? b.ox : b.oy) + s.from), r2((s.wall === 'sw' ? b.ox : b.oy) + s.to)]))}`);
    if (!review) continue;
    // review picture: x3, front pieces tinted red, collision boxes (yellow) and the lot's tile grid (green) on the ground
    const Z = Number(process.env.Z ?? 3), RW = b.W * Z, RH = b.H * Z, out = new Uint8Array(RW * RH * 4);
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
      const sx = Math.floor(x / Z), sy = Math.floor(y / Z), s = (sy * b.W + sx) * 4;
      const v = ((sx >> 3) + (sy >> 3)) % 2 ? 58 : 70;
      let c = b.m.data[s + 3] >= 128 ? [b.m.data[s], b.m.data[s + 1], b.m.data[s + 2]] : [v, v + 8, v];
      if (b.owner[sy * b.W + sx] >= 0) c = [Math.min(255, c[0] * 0.6 + 120), c[1] * 0.6, c[2] * 0.6];
      out.set([c[0], c[1], c[2], 255], (y * RW + x) * 4);
    }
    const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < RW && y < RH) out.set(c, (y * RW + x) * 4); };
    const line = (p, q, c) => { const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) | 0; for (let i = 0; i <= n; i++) put(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n, c); };
    const lot = (x, y) => { const p = b.px(x - b.ox, y - b.oy); return [(p[0] + 0.5) * Z, (p[1] + 0.5) * Z]; };
    for (let i = 0; i <= b.lw; i++) line(lot(i, 0), lot(i, b.lh), [90, 255, 120, 255]);
    for (let j = 0; j <= b.lh; j++) line(lot(0, j), lot(b.lw, j), [90, 255, 120, 255]);
    for (const k of b.def.collision.boxes) {
      const c = [lot(k.x, k.y), lot(k.x + k.w, k.y), lot(k.x + k.w, k.y + k.h), lot(k.x, k.y + k.h)];
      for (let i = 0; i < 4; i++) line(c[i], c[(i + 1) % 4], [255, 235, 0, 255]);
    }
    writePng(path.join(here, 'review', `house_${house.id}.png`), RW, RH, out);
  }
}
