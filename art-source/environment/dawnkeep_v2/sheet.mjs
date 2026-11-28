// Lays the candidates of one multi-image job out on a contact sheet for review: node sheet.mjs <name> <count> [cols]
// Downloads raw/<name>_<i>.png (job id from jobs.tsv) and writes raw/<name>_sheet.png (row-major, index 0 top-left).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { readPng, writePng } from './png.mjs';
const [name, count, colsArg] = process.argv.slice(2);
const rows = fs.readFileSync(new URL('./jobs.tsv', import.meta.url), 'utf8').trim().split('\n').map((l) => l.split('\t'));
const job = rows.find((r) => r[0] === name)[1];
const dir = fs.realpathSync(new URL('./raw/', import.meta.url));
const images = [];
for (let i = 0; i < Number(count); i++) {
  const file = `${dir}/${name}_${i}.png`;
  if (!fs.existsSync(file)) execFileSync('curl', ['-fsSL', '-o', file, `https://api.pixellab.ai/mcp/images/${job}/download?index=${i}`], { stdio: 'pipe' });
  images.push(readPng(file));
}
const cols = Number(colsArg ?? Math.ceil(Math.sqrt(images.length)));
const cw = Math.max(...images.map((m) => m.width)) + 4, ch = Math.max(...images.map((m) => m.height)) + 4;
const W = cols * cw, H = Math.ceil(images.length / cols) * ch;
const out = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) { const dark = ((i % W) >> 3) + (Math.floor(i / W) >> 3); const v = dark % 2 ? 70 : 84; out.set([v, v, v + 6, 255], i * 4); }
images.forEach((m, k) => {
  const ox = (k % cols) * cw + 2, oy = Math.floor(k / cols) * ch + 2;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const s = (y * m.width + x) * 4;
    if (m.data[s + 3] < 128) continue;
    out.set(m.data.subarray(s, s + 4), ((oy + y) * W + ox + x) * 4);
  }
});
writePng(`${dir}/${name}_sheet.png`, W, H, out);
console.log(`${name}: ${images.length} candidates, sheet ${W}x${H}, cell ${cw}x${ch}, ${cols} columns`);
