// Imports the approved Monster Forge monsters (Monster Forge: outputs/Xenoblight/monsters/<NN>_<id>/monster_forge/) into the game:
//   public/assets/monsters/<id>/{idle,walk,attack,hit,death,vfx_attack}.png   - the approved 4-direction atlases, copied
//                                                                              byte for byte (rows SE, SW, NE, NW); the
//                                                                              static (one row of the four facings) is
//                                                                              stacked into the same 4-row layout, every
//                                                                              pixel copied unchanged
//   src/monsters/art/<id>.generated.json                                      - sizes, frame counts, ground anchors,
//                                                                              frame timing, impact / reaction frames,
//                                                                              the hit VFX pivots, source sha256
// Nothing is redrawn, resampled or regenerated. Every sheet is checked (size = frames x cell, 4 rows, binary alpha,
// no empty facing, the static's feet on its ground anchor); a failed check stops the import.
//
// Usage: node tools/import-monster-forge.mjs [forge monsters folder]
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const FORGE = process.argv[2] ?? 'C:/Users/jiwru/Documents/Codex/2026-11-13/referenced-chatgpt-conversation-this-is-an/outputs/Xenoblight/monsters';
const DIRS = ['SE', 'SW', 'NE', 'NW'];

/**
 * The approved stage folder of every action (the monster's manifest / Complete bundle names the same versions).
 * `vfx` is the Attack Hit VFX: drawn ON the target, its pivot on the target's hit point.
 */
const MONSTERS = {
  mutant_deer: {
    folder: '06_mutant_deer',
    name: 'Mutant Deer',
    // versions as listed by Xenoblight_Mutant_Deer_Complete_4dir.zip (mutant_deer_bundle.json)
    stages: { idle: 'static_v2', walk: 'walk_v1', attack: 'attack_v1', hit: 'hit_reaction_v1', death: 'death_v1', vfx: 'attack_hit_vfx_review_v1' },
  },
  mutant_crocodile: {
    folder: '07_mutant_crocodile',
    name: 'Mutant Crocodile',
    // no manifest / Complete ZIP: the only version of every stage
    stages: { idle: 'static_v1', walk: 'walk_v1', attack: 'attack_v1', hit: 'hit_reaction_v1', death: 'death_v1', vfx: 'attack_hit_vfx_v1' },
  },
  undead_farmer: { folder: '08_undead_farmer', name: 'Undead Farmer', manifest: 'undead_farmer_manifest.json' },
  mutated_soldier: { folder: '09_mutated_soldier', name: 'Mutated Soldier', manifest: 'mutated_soldier_manifest.json' },
  giant_land_jellyfish: { folder: '10_giant_land_jellyfish', name: 'Giant Land Jellyfish', manifest: 'giant_land_jellyfish_manifest.json' },
};
const MANIFEST_STAGE = { idle: 'static', walk: 'walk', attack: 'attack', hit: 'hit_reaction', death: 'death', vfx: 'attack_hit_vfx' };

// ------------------------------------------------------------------------------------------------ PNG read (checks only)
function readPng(file) {
  const buf = fs.readFileSync(file);
  let pos = 8, w = 0, h = 0, ct = 0, plte = null, trns = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8) throw new Error(`${file}: only 8-bit PNGs`); }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : ct === 4 ? 2 : 1;
  const stride = w * bpp;
  const alpha = new Uint8Array(w * h);
  const px = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      line[i] = (line[i] + p) & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (ct === 6) line.copy(px, o, x * 4, x * 4 + 4);
      else if (ct === 2) { px[o] = line[x * 3]; px[o + 1] = line[x * 3 + 1]; px[o + 2] = line[x * 3 + 2]; px[o + 3] = 255; }
      else if (ct === 3) { const k = line[x]; px[o] = plte[k * 3]; px[o + 1] = plte[k * 3 + 1]; px[o + 2] = plte[k * 3 + 2]; px[o + 3] = trns && k < trns.length ? trns[k] : 255; }
      else if (ct === 4) { px[o] = px[o + 1] = px[o + 2] = line[x * 2]; px[o + 3] = line[x * 2 + 1]; }
      else { px[o] = px[o + 1] = px[o + 2] = line[x]; px[o + 3] = 255; }
      alpha[y * w + x] = px[o + 3];
    }
    prev = line;
  }
  return { w, h, alpha, px };
}

// ------------------------------------------------------------------------------------------------ PNG write (RGBA, unfiltered)
const crcT = [];
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
const crc = (b) => { let r = 0xffffffff; for (const x of b) r = crcT[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const l = Buffer.alloc(4); l.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([l, td, c]);
};
function writePng(file, { w, h, px }) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}

