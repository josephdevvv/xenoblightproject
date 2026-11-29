// Nearest-neighbour enlargement for review: node zoom.mjs <in.png> <out.png> [factor=2] [grid=0: px between grid lines]
import { readPng, writePng } from './png.mjs';
const [src, out, fArg = '2', gArg = '0'] = process.argv.slice(2);
const f = Number(fArg), g = Number(gArg);
const m = readPng(src);
const W = m.width * f, H = m.height * f;
const o = new Uint8Array(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const sx = Math.floor(x / f), sy = Math.floor(y / f), s = (sy * m.width + sx) * 4, d = (y * W + x) * 4;
  const check = ((sx >> 3) + (sy >> 3)) % 2 ? 70 : 84;
  const a = m.data[s + 3] >= 128;
  let c = a ? [m.data[s], m.data[s + 1], m.data[s + 2]] : [check, check, check + 6];
  if (g && (x % (g * f) === 0 || y % (g * f) === 0)) c = sx % (g * 4) === 0 && x % (g * f) === 0 || sy % (g * 4) === 0 && y % (g * f) === 0 ? [255, 220, 60] : [c[0] * 0.6 + 60, c[1] * 0.6 + 30, c[2] * 0.6 + 90];
  o.set([c[0], c[1], c[2], 255], d);
}
writePng(out, W, H, o);
console.log(`${out}: ${W}x${H}`);
