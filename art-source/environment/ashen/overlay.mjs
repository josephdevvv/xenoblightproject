// Base check: draws each sprite with its base diamond (magenta) and ground anchor (yellow cross) for review.
// node overlay.mjs <out.png> <cols> <name:xb,yb,w,h | name> ...   (name = raw/<name>.png; no numbers = estimate)
// xb, yb = the base's bottom corner pixel; w, h = base size in tiles (fractions allowed).
import { readPng, writePng } from './png.mjs';
import { estimate2 } from './estimate2.mjs';

export function estimate(m) {
  const { width: W, height: H, data } = m;
  const low = new Array(W).fill(-1);
  let bottom = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] >= 128) { low[x] = y; if (y > bottom) bottom = y; }
  const cols = low.map((y, x) => [y, x]).filter(([y]) => y >= bottom - 1).map(([, x]) => x);
  const xb = Math.round((cols[0] + cols[cols.length - 1]) / 2);
  const trace = (dir) => {
    let last = xb, misses = 0;
    for (let x = xb + dir; x >= 0 && x < W; x += dir) {
      const expect = bottom - Math.abs(x - xb) / 2;
      if (low[x] >= 0 && Math.abs(low[x] - expect) <= 6) { last = x; misses = 0; } else if (++misses > 14) break;
    }
    return last;
  };
  return { xb, yb: bottom + 1, w: +((xb - trace(-1)) / 32).toFixed(2), h: +((trace(1) - xb) / 32).toFixed(2) };
}

if (process.argv[1].endsWith('overlay.mjs')) {
  const [out, colsArg, ...specs] = process.argv.slice(2);
  const items = specs.map((s) => {
    const [name, nums] = s.split(':');
    const m = readPng(`raw/${name}.png`);
    const e = nums ? Object.fromEntries(nums.split(',').map((v, i) => [['xb', 'yb', 'w', 'h'][i], Number(v)])) : estimate2(m);
    return { name, m, ...e };
  });
  const cols = Number(colsArg);
  const cw = Math.max(...items.map((i) => i.m.width)) + 6, ch = Math.max(...items.map((i) => i.m.height)) + 6;
  const W = cols * cw, H = Math.ceil(items.length / cols) * ch;
  const buf = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const v = (((i % W) >> 3) + (Math.floor(i / W) >> 3)) % 2 ? 58 : 70; buf.set([v, v + 8, v, 255], i * 4); }
  const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) buf.set(c, (y * W + x) * 4); };
  const line = (x0, y0, x1, y1, c) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0; for (let i = 0; i <= n; i++) put(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c); };
  items.forEach((it, k) => {
    const ox = (k % cols) * cw + 3, oy = Math.floor(k / cols) * ch + 3;
    const { m } = it;
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) { const s = (y * m.width + x) * 4; if (m.data[s + 3] >= 128) buf.set(m.data.subarray(s, s + 4), ((oy + y) * W + ox + x) * 4); }
    // corners: bottom (w, h), left (0, h), right (w, 0), top (0, 0)
    const b = [ox + it.xb, oy + it.yb], l = [b[0] - it.w * 32, b[1] - it.w * 16], r = [b[0] + it.h * 32, b[1] - it.h * 16], t = [l[0] + it.h * 32, l[1] - it.h * 16];
    const mg = [255, 0, 255, 255];
    line(...b, ...l, mg); line(...b, ...r, mg); line(...l, ...t, mg); line(...r, ...t, mg);
    const ax = b[0] - (it.w - it.h) * 16, ay = b[1] - (it.w + it.h) * 8;
    line(ax - 5, ay, ax + 5, ay, [255, 240, 0, 255]); line(ax, ay - 5, ax, ay + 5, [255, 240, 0, 255]);
    console.log(`${it.name}:${it.xb},${it.yb},${it.w},${it.h}  anchor ${Math.round(ax - ox)},${Math.round(ay - oy)}`);
  });
  writePng(out, W, H, buf);
}