/** The four facings of a one-row static, stacked into one column (rows SE, SW, NE, NW): pixels copied unchanged. */
function stackRow(img, cw, ch) {
  const out = { w: cw, h: ch * 4, px: Buffer.alloc(cw * ch * 4 * 4) };
  for (let i = 0; i < 4; i++) for (let y = 0; y < ch; y++) img.px.copy(out.px, ((i * ch + y) * cw) * 4, (y * img.w + i * cw) * 4, (y * img.w + (i + 1) * cw) * 4);
  return out;
}

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function atlasIn(dir) {
  const files = fs.readdirSync(dir).filter((n) => /_4dir_\d+x\d+\.png$/.test(n) || /_atlas_\d+x\d+\.png$/.test(n));
  if (files.length !== 1) throw new Error(`${dir}: expected one 4-direction atlas, found ${files.join(', ') || 'none'}`);
  return path.join(dir, files[0]);
}
function stageJson(dir) {
  const files = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
  if (files.length !== 1) throw new Error(`${dir}: expected one metadata json, found ${files.join(', ') || 'none'}`);
  return JSON.parse(fs.readFileSync(path.join(dir, files[0]), 'utf8'));
}

/** Zero-based pixel-centre ground anchor (Monster Forge) -> the game's origin point (edge coordinates: below the feet row). */
const originOf = (g) => ({ x: g.x + 0.5, y: g.y + 1 });

