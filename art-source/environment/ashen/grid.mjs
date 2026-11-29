// Measuring view of a building: the image enlarged, with its base diamond, the tile grid on the floor and ticks every
// half tile along the two front edges (counted from the left / right corner towards the bottom corner).
// node grid.mjs <out.png> <name:xb,yb,w,h> [zoom=3] [frontHeightPx=0: also draws the front edges raised by this much]
import { readPng, writePng } from './png.mjs';
const [out, spec, zArg = '3', hArg = '0'] = process.argv.slice(2);
const [name, nums] = spec.split(':');
const [xb, yb, w, h] = nums.split(',').map(Number);
const Z = Number(zArg), FH = Number(hArg);
const m = readPng(`raw/${name}.png`);
const W = m.width * Z, H = m.height * Z;
const buf = new Uint8Array(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const sx = Math.floor(x / Z), sy = Math.floor(y / Z), s = (sy * m.width + sx) * 4;
  const v = ((sx >> 3) + (sy >> 3)) % 2 ? 58 : 70;
  buf.set(m.data[s + 3] >= 128 ? [m.data[s], m.data[s + 1], m.data[s + 2], 255] : [v, v + 8, v, 255], (y * W + x) * 4);
}
const px = (x, y, z = 0) => [(xb + ((x - w) - (y - h)) * 32 + 0.5) * Z, (yb + ((x - w) + (y - h)) * 16 - z + 0.5) * Z];
const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) buf.set(c, (y * W + x) * 4); };
const line = (a, b, c) => { const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) | 0; for (let i = 0; i <= n; i++) put(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, c); };
const MG = [255, 0, 255, 255], YE = [255, 235, 0, 255], CY = [0, 230, 255, 255], GR = [120, 255, 120, 255];
for (let i = 0; i <= Math.floor(w); i++) line(px(i, 0), px(i, h), i === 0 ? MG : GR);
for (let j = 0; j <= Math.floor(h); j++) line(px(0, j), px(w, j), j === 0 ? MG : GR);
line(px(w, 0), px(w, h), MG); line(px(0, h), px(w, h), MG);
for (let a = 0; a <= w + 1e-6; a += 0.5) { const p = px(a, h), whole = Math.abs(a - Math.round(a)) < 1e-6; line([p[0], p[1]], [p[0], p[1] + (whole ? 9 : 5) * Z], whole ? YE : CY); }
for (let a = 0; a <= h + 1e-6; a += 0.5) { const p = px(w, a), whole = Math.abs(a - Math.round(a)) < 1e-6; line([p[0], p[1]], [p[0], p[1] + (whole ? 9 : 5) * Z], whole ? YE : CY); }
if (FH) { line(px(0, h, FH), px(w, h, FH), CY); line(px(w, 0, FH), px(w, h, FH), CY); }
writePng(out, W, H, buf);
console.log(`${out}: ${W}x${H}`);
