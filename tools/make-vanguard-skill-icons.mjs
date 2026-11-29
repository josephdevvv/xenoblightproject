// Makes the Vanguard's 32 x 32 active-skill icons and the 8 skill-tome item icons from the supplied 64 x 64 icons
// (Xenoblight_Vanguard_8_Active_Skill_Icons_64px.zip, kept in art-source/ui/skills/vanguard_active/supplied_64).
// Pixel art only: no smoothing, no new colours, transparency kept. Re-running it reproduces the files exactly.
//
//  - Skill icons: each 2 x 2 block of the 64 px icon becomes one pixel (its most common opaque colour - a tie goes to
//    the darker one, so outlines survive; under two opaque pixels it stays transparent). The block grid is aligned
//    with the art (of the four offsets the one with the most single-colour blocks).
//    -> public/assets/ui/skills/vanguard_active_skills_32.png (8 x 1 sheet, 256 x 32, the Skill window's order)
//  - Tomes: one shared book (crimson leather, a dark spine with two metal bands, a tooled frame, metal corners,
//    parchment page edges) with the skill's emblem on the cover - the 64 px icon in 3 x 3 blocks (21 x 21).
//    -> public/assets/items/tomes/tome_<skill>_32x32.png
//
// Usage: node tools/make-vanguard-skill-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'art-source/ui/skills/vanguard_active/supplied_64');
const SKILLS = ['cleaving_strike', 'crescent_slash', 'earthshatter', 'shield_bash', 'sword_tempest', 'shield_shockwave', 'war_cry', 'iron_will'];

// ---- minimal 8-bit RGBA PNG read / write
function readPng(file) {
  const b = fs.readFileSync(file);
  let p = 8;
  let width = 0;
  let height = 0;
  const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p);
    const type = b.toString('ascii', p + 4, p + 8);
    const data = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6) throw new Error(`${file}: expected 8-bit RGBA`);
    } else if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const out = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? line[x - 4] : 0;
      const up = prev[x];
      const c = x >= 4 ? prev[x - 4] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += up;
      else if (filter === 3) v += (a + up) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(up - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + up - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      line[x] = v & 255;
    }
    line.copy(out, y * stride);
    prev = line;
  }
  return { width, height, data: out };
}
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const v of buf) c = CRC[(c ^ v) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
function writePng(file, { width, height, data }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) data.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}
const blank = (width, height) => ({ width, height, data: Buffer.alloc(width * height * 4) });
const get = (img, x, y) => img.data.readUInt32BE((y * img.width + x) * 4);
const set = (img, x, y, v) => img.data.writeUInt32BE(v >>> 0, (y * img.width + x) * 4);
const lum = (c) => ((c >>> 24) & 255) * 0.3 + ((c >>> 16) & 255) * 0.59 + ((c >>> 8) & 255) * 0.11;

/** Each `block` x `block` cell -> its most common opaque colour (tie: the darker); fewer than `minOpaque` -> clear. */
function reduce(img, block, size, minOpaque, ox = 0, oy = 0) {
  const out = blank(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const count = new Map();
      let opaque = 0;
      for (let dy = 0; dy < block; dy++) {
        for (let dx = 0; dx < block; dx++) {
          const sx = x * block + dx - ox;
          const sy = y * block + dy - oy;
          if (sx < 0 || sy < 0 || sx >= img.width || sy >= img.height) continue;
          const v = get(img, sx, sy);
          if ((v & 255) === 0) continue;
          opaque++;
          count.set(v, (count.get(v) ?? 0) + 1);
        }
      }
      if (opaque < minOpaque) continue;
      let best = 0;
      let bestN = -1;
      for (const [c, n] of count) if (n > bestN || (n === bestN && lum(c) < lum(best))) [best, bestN] = [c, n];
      set(out, x, y, best);
    }
  }
  return out;
}
/** The 2 x 2 grid offset that best matches the art (most single-colour blocks). */
function bestOffset(img) {
  let best = [0, 0];
  let bestN = -1;
  for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    let n = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const sx = x * 2 - ox;
        const sy = y * 2 - oy;
        if (sx < 0 || sy < 0 || sx + 1 >= img.width || sy + 1 >= img.height) continue;
        const a = get(img, sx, sy);
        if (a === get(img, sx + 1, sy) && a === get(img, sx, sy + 1) && a === get(img, sx + 1, sy + 1)) n++;
      }
    }
    if (n > bestN) [best, bestN] = [[ox, oy], n];
  }
  return best;
}
function paste(dst, src, x0, y0) {
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const v = get(src, x, y);
    if (v & 255) set(dst, x0 + x, y0 + y, v);
  }
}