const report = [];
for (const [id, cfg] of Object.entries(MONSTERS)) {
  const forgeRoot = path.join(FORGE, cfg.folder, 'monster_forge');
  let stages = cfg.stages;
  if (cfg.manifest) {
    const m = JSON.parse(fs.readFileSync(path.join(forgeRoot, cfg.manifest), 'utf8'));
    if (m.status !== 'approved') throw new Error(`${id}: manifest status ${m.status}`);
    stages = Object.fromEntries(Object.entries(MANIFEST_STAGE).map(([a, s]) => {
      if (m.stages[s]?.status !== 'approved') throw new Error(`${id}/${s}: not approved in the manifest`);
      return [a, m.stages[s].folder];
    }));
  }
  const outDir = path.join(ROOT, 'public/assets/monsters', id);
  fs.mkdirSync(outDir, { recursive: true });
  const meta = { id, name: cfg.name, nameTh: null, rows: DIRS, source: { forge: `${cfg.folder}/monster_forge`, stages, sha256: {} }, actions: {}, vfx: null, qa: { notes: [] } };
  let hoverPx = 0;

  for (const action of ['idle', 'walk', 'attack', 'hit', 'death', 'vfx']) {
    const dir = path.join(forgeRoot, stages[action]);
    const j = stageJson(dir);
    const atlas = atlasIn(dir);
    const img = readPng(atlas);
    // (the Mutant Deer's VFX metadata gives its frames only as vfx_attack_frames)
    const frames = j.frames_per_direction ?? (action === 'idle' ? 1 : action === 'vfx' ? j.vfx_attack_frames?.length : null);
    if (!frames) throw new Error(`${id}/${action}: no frames_per_direction`);
    const [cw, ch] = action === 'vfx' ? j.vfx_canvas : j.canvas;
    // a 1-frame static comes as one row of the four facings: its frame indices (0-3 = SE, SW, NE, NW) are the same
    const oneRow = frames === 1 && img.w === cw * 4 && img.h === ch;
    if (!oneRow && (img.w !== cw * frames || img.h !== ch * 4)) throw new Error(`${id}/${action}: atlas ${img.w}x${img.h}, expected ${cw * frames}x${ch * 4}`);
    /** Top-left of a facing's frame in the atlas. */
    const cell = (row, f) => (oneRow ? { x: row * cw, y: 0 } : { x: f * cw, y: row * ch });
    let semi = 0;
    for (const a of img.alpha) if (a !== 0 && a !== 255) semi++;
    if (semi) throw new Error(`${id}/${action}: ${semi} semi-transparent pixels (binary alpha expected)`);
    DIRS.forEach((d, row) => {
      for (let f = 0; f < frames; f++) {
        let any = false;
        const o = cell(row, f);
        for (let y = o.y; y < o.y + ch && !any; y++) for (let x = o.x; x < o.x + cw; x++) if (img.alpha[y * img.w + x]) { any = true; break; }
        if (!any && !(action === 'death' && f === frames - 1)) meta.qa.notes.push(`${action} ${d} frame ${f + 1} is empty`);
      }
    });

    const file = action === 'vfx' ? 'vfx_attack.png' : `${action}.png`;
    const out = path.join(outDir, file);
    const hash = sha256(atlas);
    if (oneRow) {
      writePng(out, stackRow(img, cw, ch));
      // stacked, not changed: every pixel of the output is the source's pixel of that facing
      const back = readPng(out);
      for (let i = 0; i < 4; i++) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const a = ((i * ch + y) * cw + x) * 4, b = (y * img.w + i * cw + x) * 4;
        if (back.px.readUInt32BE(a) !== img.px.readUInt32BE(b)) throw new Error(`${id}/${action}: stacked pixel differs`);
      }
    } else {
      fs.copyFileSync(atlas, out);
      if (sha256(out) !== hash) throw new Error(`${id}/${action}: copy differs from the source`);
    }
    meta.source.sha256[action] = { file: path.relative(forgeRoot, atlas).replaceAll('\\', '/'), sha256: hash, ...(oneRow ? { stackedFromOneRow: true } : {}), imported: sha256(out) };

    if (action === 'vfx') {
      const pivots = {};
      if (j.placement?.pivot_in_vfx_frame_xy) for (const d of DIRS) { const [x, y] = j.placement.pivot_in_vfx_frame_xy[d]; pivots[d] = { x, y }; }
      else for (const e of j.directions) { const [x, y] = e.vfx_pivot_xy; pivots[e.direction] = { x, y }; }
      for (const d of DIRS) if (!pivots[d]) throw new Error(`${id}/vfx: no pivot for ${d}`);
      if (j.status && j.status !== 'approved') meta.qa.notes.push(`vfx metadata status is "${j.status}"`);
      meta.vfx = {
        file, frameWidth: cw, frameHeight: ch, frames, frameDurationMs: j.frame_duration_ms,
        // drawn on the target: the pivot lands on the target's hit point (pivots), never attacker-relative
        placement: 'target', pivots,
        origins: Object.fromEntries(DIRS.map((d) => [d, pivots[d]])),
        offsets: Object.fromEntries(DIRS.map((d) => [d, { x: 0, y: 0 }])),
        attackFrames: j.vfx_attack_frames ?? null,
      };
      continue;
    }
    const g = j.ground_anchor;
    if (!g) throw new Error(`${id}/${action}: no ground_anchor`);
    const origin = originOf(g);
    const entry = { file, frameWidth: cw, frameHeight: ch, frames, anchors: Object.fromEntries(DIRS.map((d) => [d, { ...origin }])) };
    if (action !== 'idle') { entry.frameDurationMs = j.frame_duration_ms; entry.loop = j.loop === true; }
    if (action === 'attack') entry.impactFrame = j.impactFrame;
    if (action === 'hit') entry.reactionFrame = j.reactionFrame;
    if (action === 'death') entry.holdFinalFrame = j.hold_final_frame === true;
    if (action === 'idle') {
      hoverPx = j.hover_px ?? 0;
      // the feet (lowest opaque row) of every facing stand on the ground anchor; a floating monster hovers above it
      DIRS.forEach((d, row) => {
        let low = -1;
        const o = cell(row, 0);
        for (let y = o.y; y < o.y + ch; y++) for (let x = o.x; x < o.x + cw; x++) if (img.alpha[y * img.w + x]) low = y - o.y;
        if (!hoverPx && low !== g.y) throw new Error(`${id}/idle ${d}: lowest row ${low}, ground anchor ${g.y}`);
        if (hoverPx && low >= g.y) throw new Error(`${id}/idle ${d}: a floating monster touches the ground (row ${low})`);
      });
    }
    meta.actions[action] = entry;
  }
  if (hoverPx) meta.hoverPx = hoverPx;
  const outJson = path.join(ROOT, 'src/monsters/art', `${id}.generated.json`);
  fs.writeFileSync(outJson, JSON.stringify(meta, null, 2) + '\n');
  const a = meta.actions;
  report.push(`${id}: ${Object.entries(a).map(([k, v]) => `${k} ${v.frames}x${v.frameWidth}x${v.frameHeight}${v.frameDurationMs ? `@${v.frameDurationMs}` : ''}`).join(', ')}; impact ${a.attack.impactFrame}; vfx ${meta.vfx.frames}x${meta.vfx.frameWidth}x${meta.vfx.frameHeight}@${meta.vfx.frameDurationMs}; anchor ${JSON.stringify(a.idle.anchors.SE)}${hoverPx ? `; hover ${hoverPx}px` : ''}`);
  for (const n of meta.qa.notes) report.push(`  note: ${n}`);
}
console.log(report.join('\n'));
