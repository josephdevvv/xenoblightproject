// Renders a plain isometric block (2:1, the game's 64 x 32 tile grid) as a perspective / footprint guide for PixelLab
// generations: node make-guide.mjs <out.png> <canvasW> <canvasH> <footprintW> <footprintH> <wallHeightPx> [roofPx] [margin]
// The block's base diamond is centred horizontally; its bottom corner sits `margin` px above the canvas bottom.
import fs from 'node:fs';
import zlib from 'node:zlib';

export function writePng(file, width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type, body) => {
    const data = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    let crc = 0xffffffff;
    for (const b of data) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    data.copy(out, 4);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

if (process.argv[1].endsWith('make-guide.mjs')) {
  const [out, W, H, fw, fh, wall, roof = 0, margin = 8] = process.argv.slice(2).map((v, i) => (i === 0 ? v : Number(v)));
  const rgba = Buffer.alloc(W * H * 4);
  // anchor = footprint centre; bottom corner (fw, fh) is (fw - fh) * 16 right of it and (fw + fh) * 8 below
  const ay = H - margin - (fw + fh) * 8;
  const ax = Math.round(W / 2 - (fw - fh) * 16 + ((fw - fh) * 32) / 2 - ((fw - fh) * 32) / 2);
  const cx0 = Math.round(W / 2); // the silhouette (left corner .. right corner) is symmetric about the footprint centre
  const set = (x, y, c) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2]; rgba[i + 3] = 255;
  };
  void ax;
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const a = (px + 0.5 - cx0) / 32; // (x - cx) - (y - cy)
      const top = wall;
      const b = (py + 0.5 - ay + top) / 16;
      const x = (a + b) / 2 + fw / 2;
      const y = (b - a) / 2 + fh / 2;
      if (x >= 0 && x <= fw && y >= 0 && y <= fh) {
        // roof: a simple ridge shade so the block reads as a building, not a cube
        set(px, py, roof ? [150, 150, 158] : [176, 176, 184]);
        continue;
      }
      const fx = a + fh / 2 + fw / 2; // on the +y face (y = fh)
      const fz = ay + (fx - fw / 2 + fh / 2) * 16 - (py + 0.5);
      if (fx >= 0 && fx <= fw && fz >= 0 && fz <= top) { set(px, py, [128, 128, 136]); continue; }
      const gy = fw / 2 - a + fh / 2; // on the +x face (x = fw)
      const gz = ay + (fw / 2 + gy - fh / 2) * 16 - (py + 0.5);
      if (gy >= 0 && gy <= fh && gz >= 0 && gz <= top) set(px, py, [92, 92, 100]);
    }
  }
  writePng(out, W, H, rgba);
  console.log(JSON.stringify({ out, W, H, footprint: [fw, fh], anchor: [cx0, ay], bottomCorner: [cx0 + (fw - fh) * 16, ay + (fw + fh) * 8] }));
}