// ---- the shared book
const COLORS = {
  out: 0x120a0cff, leather: 0x5a2026ff, leatherL: 0x76303aff, leatherD: 0x3a1519ff, spine: 0x2a0f12ff, spineL: 0x4a1a1fff,
  page: 0xd9cfb6ff, pageD: 0xa8997cff, metal: 0xc3c3c9ff, metalD: 0x7d7d86ff, metalL: 0xecedf2ff,
};
function book() {
  const b = blank(32, 32);
  const px = (x, y, c) => x >= 0 && y >= 0 && x < 32 && y < 32 && set(b, x, y, COLORS[c]);
  const rect = (x0, y0, x1, y1, c) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c);
  };
  // pages (right and bottom edges), behind the cover
  rect(4, 3, 30, 31, 'out');
  rect(5, 4, 29, 30, 'page');
  for (let y = 5; y <= 29; y += 2) px(29, y, 'pageD');
  rect(5, 30, 29, 30, 'pageD');
  // cover
  rect(0, 0, 28, 29, 'out');
  rect(1, 1, 27, 28, 'leather');
  rect(5, 1, 27, 1, 'leatherL');
  rect(27, 2, 27, 28, 'leatherD');
  rect(5, 28, 27, 28, 'leatherD');
  // spine with two metal bands
  rect(1, 1, 4, 28, 'spine');
  rect(4, 1, 4, 28, 'out');
  rect(2, 1, 2, 28, 'spineL');
  for (const y of [4, 24]) {
    rect(1, y, 3, y, 'metal');
    rect(1, y + 1, 3, y + 1, 'metalD');
  }
  // tooled frame
  for (let x = 6; x <= 26; x++) {
    px(x, 2, 'leatherD');
    px(x, 27, 'leatherD');
  }
  for (let y = 2; y <= 27; y++) {
    px(5, y, 'leatherD');
    px(26, y, 'leatherD');
  }
  // metal corners
  for (const [x, y, dx, dy] of [[27, 1, -1, 1], [27, 28, -1, -1]]) {
    px(x, y, 'metalL');
    px(x + dx, y, 'metal');
    px(x, y + dy, 'metal');
    px(x + dx, y + dy, 'metalD');
  }
  // title plate
  rect(10, 25, 21, 25, 'metal');
  rect(10, 26, 21, 26, 'metalD');
  return b;
}

const sheet = blank(32 * SKILLS.length, 32);
SKILLS.forEach((id, i) => {
  const src = readPng(path.join(SRC, 'icons', `${id}_64x64.png`));
  const [ox, oy] = bestOffset(src);
  const icon = reduce(src, 2, 32, 2, ox, oy);
  paste(sheet, icon, i * 32, 0);
  writePng(path.join(ROOT, 'art-source/ui/skills/vanguard_active/converted_32', `${id}_32x32.png`), icon);
  const tome = book();
  paste(tome, reduce(src, 3, 21, 4), 6, 3);
  writePng(path.join(ROOT, 'public/assets/items/tomes', `tome_${id}_32x32.png`), tome);
  writePng(path.join(ROOT, 'art-source/items/tomes', `tome_${id}_32x32.png`), tome);
});
writePng(path.join(ROOT, 'public/assets/ui/skills/vanguard_active_skills_32.png'), sheet);
writePng(path.join(ROOT, 'art-source/ui/skills/vanguard_active/converted_32/vanguard_active_skills_32.png'), sheet);
console.log(`${SKILLS.length} skill icons + ${SKILLS.length} tomes written`);
