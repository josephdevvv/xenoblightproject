// Review montage: node montage.mjs <out.png> <cols> <png> [...]  (checkered backdrop shows transparency)
import { readPng, writePng } from './png.mjs';
const [out, colsArg, ...files] = process.argv.slice(2);
const images = files.map(readPng);
const cols = Number(colsArg);
const cw = Math.max(...images.map((m) => m.width)) + 6, ch = Math.max(...images.map((m) => m.height)) + 6;
const W = cols * cw, H = Math.ceil(images.length / cols) * ch;
const buf = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) { const v = (((i % W) >> 3) + (Math.floor(i / W) >> 3)) % 2 ? 58 : 70; buf.set([v, v + 8, v, 255], i * 4); }
images.forEach((m, k) => {
  const ox = (k % cols) * cw + 3, oy = Math.floor(k / cols) * ch + 3;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const s = (y * m.width + x) * 4;
    if (m.data[s + 3] >= 128) buf.set(m.data.subarray(s, s + 4), ((oy + y) * W + ox + x) * 4);
  }
});
writePng(out, W, H, buf);
console.log(`${out}: ${W}x${H}`);
