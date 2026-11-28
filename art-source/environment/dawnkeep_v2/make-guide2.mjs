// A perspective guide made of several plain blocks (towers + a lintel, a nave + a tower ...):
// node make-guide2.mjs <out.png> <W> <H> <footprintW> <footprintH> <margin> '<[[x0,y0,x1,y1,z0,z1], ...]>'
// Blocks are in tile units inside the footprint, heights in px. The footprint's silhouette is centred horizontally and
// its bottom corner sits `margin` px above the canvas bottom.
import { writePng } from './png.mjs';
const [out, W, H, fw, fh, margin, json] = process.argv.slice(2).map((v, i) => (i === 0 || i === 6 ? v : Number(v)));
const prisms = JSON.parse(json).map(([x0, y0, x1, y1, z0, z1]) => ({ x0, y0, x1, y1, z0, z1 }));
const rgba = new Uint8Array(W * H * 4);
const ay = H - margin - (fw + fh) * 8; // footprint centre
const cx = Math.round(W / 2); // the silhouette (left corner .. right corner) is symmetric about the footprint centre
const set = (x, y, c) => { const i = (y * W + x) * 4; rgba[i] = c; rgba[i + 1] = c; rgba[i + 2] = c + 8; rgba[i + 3] = 255; };
const behind = (a, b) => a.y1 <= b.y0 || a.x1 <= b.x0;
prisms.sort((a, b) => (behind(a, b) ? -1 : behind(b, a) ? 1 : a.z0 - b.z0));
for (const p of prisms) {
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const a = (px + 0.5 - cx) / 32;
    const b = (py + 0.5 - ay + p.z1) / 16;
    const x = (a + b) / 2 + fw / 2, y = (b - a) / 2 + fh / 2;
    if (x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1) { set(px, py, 176); continue; }
    const fx = a + p.y1 - fh / 2 + fw / 2;
    const fz = ay + (fx - fw / 2 + p.y1 - fh / 2) * 16 - (py + 0.5);
    if (fx >= p.x0 && fx <= p.x1 && fz >= p.z0 && fz <= p.z1) { set(px, py, 128); continue; }
    const gy = p.x1 - fw / 2 - a + fh / 2;
    const gz = ay + (p.x1 - fw / 2 + gy - fh / 2) * 16 - (py + 0.5);
    if (gy >= p.y0 && gy <= p.y1 && gz >= p.z0 && gz <= p.z1) set(px, py, 92);
  }
}
writePng(out, W, H, rgba);
console.log(JSON.stringify({ out, anchor: [cx, ay], bottomCorner: [cx + (fw - fh) * 16, ay + (fw + fh) * 8] }));
