// Imports the supplied sound effects (art-source/audio/sfx/source/*.mp3, original Thai file names - never changed)
// into the files the game loads (public/assets/audio/sfx/<id>.mp3). The audio is NOT re-encoded: every runtime file is
// a byte-for-byte copy under an English id, so nothing is lost and nothing can clip that did not before.
//
// Each sound is also measured (decoded with ffmpeg to mono PCM) and the numbers are written to
// src/audio/sfxAssets.generated.json:
//   durationMs  length of the file
//   onsetMs     where the sound becomes audible (25 % of its own peak) - playback starts here, the silence is skipped
//   peakMs      where it is loudest (an impact) - impact sounds are placed so this moment lands on the animation's frame
//   endMs       where it stops being audible (the files often end in silence): playback and the voice count end here
//   peak        its highest sample (0-1): the catalog's per-sound gain evens the levels out
//
// Generated sounds (GENERATED below: made with ElevenLabs, mixed and mastered for the game - see
// art-source/audio/sfx/generated/README.md) have a WAV master instead. They ARE encoded: to OGG Vorbis (q6, the
// game's file) plus an AAC .m4a copy that is loaded only where OGG Vorbis cannot be decoded (Safari before 18.4).
// Their masters are trimmed to the sound with short edge fades, so the whole file plays: onsetMs 0, endMs = durationMs.
//
// Usage: FFMPEG="C:\path\to\ffmpeg.exe" node tools/import-sfx.mjs      (or ffmpeg on PATH; libvorbis needed)
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const sourceDir = path.join(root, 'art-source', 'audio', 'sfx', 'source');
const outDir = path.join(root, 'public', 'assets', 'audio', 'sfx');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';

/** English id -> the supplied file. */
const SOUNDS = {
  monster_voidmite_attack: 'เสียงแมลงโจมตี.mp3',
  monster_voidmite_hit: 'เสียงแมลงโดนโจมตี.mp3',
  monster_voidmite_death: 'เสียงแมลงตาย.mp3',
  monster_avian_attack: 'เสียงนกโจมตี.mp3',
  monster_avian_hit: 'เสียงนกโดนตี.mp3',
  monster_avian_death: 'เสียงนกตาย.mp3',
  monster_wolf_attack: 'เสียงMutantWolfโจมตี.mp3',
  monster_wolf_hit: 'เสียงMutantWolfโดนโจมตี.mp3',
  monster_wolf_death: 'เสียงMutantWolfตาย.mp3',
  monster_boar_attack: 'เสียงหมูป่าโจมตี.mp3',
  monster_boar_hit: 'เสียงหมูป่าโดนโจมตี.mp3',
  monster_boar_death: 'เสียงหมูป่าตาย.mp3',
  attack_unarmed: 'เสียงต่อย.mp3',
  attack_dagger: 'เสียงโจมตีDrifter.mp3',
  attack_greatsword: 'เสียงโจมตีดาบใหญ่.mp3',
  attack_sword_shield: 'เสียงโจมตีดาบโล่.mp3',
  hit_male: 'เสียงผู้ชายโดนโจมตี.mp3',
  hit_female: 'เสียงผู้หญิงโดนโจมตี.mp3',
  skill_power_thrust: 'เสียงท่าสกิลโจมตีDrifter.mp3',
  heal: 'เสียงเอฟเฟคฮิล.mp3',
  skill_cleaving_strike: 'เสียงท่าสกิลCleaving Strike.mp3',
  skill_crescent_slash: 'เสียงสกิลCrescent Slash.mp3',
  skill_earthshatter: 'เสียงสกิลEarthshatter.mp3',
  skill_shield_bash: 'เสียงสกิลShieldBash.mp3',
  skill_sword_tempest: 'เสียงสกิลSword Tempest.mp3',
  skill_shield_shockwave_slam: 'เสียงสกิลShield Shockwave.mp3',
  skill_shield_shockwave_lightning: 'เสียงสกิลสายฟ้าShield Shockwave.mp3',
  cast_stomp: 'เสียงกระทืบพื้น.mp3',
  shield_tap: 'เสียงเคาะโล่.mp3',
  party_buff: 'เสียงสกิลบัพ.mp3',
};

/** English id -> its WAV master (art-source/audio/sfx/generated/masters). */
const GENERATED_DIR = path.join(root, 'art-source', 'audio', 'sfx', 'generated', 'masters');
const GENERATED = {
  monster_mutant_deer_attack: 'monster_mutant_deer_attack.wav',
  monster_mutant_deer_hit: 'monster_mutant_deer_hit.wav',
  monster_mutant_deer_death: 'monster_mutant_deer_death.wav',
  monster_undead_farmer_attack: 'monster_undead_farmer_attack.wav',
  monster_undead_farmer_hit: 'monster_undead_farmer_hit.wav',
  monster_undead_farmer_death: 'monster_undead_farmer_death.wav',
  monster_mutated_soldier_attack: 'monster_mutated_soldier_attack.wav',
  monster_mutated_soldier_hit: 'monster_mutated_soldier_hit.wav',
  monster_mutated_soldier_death: 'monster_mutated_soldier_death.wav',
  monster_giant_land_jellyfish_attack: 'monster_giant_land_jellyfish_attack.wav',
  monster_giant_land_jellyfish_hit: 'monster_giant_land_jellyfish_hit.wav',
  monster_giant_land_jellyfish_death: 'monster_giant_land_jellyfish_death.wav',
  monster_mutant_crocodile_attack: 'monster_mutant_crocodile_attack.wav',
  monster_mutant_crocodile_hit: 'monster_mutant_crocodile_hit.wav',
  monster_mutant_crocodile_death: 'monster_mutant_crocodile_death.wav',
};

