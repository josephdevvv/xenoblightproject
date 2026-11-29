// Export the approved Vanguard (Class 1) assets from the Sprite Forge into the game. Reads the forge only (nothing is
// written there); writes NEW files into the game (an existing file must be byte / pixel identical). No art is changed:
// sheets are assembled 1:1 from the approved per-direction assets (latest revision, SHA-256 checked against the manifest).
// Usage: node export_vanguard.mjs <forgeRoot> <gameRoot>
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { pathToFileURL } from 'node:url';
const root = path.resolve(process.argv[2]), game = path.resolve(process.argv[3]);
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);
const { readPng, writeNewPng } = await imp('dist/src/util/fs.js');
const { RgbaImage } = await imp('dist/src/image/image.js');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const man = readJson(path.join(root, 'approved/manifest.json'));
const vanguard = man.assets.filter((a) => a.outfit === 'vanguard');
const index = new Map();
for (const a of vanguard) {
  const k = [a.gender, a.hairstyle, a.hairColor, a.animation, a.direction].join('|');
  const cur = index.get(k);
  if (!cur || a.revision > cur.revision) index.set(k, a);
}
const asset = (gender, hairstyle, hairColor, animation, direction) => {
  const a = index.get([gender, hairstyle, hairColor, animation, direction].join('|'));
  if (!a) throw new Error(`no approved asset: ${gender} ${hairstyle} ${hairColor} ${animation} ${direction}`);
  if (sha(path.join(root, a.file)) !== a.sha256) throw new Error(`${a.assetId} changed on disk`);
  return a;
};
const DIR8 = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];
const DIR4 = ['SE', 'SW', 'NE', 'NW'];
const COLOURS = ['blonde', 'black', 'silver', 'brown', 'red'];
const HAIR = { male: ['spike', 'side_swept', 'middle_part', 'slicked_back', 'long_middle_part'], female: ['straight_bangs', 'twin_buns', 'bob', 'ponytail', 'fluffy_curls', 'long_side_part'] };
const GAME_HAIR = { spike: 'mohawk' };
// forge animation id -> game clip id (file name), weapon set, forge metadata file stem (bald)
const COMBAT = [
  ['greatsword_combat_stance', 'greatsword', null],
  ['greatsword_combat_idle', 'greatsword', 'greatsword_combat_idle'],
  ['greatsword_basic_attack', 'greatsword', 'greatsword_basic_attack'],
  ['cleaving_strike', 'greatsword', 'greatsword_cleaving_strike'],
  ['crescent_slash', 'greatsword', 'greatsword_crescent_slash'],
  ['earthshatter', 'greatsword', 'greatsword_earthshatter'],
  ['greatsword_hit_reaction', 'greatsword', 'greatsword_hit_reaction'],
  ['sword_shield_combat_stance', 'sword_shield', null],
  ['sword_shield_combat_idle', 'sword_shield', 'sword_shield_combat_idle'],
  ['sword_shield_basic_attack', 'sword_shield', 'sword_shield_basic_attack'],
  ['shield_bash', 'sword_shield', 'sword_shield_shield_bash'],
  ['sword_tempest', 'sword_shield', 'sword_shield_sword_tempest'],
  ['shield_shockwave', 'sword_shield', 'sword_shield_shield_shockwave'],
  ['sword_shield_hit_reaction', 'sword_shield', 'sword_shield_hit_reaction'],
  // no Greatsword / Sword & Shield in hand: the approved unarmed set (its stance is 1 frame, like the weapon stances)
  ['unarmed_combat_stance', 'unarmed', null],
  ['unarmed_combat_idle', 'unarmed', 'unarmed_combat_idle'],
  ['unarmed_basic_attack', 'unarmed', 'unarmed_basic_attack'],
  ['unarmed_hit_reaction', 'unarmed', 'unarmed_hit_reaction'],
];
const report = { written: 0, kept: 0 };
const put = (file, img) => {
  if (fs.existsSync(file)) {
    const old = readPng(file);
    if (old.width !== img.width || old.height !== img.height) throw new Error(`${file} exists with another size`);
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (!old.samePixel(img, x, y)) throw new Error(`${file} exists and differs`);
    report.kept++;
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeNewPng(file, img);
  report.written++;
};
const copy = (src, dest) => {
  if (fs.existsSync(dest)) { if (sha(dest) !== sha(src)) throw new Error(`${dest} exists and differs`); report.kept++; return; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest, fs.constants.COPYFILE_EXCL);
  report.written++;
};

// ---------------------------------------------------------------- animation timing (from the approved metadata)
const animations = {};
for (const [anim, weapon, stem] of COMBAT) {
  const per = {};
  for (const g of ['male', 'female']) {
    if (!stem) { per[g] = { frames: 1, frameMs: 100, loop: false }; continue; }
    const m = readJson(path.join(root, `approved/${g}/animations/${g}_bald_none_vanguard_${stem}_metadata.json`));
    if (m.status !== 'approved') throw new Error(`${g} ${anim}: metadata not approved`);
    per[g] = { frames: m.frameCount, frameMs: m.frameMs, loop: m.loop === true, ...(m.impactFrame !== undefined ? { impactFrame: m.impactFrame } : {}), ...(m.reactionFrame !== undefined ? { reactionFrame: m.reactionFrame } : {}), ...(m.targetType ? { targetType: String(m.targetType).split(" ")[0] } : {}) };
  }
  if (JSON.stringify(per.male) !== JSON.stringify(per.female)) throw new Error(`${anim}: male / female timing differs ${JSON.stringify(per)}`);
  animations[anim] = { file: `${anim}.png`, weapon, frameWidth: 64, frameHeight: 64, rows: DIR4, ...per.male };
}
// ---------------------------------------------------------------- shared cast clips (self-buff / cast skills)
// One per weapon set: forge animation -> game clip id. Exported for every gender whose set is approved; a gender
// without an approved set is REPORTED (missingCasts) and simply has no cast clip in the game.
//   greatsword_cast    = the approved War Cry stomp (forge animation `war_cry`)
//   sword_shield_cast  = the approved sword-to-shield tap (forge animation `sword_shield_cast`)
const CASTS = [
  ['war_cry', 'greatsword', 'greatsword_war_cry', 'greatsword_cast'],
  ['sword_shield_cast', 'sword_shield', 'sword_shield_cast', 'sword_shield_cast'],
];
const casts = {};
const missingCasts = [];
for (const [anim, weapon, stem, id] of CASTS) {
  const per = {};
  for (const g of ['male', 'female']) {
    // the male War Cry metadata is named after the weapon (greatsword_war_cry), the female one after the animation id (war_cry)
    const file = [stem, anim].map((s) => path.join(root, `approved/${g}/animations/${g}_bald_none_vanguard_${s}_metadata.json`)).find((f) => fs.existsSync(f))
      ?? path.join(root, `approved/${g}/animations/${g}_bald_none_vanguard_${stem}_metadata.json`);
    const registered = vanguard.filter((a) => a.gender === g && a.animation === anim).length;
    if (!fs.existsSync(file) || registered === 0) {
      missingCasts.push({ clip: id, forgeAnimation: anim, weapon, gender: g, reason: !fs.existsSync(file) ? 'no approved animation metadata' : 'nothing registered in the manifest', registeredAssets: registered });
      continue;
    }
    const m = readJson(file);
    if (m.status !== 'approved') { missingCasts.push({ clip: id, forgeAnimation: anim, weapon, gender: g, reason: `metadata status ${m.status}`, registeredAssets: registered }); continue; }
    if (JSON.stringify(m.combinedSheet.rowOrder) !== JSON.stringify(DIR4)) throw new Error(`${g} ${anim}: row order ${m.combinedSheet.rowOrder}`);
    if (!Number.isInteger(m.castFrame) || m.castFrame < 1 || m.castFrame > m.frameCount) throw new Error(`${g} ${anim}: castFrame ${m.castFrame}`);
    per[g] = { frames: m.frameCount, frameMs: m.frameMs, loop: m.loop === true, castFrame: m.castFrame, targetType: String(m.targetType).split(' ')[0] };
  }
  const genders = Object.keys(per);
  if (!genders.length) continue;
  if (genders.length === 2 && JSON.stringify(per.male) !== JSON.stringify(per.female)) throw new Error(`${anim}: male / female timing differs ${JSON.stringify(per)}`);
  casts[id] = { file: `${id}.png`, forgeAnimation: anim, weapon, frameWidth: 64, frameHeight: 64, rows: DIR4, ...per[genders[0]], genders };
}
const walkMeta = { male: readJson(path.join(root, 'approved/male/animations/male_vanguard_walk_metadata.json')), female: readJson(path.join(root, 'approved/female/animations/female_vanguard_walk_metadata.json')) };
for (const g of ['male', 'female']) if (walkMeta[g].frameMs !== 125 || walkMeta[g].layout.columns !== 6) throw new Error(`${g} walk timing`);

// ---------------------------------------------------------------- characters
const variants = [];
const versions = {};
for (const gender of ['male', 'female']) {
  const looks = [['bald', 'none'], ...HAIR[gender].flatMap((h) => COLOURS.map((c) => [h, c]))];
  for (const [hairstyle, hairColor] of looks) {
    const hairId = GAME_HAIR[hairstyle] ?? hairstyle;
    const folder = hairstyle === 'bald' ? 'bald' : `${hairstyle}_${hairColor}`;
    const rel = `assets/characters/${gender}/vanguard/${folder}`;
    const dir = path.join(game, 'public', rel);
    // static 4 x 2 (S SE E NE / N NW W SW)
    const stat = new RgbaImage(256, 128);
    DIR8.forEach((d, i) => {
      const a = asset(gender, hairstyle, hairColor, 'static', d);
      const img = readPng(path.join(root, a.file));
      if (img.width !== 64 || img.height !== 64) throw new Error(`${a.assetId}: ${img.width}x${img.height}`);
      stat.blit(img, (i % 4) * 64, Math.floor(i / 4) * 64);
    });
    put(path.join(dir, 'static_8dir.png'), stat);
    // walk 6 x 8 (rows S SE E NE N NW W SW)
    const walk = new RgbaImage(384, 512);
    DIR8.forEach((d, r) => {
      const a = asset(gender, hairstyle, hairColor, 'walk', d);
      const img = readPng(path.join(root, a.file));
      if (a.frames !== 6 || img.width !== 384 || img.height !== 64) throw new Error(`${a.assetId}: not a 6-frame strip`);
      walk.blit(img, 0, r * 64);
    });
    put(path.join(dir, 'walk_8dir.png'), walk);
    // combat: one sheet per animation, rows SE SW NE NW
    for (const [anim] of COMBAT) {
      const frames = animations[anim].frames;
      const sheet = new RgbaImage(frames * 64, 256);
      DIR4.forEach((d, r) => {
        const a = asset(gender, hairstyle, hairColor, anim, d);
        const img = readPng(path.join(root, a.file));
        if (a.frames !== frames || img.width !== frames * 64 || img.height !== 64) throw new Error(`${a.assetId}: ${img.width}x${img.height}, ${a.frames} frames (expected ${frames})`);
        sheet.blit(img, 0, r * 64);
        if (a.revision > 1) versions[`${gender}_${hairstyle}_${hairColor}_${anim}_${d}`] = a.revision;
      });
      put(path.join(dir, 'combat', `${anim}.png`), sheet);
    }
    // shared cast clips: one sheet per weapon set, rows SE SW NE NW (only for a gender with an approved set)
    for (const [id, cast] of Object.entries(casts)) {
      if (!cast.genders.includes(gender)) continue;
      const sheet = new RgbaImage(cast.frames * 64, 256);
      DIR4.forEach((d, r) => {
        const a = asset(gender, hairstyle, hairColor, cast.forgeAnimation, d);
        const img = readPng(path.join(root, a.file));
        if (a.frames !== cast.frames || img.width !== cast.frames * 64 || img.height !== 64) throw new Error(`${a.assetId}: ${img.width}x${img.height}, ${a.frames} frames (expected ${cast.frames})`);
        if (a.approvalStatus !== 'approved') throw new Error(`${a.assetId}: ${a.approvalStatus}`);
        sheet.blit(img, 0, r * 64);
        if (a.revision > 1) versions[`${gender}_${hairstyle}_${hairColor}_${cast.forgeAnimation}_${d}`] = a.revision;
      });
      put(path.join(dir, 'combat', cast.file), sheet);
    }
    const spriteId = `char_${gender}_${hairId}_${hairColor}_vanguard`;
    variants.push({
      key: `${gender}_${hairstyle}_${hairColor}_vanguard`, gender, hairstyleId: hairId, hairColorId: hairColor, forgeHairstyle: hairstyle, spriteId,
      aliasSpriteIds: hairstyle === 'bald' ? COLOURS.map((c) => `char_${gender}_bald_${c}_vanguard`) : [],
      basePath: `${rel}/`, standing: `${rel}/static_8dir.png`, walk: `${rel}/walk_8dir.png`, combatPath: `${rel}/combat/`,
    });
  }
}

// ---------------------------------------------------------------- VFX (files copied unchanged, SHA-256 from the forge VFX manifest)
const vman = readJson(path.join(root, 'approved/vfx/vfx_manifest.json'));
const vfxEntry = (id) => { const e = vman.vfx.find((v) => v.id === id); if (!e) throw new Error(`no VFX ${id}`); return e; };
const vfxOut = 'assets/vfx/player/vanguard';
const copyVfx = (srcRel, name, expectSha) => {
  const src = path.join(root, srcRel);
  if (expectSha && sha(src) !== expectSha) throw new Error(`${srcRel}: SHA-256 differs from the VFX manifest`);
  copy(src, path.join(game, 'public', vfxOut, name));
  return `${vfxOut}/${name}`;
};
const vfx = {};
const femaleMeta = (stem) => readJson(path.join(root, `approved/female/animations/female_bald_none_vanguard_${stem}_metadata.json`)).vfx ?? {};
{ // Cleaving Strike
  const e = vfxEntry('vfx_vanguard_cleaving_strike'); const m = readJson(path.join(root, e.metadata));
  if (sha(path.join(root, e.metadata)) !== e.metadataSha256) throw new Error('cleaving metadata sha');
  vfx.cleaving_strike = { id: e.id, revision: e.revision, sheet: copyVfx(e.sheet, 'cleaving_strike_4dir.png', e.sheetSha256), frameWidth: m.frameSize.width, frameHeight: m.frameSize.height, frames: m.frameCount, frameMs: m.frameMs, rows: m.combinedSheet.rowOrder,
    startsOnFrame: m.sync.vfxStartsOnCharacterFrame, characterFrameMs: m.sync.characterFrameMs, offset: { male: m.attach.perDirection, female: femaleMeta('greatsword_cleaving_strike').offset }, order: 'over' };
}
{ // Crescent Slash: trail + per-target hit
  const e = vfxEntry('vfx_vanguard_crescent_slash_trail'); const m = readJson(path.join(root, e.metadata));
  const order = Object.fromEntries(Object.entries(m.attach.perDirection).map(([d, o]) => [d, o.drawOrder.startsWith('over') ? 'over' : 'under']));
  const off = Object.fromEntries(Object.entries(m.attach.perDirection).map(([d, o]) => [d, { dx: o.dx, dy: o.dy }]));
  vfx.crescent_slash = { id: e.id, revision: e.revision, sheet: copyVfx(e.sheet, 'crescent_slash_trail_4dir.png', e.sheetSha256), frameWidth: m.frameSize.width, frameHeight: m.frameSize.height, frames: m.frameCount, frameMs: m.frameMs, rows: m.combinedSheet.rowOrder,
    startsOnFrame: m.sync.vfxStartsOnCharacterFrame, characterFrameMs: m.sync.characterFrameMs, offset: { male: off, female: off }, orderByFacing: order };
  const h = vfxEntry('vfx_vanguard_crescent_slash_hit'); const hm = readJson(path.join(root, h.metadata));
  vfx.crescent_slash_hit = { id: h.id, revision: h.revision, sheet: copyVfx(h.sheet, 'crescent_slash_hit_4f.png', h.sheetSha256), frameWidth: hm.frameSize.width, frameHeight: hm.frameSize.height, frames: hm.frameCount, frameMs: hm.frameMs, anchor: hm.attach.anchor, spawnOnFrame: hm.sync.spawnOnCharacterFrame };
}
{ // Earthshatter r2 (stone spikes): behind + front layers
  const e = vfxEntry('vfx_vanguard_earthshatter'); const m = readJson(path.join(root, e.metadata));
  if (e.revision !== 2) throw new Error('earthshatter VFX: expected the approved revision 2');
  const layers = typeof m.layers === 'string' ? JSON.parse(m.layers) : m.layers;
  const base = path.dirname(e.metadata);
  vfx.earthshatter = { id: e.id, revision: e.revision, frameWidth: m.frameSize.width, frameHeight: m.frameSize.height, frames: m.frameCount, frameMs: m.frameMs,
    layers: { behind: copyVfx(`${base}/${layers.behind.file}`, 'earthshatter_r2_behind_8f.png', layers.behind.sha256), front: copyVfx(`${base}/${layers.front.file}`, 'earthshatter_r2_front_8f.png', layers.front.sha256) },
    anchor: { x: m.anchor.x, y: m.anchor.y }, startsOnFrame: m.sync.vfxStartsOnCharacterFrame, characterFrameMs: m.sync.characterFrameMs, offset: { male: m.attach.offset, female: femaleMeta('greatsword_earthshatter').offset }, baseFootprintTiles: 3 };
}
{ // Shield Bash
  const e = vfxEntry('vfx_vanguard_shield_bash'); const m = readJson(path.join(root, e.metadata));
  const f = femaleMeta('sword_shield_shield_bash').femaleHit;
  vfx.shield_bash = { id: e.id, revision: e.revision, sheet: copyVfx(e.sheet, 'shield_bash_4dir.png', e.sheetSha256), frameWidth: m.frameSize.width, frameHeight: m.frameSize.height, frames: m.frameCount, frameMs: m.frameMs, rows: m.combinedSheet.rowOrder,
    startsOnFrame: m.sync.vfxStartsOnCharacterFrame, characterFrameMs: m.sync.characterFrameMs, offset: { male: m.attach.offset, female: Object.fromEntries(Object.entries(f).map(([d, o]) => [d, o.offset])) }, order: 'over' };
}
{ // Sword Tempest: 3x1 base and the approved 3x2 sheet (Grand Tempest)
  const e = vfxEntry('vfx_vanguard_sword_tempest'); const e2 = vfxEntry('vfx_vanguard_sword_tempest_3x2'); const m = readJson(path.join(root, e.metadata));
  const order = Object.fromEntries(Object.entries(m.attach.offset).map(([d, o]) => [d, o.drawOrder.startsWith('over') ? 'over' : 'under']));
  const off = Object.fromEntries(Object.entries(m.attach.offset).map(([d, o]) => [d, { dx: o.dx, dy: o.dy }]));
  vfx.sword_tempest = { id: e.id, revision: e.revision, sheets: { '3x1': copyVfx(e.sheet, 'sword_tempest_3x1_4dir.png', e.sheetSha256), '3x2': copyVfx(e2.sheet, 'sword_tempest_3x2_4dir.png', e2.sheetSha256) }, frameWidth: m.frameSize.width, frameHeight: m.frameSize.height, frames: m.frameCount, frameMs: m.frameMs, rows: DIR4,
    startsOnFrame: m.sync.vfxStartsOnCharacterFrame, characterFrameMs: m.sync.characterFrameMs, offset: { male: off, female: off }, orderByFacing: order };
}
{ // Shield Shockwave: 3x3 base and the approved 5x5 sheets (Grand Shockwave), behind + front
  const e = vfxEntry('vfx_vanguard_shield_shockwave'); const e5 = vfxEntry('vfx_vanguard_shield_shockwave_5x5'); const m = readJson(path.join(root, e.metadata));
  const fp = m.footprints;
  const base = path.dirname(e.metadata);
  const lay = (k) => ({ behind: copyVfx(`${base}/${fp[k].layers.behind.file}`, `shield_shockwave_${k}_behind_8f.png`, fp[k].layers.behind.sha256), front: copyVfx(`${base}/${fp[k].layers.front.file}`, `shield_shockwave_${k}_front_8f.png`, fp[k].layers.front.sha256) });
  if (!e5) throw new Error('5x5');
  vfx.shield_shockwave = { id: e.id, revision: e.revision, frameWidth: m.frameSize.width, frameHeight: m.frameSize.height, frames: m.frameCount, frameMs: m.frameMs, layersByFootprint: { '3x3': lay('3x3'), '5x5': lay('5x5') },
    anchor: { x: m.anchor.x, y: m.anchor.y }, startsOnFrame: m.sync.vfxStartsOnCharacterFrame, characterFrameMs: m.sync.characterFrameMs, offset: { male: m.attach.offset, female: m.attach.offset } };
}
for (const [key, id] of [['war_cry', 'vfx_vanguard_war_cry_aura'], ['iron_will', 'vfx_vanguard_iron_will_aura']]) {
  const e = vfxEntry(id); const m = readJson(path.join(root, e.metadata));
  const pieces = typeof m.pieces === 'string' ? JSON.parse(m.pieces) : m.pieces;
  const attach = typeof m.attach === 'string' ? JSON.parse(m.attach) : m.attach;
  const hashes = e.sheetSha256 ?? {};
  const out = {};
  for (const p of ['bodyBehind', 'ground', 'bodyFront']) out[p] = copyVfx(e.sheets[p], `${key}_aura_${p === 'bodyBehind' ? 'body_behind' : p === 'ground' ? 'ground' : 'body_front'}.png`, hashes[p]);
  vfx[`${key}_aura`] = { id: e.id, revision: e.revision, frameWidth: m.frameSize.width, frameHeight: m.frameSize.height, frames: m.frameCount, frameMs: m.frameMs, loop: m.loop === true, pieces: out,
    perStance: Object.fromEntries(Object.entries(attach.perStance).map(([k, v]) => [k.replace('sword-shield', 'sword_shield'), { body: v.body, ground: v.ground }])) };
  void pieces;
}

const out = {
  schema: 'xenoblight/vanguard-assets@1', exportedAt: new Date().toISOString(),
  note: 'GENERATED from the Sprite Forge approved registry (export_vanguard.mjs). Do not edit by hand; re-export instead.',
  source: { manifestRecords: vanguard.length, vfx: Object.values(vfx).map((v) => `${v.id} r${v.revision}`), revisionsAbove1: versions },
  frame: { width: 64, height: 64 }, walk: { frameMs: 125, framesPerDirection: 6, rows: DIR8 }, standing: { order: DIR8 },
  animations, casts, missingCasts, variants, vfx,
};
const outFile = path.join(game, 'src/assets/vanguardAssets.generated.json');
fs.writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');
console.log(`variants ${variants.length}; files written ${report.written}, already there ${report.kept}; ${Object.keys(animations).length} combat animations; ${Object.keys(vfx).length} VFX entries`);
console.log(JSON.stringify(animations).slice(0, 1500));
console.log('revisions above 1:', Object.keys(versions).length, Object.keys(versions).slice(0, 4));
console.log('cast clips:', JSON.stringify(casts));
console.log('missing cast sets:', JSON.stringify(missingCasts));
