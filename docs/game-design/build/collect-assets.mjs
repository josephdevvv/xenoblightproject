// Collects the book's images from the game's own art (read-only) into docs/game-design/assets/, at their ORIGINAL
// pixel size (1x). The book builder enlarges them with nearest-neighbour when it embeds them, so these files stay the
// replaceable sources. Map screenshots are captured from the running game separately (assets/maps/, see README).
//
// Usage: node docs/game-design/build/collect-assets.mjs   (after extract-gamedata.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { blank, crop, frame, paste, readPng, trim, writePng } from './lib/png.mjs';

const here = import.meta.dirname;
const root = path.resolve(here, '..', '..', '..');
const pub = (url) => path.join(root, 'public', url);
const out = path.resolve(here, '..', 'assets');
const d = JSON.parse(fs.readFileSync(path.resolve(here, '..', 'data', 'implemented-values.json'), 'utf8'));
let count = 0;
const save = (rel, img) => {
  const file = path.join(out, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writePng(file, img);
  count++;
};
const copy = (rel, from) => {
  const file = path.join(out, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(from, file);
  count++;
};
/** The frame of a sheet row with the most opaque pixels (an effect's fullest moment). */
const fullest = (img, fw, fh, row, frames) => {
  let best = null;
  let bestN = -1;
  for (let f = 0; f < frames; f++) {
    const c = crop(img, f * fw, row * fh, fw, fh);
    let n = 0;
    for (let i = 3; i < c.data.length; i += 4) if (c.data[i]) n++;
    if (n > bestN) {
      bestN = n;
      best = c;
    }
  }
  return best;
};

// ---- characters: standing front (S) frame of the static 4 x 2 sheet (order S SE E NE / N NW W SW)
const standing = (spriteId) => {
  const e = d.art.sprites[spriteId];
  if (!e) throw new Error(`no sprite ${spriteId}`);
  return frame(readPng(pub(e.standing)), 64, 64, 0, 4);
};
for (const gender of ['male', 'female']) {
  for (const hair of d.appearance.starterHairstyles[gender]) {
    for (const colour of d.appearance.starterHairColors[hair]) {
      save(`characters/drifter/${gender}_${hair}_${colour}.png`, standing(`char_${gender}_${hair}_${colour}_drifter`));
      save(`characters/vanguard/${gender}_${hair}_${colour}.png`, standing(`char_${gender}_${hair}_${colour}_vanguard`));
    }
  }
}
// combat stances and casts (row 0 = SE), a representative look per gender
const looks = { male: 'mohawk_blonde', female: 'straight_bangs_blonde' };
const vanguardFolder = (gender, look) => `assets/characters/${gender}/vanguard/${look.replace(/^mohawk/, 'spike')}/combat/`;
for (const [gender, look] of Object.entries(looks)) {
  const base = vanguardFolder(gender, look);
  for (const clip of ['greatsword_combat_stance', 'sword_shield_combat_stance']) save(`characters/vanguard/${gender}_${clip}.png`, frame(readPng(pub(base + clip + '.png')), 64, 64, 0));
  for (const [clip, f] of [['greatsword_cast', 4], ['sword_shield_cast', 4]]) save(`characters/vanguard/${gender}_${clip}_frame5.png`, crop(readPng(pub(base + clip + '.png')), f * 64, 0, 64, 64));
}

// ---- monsters: idle (SE row) and the attack's contact frame
for (const [artId, art] of Object.entries(d.art.monsters)) {
  const id = Object.values(d.monsters).find((m) => m.art === artId)?.id ?? artId;
  const basePath = art.basePath.endsWith('/') ? art.basePath : art.basePath + '/';
  const idle = art.meta.actions.idle;
  save(`monsters/${id}_idle.png`, trim(crop(readPng(pub(basePath + idle.file)), 0, 0, idle.frameWidth, idle.frameHeight)));
  const atk = art.meta.actions.attack;
  const contact = (art.impactFrame ?? 4) - 1;
  save(`monsters/${id}_attack.png`, trim(crop(readPng(pub(basePath + atk.file)), contact * atk.frameWidth, 0, atk.frameWidth, atk.frameHeight)));
  const vfx = art.meta.vfx;
  save(`monsters/${id}_vfx.png`, trim(fullest(readPng(pub(basePath + vfx.file)), vfx.frameWidth, vfx.frameHeight, 0, vfx.frames)));
}

// ---- NPCs: the standing frame
for (const n of d.npcs) save(`npcs/${n.id}.png`, trim(frame(readPng(pub(n.url)), n.meta.frameWidth, n.meta.frameHeight, n.meta.standFrame, n.meta.columns)));

// ---- items: their icons as they are
for (const item of d.items) copy(`items/${item.id}.png`, pub(item.icon.url));

// ---- skill and passive icons
const drifterSheet = readPng(pub(d.art.drifterIcons.url));
const drifterCols = Math.floor(drifterSheet.width / d.art.drifterIcons.frameSize);
const vanguardSheet = readPng(pub(d.art.vanguardIcons.url));
const icon = (ref) => {
  if (typeof ref === 'string') {
    const f = d.art.drifterIcons.frames.find((x) => x.id === ref);
    return frame(drifterSheet, d.art.drifterIcons.frameSize, d.art.drifterIcons.frameSize, f.frame, drifterCols);
  }
  return frame(vanguardSheet, 32, 32, ref.frame, d.art.vanguardIcons.columns);
};
for (const s of Object.values(d.skills)) save(`skills/${s.id}.png`, icon(s.icon));
for (const [tree, def] of Object.entries(d.passives)) for (const n of def.nodes) save(`passives/${tree}/${n.id}.png`, icon(n.icon));

// ---- VFX previews: each effect's fullest frame (row 0 = SE where a sheet has directions)
const v = d.vanguardVfx;
/** Layers (back to front, `null` = the character) stacked frame by frame; the fullest stacked frame is kept. */
const layered = (name, urls, fw, fh, frames, bodyId = 'char_male_mohawk_blonde_vanguard') => {
  const sheets = urls.map((u) => (u ? readPng(pub(u)) : null));
  const body = standing(bodyId);
  let best = null;
  let bestN = -1;
  for (let f = 0; f < frames; f++) {
    const c = blank(fw, fh);
    for (const s of sheets) paste(c, s ? crop(s, f * fw, 0, fw, fh) : body, s ? 0 : Math.round((fw - 64) / 2), s ? 0 : Math.round((fh - 64) / 2));
    let n = 0;
    for (let i = 3; i < c.data.length; i += 4) if (c.data[i]) n++;
    if (n > bestN) {
      bestN = n;
      best = c;
    }
  }
  save(`vfx/${name}.png`, trim(best));
};
const vfx = (name, url, fw, fh, frames) => layered(name, [url], fw, fh, frames);
vfx('cleaving_strike', v.cleaving_strike.sheet, v.cleaving_strike.frameWidth, v.cleaving_strike.frameHeight, v.cleaving_strike.frames);
vfx('crescent_slash', v.crescent_slash.sheet, v.crescent_slash.frameWidth, v.crescent_slash.frameHeight, v.crescent_slash.frames);
layered('earthshatter', [v.earthshatter.layers.behind, v.earthshatter.layers.front], v.earthshatter.frameWidth, v.earthshatter.frameHeight, v.earthshatter.frames);
vfx('shield_bash', v.shield_bash.sheet, v.shield_bash.frameWidth, v.shield_bash.frameHeight, v.shield_bash.frames);
vfx('sword_tempest', v.sword_tempest.sheets['3x1'], v.sword_tempest.frameWidth, v.sword_tempest.frameHeight, v.sword_tempest.frames);
vfx('sword_tempest_3x2', v.sword_tempest.sheets['3x2'], v.sword_tempest.frameWidth, v.sword_tempest.frameHeight, v.sword_tempest.frames);
for (const fp of ['3x3', '5x5']) {
  const l = v.shield_shockwave.layersByFootprint[fp];
  layered(fp === '3x3' ? 'shield_shockwave' : 'shield_shockwave_5x5', [l.behind, l.front], v.shield_shockwave.frameWidth, v.shield_shockwave.frameHeight, v.shield_shockwave.frames);
}
for (const aura of ['war_cry_aura', 'iron_will_aura']) {
  const p = v[aura].pieces;
  layered(aura, [p.ground, p.bodyBehind, null, p.bodyFront], v[aura].frameWidth, v[aura].frameHeight, v[aura].frames);
}
{
  const meta = JSON.parse(fs.readFileSync(pub('assets/vfx/player/skills/drifter_red_stab/vfx_drifter_red_stab_metadata.json'), 'utf8'));
  const fw = meta.frameWidth ?? meta.frameSize?.width ?? 64;
  const fh = meta.frameHeight ?? meta.frameSize?.height ?? 64;
  const img = readPng(pub('assets/vfx/player/skills/drifter_red_stab/vfx_drifter_red_stab_4dir.png'));
  save('vfx/power_thrust_red_stab.png', trim(fullest(img, fw, fh, 0, Math.floor(img.width / fw))));
}
// shared heal: 8 frames of 64 x 80, behind and front layers around the character
layered('heal_green', ['assets/vfx/shared/heal_green/heal_green_behind_sheet.png', null, 'assets/vfx/shared/heal_green/heal_green_front_sheet.png'], 64, 80, 8, 'char_male_mohawk_blonde_drifter');
{
  const img = readPng(pub('assets/vfx/player/combat/impact.png'));
  save('vfx/impact.png', trim(fullest(img, img.height, img.height, 0, Math.floor(img.width / img.height))));
}

// ---- environment objects (a selection per map) and the warp portal
const env = new Map(d.art.environment.assets.map((a) => [a.id, a]));
for (const id of ['ashen_house_stone', 'ashen_house_timber', 'ashen_monument', 'ashen_bell_tower', 'ashen_dead_tree_a', 'ashen_cart_a', 'dk2_fountain', 'dk2_church', 'dk2_keep', 'dk2_inn', 'dk2_house_timber', 'dk2_stall_a', 'dk2_gate', 'dk2_oak_a']) {
  const a = env.get(id);
  if (!a) throw new Error(`no environment asset ${id}`);
  save(`environment/${id}.png`, trim(readPng(pub(a.texture.path))));
}
save('environment/golden_warp_portal.png', trim(frame(readPng(pub('assets/world/portal/golden/golden_portal_se_loop_12f.png')), 64, 128, 0)));
copy('ui/xenoblight_logo.png', path.join(root, 'public/icons/XENOBLIGHT_512x512.png'));

console.log(`${count} images -> ${path.relative(root, out)}`);