function encode(args) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (r.error) throw new Error(`cannot run ffmpeg (${ffmpeg}): ${r.error.message}`);
  if (r.status !== 0) throw new Error('ffmpeg failed');
}

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function measure(file) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 's16le', '-ac', '1', '-ar', '48000', '-'], { maxBuffer: 1 << 28 });
  if (r.error) throw new Error(`cannot run ffmpeg (${ffmpeg}): ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg failed on ${file}`);
  const pcm = r.stdout;
  const n = pcm.length / 2;
  let peak = 0;
  let peakAt = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.abs(pcm.readInt16LE(i * 2)) / 32768;
    if (v > peak) {
      peak = v;
      peakAt = i;
    }
  }
  let onset = 0;
  for (let i = 0; i < n; i++) {
    if (Math.abs(pcm.readInt16LE(i * 2)) / 32768 > peak * 0.25) {
      onset = i;
      break;
    }
  }
  // the last sample above 1 % of full scale (and at least a little after the peak)
  let end = n - 1;
  for (; end > peakAt; end--) if (Math.abs(pcm.readInt16LE(end * 2)) / 32768 > 0.01) break;
  const endMs = Math.min(Math.round(n / 48), Math.round(end / 48) + 40);
  return { durationMs: Math.round(n / 48), onsetMs: Math.round(onset / 48), peakMs: Math.round(peakAt / 48), endMs, peak: Math.round(peak * 100) / 100 };
}

const supplied = fs.readdirSync(sourceDir).filter((f) => f.toLowerCase().endsWith('.mp3')).sort();
const used = new Set(Object.values(SOUNDS));
const unmapped = supplied.filter((f) => !used.has(f));
if (unmapped.length) throw new Error(`supplied files without an id: ${unmapped.join(', ')}`);
fs.mkdirSync(outDir, { recursive: true });
const sounds = {};
for (const [id, source] of Object.entries(SOUNDS)) {
  const from = path.join(sourceDir, source);
  if (!fs.existsSync(from)) throw new Error(`missing source: ${source}`);
  const to = path.join(outDir, `${id}.mp3`);
  fs.copyFileSync(from, to);
  if (sha(to) !== sha(from)) throw new Error(`${id}: the copy differs`);
  sounds[id] = { file: `assets/audio/sfx/${id}.mp3`, source, bytes: fs.statSync(to).size, sha256: sha(to), ...measure(from) };
  const m = sounds[id];
  console.log(`${id.padEnd(34)} ${String(m.durationMs).padStart(5)} ms  onset ${String(m.onsetMs).padStart(4)}  peak ${m.peak.toFixed(2)} @ ${String(m.peakMs).padStart(4)}  <- ${source}`);
}
for (const [id, master] of Object.entries(GENERATED)) {
  const from = path.join(GENERATED_DIR, master);
  if (!fs.existsSync(from)) throw new Error(`missing master: ${master}`);
  const ogg = path.join(outDir, `${id}.ogg`);
  const m4a = path.join(outDir, `${id}.m4a`);
  // bitexact: no random stream serial / encoder tag, so re-importing gives the same bytes
  encode(['-i', from, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', '6', ogg]);
  encode(['-i', from, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', m4a]);
  const m = measure(ogg);
  sounds[id] = {
    file: `assets/audio/sfx/${id}.ogg`,
    fallbackFile: `assets/audio/sfx/${id}.m4a`,
    source: `generated/masters/${master}`,
    bytes: fs.statSync(ogg).size,
    sha256: sha(ogg),
    ...m,
    // the master is the sound itself (trimmed, faded at both ends): it plays whole
    onsetMs: 0,
    endMs: m.durationMs,
  };
  console.log(`${id.padEnd(40)} ${String(m.durationMs).padStart(5)} ms  peak ${m.peak.toFixed(2)} @ ${String(m.peakMs).padStart(4)}  <- ${master}`);
}
const out = {
  schema: 'xenoblight/sfx-assets@1',
  note: 'GENERATED by tools/import-sfx.mjs from art-source/audio/sfx/source and art-source/audio/sfx/generated/masters. Do not edit by hand; re-import instead.',
  format: 'mp3 (the supplied files, copied unchanged); ogg + m4a fallback (the generated sounds, encoded from their WAV masters)',
  count: Object.keys(sounds).length,
  sounds,
};
fs.writeFileSync(path.join(root, 'src/audio/sfxAssets.generated.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${out.count} sounds imported`);
