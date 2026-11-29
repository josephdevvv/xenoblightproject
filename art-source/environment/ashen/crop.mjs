// Cuts a rectangle out of a PNG: node crop.mjs <in.png> <out.png> <x> <y> <w> <h>
import { readPng, writePng } from './png.mjs';
const [src, out, ...n] = process.argv.slice(2);
const [x0, y0, w, h] = n.map(Number);
const m = readPng(src);
const o = new Uint8Array(w * h * 4);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const sx = x0 + x, sy = y0 + y; if (sx >= 0 && sy >= 0 && sx < m.width && sy < m.height) o.set(m.data.subarray((sy * m.width + sx) * 4, (sy * m.width + sx) * 4 + 4), (y * w + x) * 4); }
writePng(out, w, h, o);
