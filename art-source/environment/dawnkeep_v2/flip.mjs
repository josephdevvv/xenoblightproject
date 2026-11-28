// Mirrors a PNG left-right (layout references for directional variants): node flip.mjs <in.png> <out.png>
import { readPng, writePng } from './png.mjs';
const [src, out] = process.argv.slice(2);
const m = readPng(src);
const o = new Uint8Array(m.data.length);
for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) o.set(m.data.subarray((y * m.width + x) * 4, (y * m.width + x) * 4 + 4), (y * m.width + (m.width - 1 - x)) * 4);
writePng(out, m.width, m.height, o);
