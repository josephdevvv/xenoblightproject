// Encodes the background-music sources (art-source/audio/bgm/*.wav) into the files the game loads
// (public/assets/audio/bgm/): OGG Vorbis, plus an AAC (.m4a) copy for browsers that cannot decode OGG Vorbis
// (iOS / macOS Safari before 18.4). The sources are never changed.
//
// Usage: node tools/encode-bgm.mjs            (every track; ffmpeg from PATH)
//        node tools/encode-bgm.mjs ashen_zone (only the named tracks - the other encoded files are left untouched)
//        FFMPEG="C:\path\to\ffmpeg.exe" node tools/encode-bgm.mjs
// ffmpeg must have the libvorbis encoder (ffmpeg -encoders | findstr vorbis).
//
// Loop preparation (the only change to the music): the silent lead-in is cut and both ends get a few milliseconds of
// fade, so the last sample and the first one meet at zero - no gap and no click where the track loops.
import { spawnSync } from 'node:child_process';
import { mkdirSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const sourceDir = join(root, 'art-source', 'audio', 'bgm');
const outDir = join(root, 'public', 'assets', 'audio', 'bgm');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';

/** `leadIn`: seconds of silence cut from the start (measured per source; see art-source/audio/bgm/README.md). */
const TRACKS = [
  { source: 'MainMenuBGM.wav', out: 'main_menu', leadIn: 0.15 },
  { source: 'DawnKeepBGM.wav', out: 'dawnkeep', leadIn: 0.15 },
  // (this master starts on the music itself - no silent lead-in to cut)
  { source: 'AshenZoneBGM.wav', out: 'ashen_zone', leadIn: 0 },
];
/** Tracks named on the command line (none: all of them). */
const only = process.argv.slice(2);
for (const name of only) if (!TRACKS.some((t) => t.out === name)) throw new Error('unknown track: ' + name);
const EDGE_FADE_IN = 0.005;
const EDGE_FADE_OUT = 0.02;
/** libvorbis VBR quality 6 (about 192 kbit/s nominal, stereo 48 kHz); AAC-LC 192 kbit/s for the fallback. */
const VORBIS_QUALITY = '6';
const AAC_BITRATE = '192k';

/** Length of a PCM WAV in seconds, read from its header. */
function wavSeconds(path) {
  const fd = openSync(path, 'r');
  try {
    const head = Buffer.alloc(12);
    readSync(fd, head, 0, 12, 0);
    if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`not a WAV file: ${path}`);
    let pos = 12;
    let byteRate = 0;
    const chunk = Buffer.alloc(8);
    while (readSync(fd, chunk, 0, 8, pos) === 8) {
      const id = chunk.toString('ascii', 0, 4);
      const size = chunk.readUInt32LE(4);
      if (id === 'fmt ') {
        const fmt = Buffer.alloc(16);
        readSync(fd, fmt, 0, 16, pos + 8);
        byteRate = fmt.readUInt32LE(8);
      } else if (id === 'data') {
        if (!byteRate) throw new Error(`no fmt chunk before data: ${path}`);
        return size / byteRate;
      }
      pos += 8 + size + (size & 1);
    }
    throw new Error(`no data chunk: ${path}`);
  } finally {
    closeSync(fd);
  }
}

function run(args) {
  const result = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (result.error) throw new Error(`cannot run ffmpeg (${ffmpeg}): ${result.error.message}`);
  if (result.status !== 0) throw new Error(`ffmpeg failed (${result.status})`);
}

mkdirSync(outDir, { recursive: true });
for (const track of TRACKS) {
  if (only.length && !only.includes(track.out)) continue;
  const source = join(sourceDir, track.source);
  const seconds = wavSeconds(source) - track.leadIn;
  const filter = [
    `atrim=start=${track.leadIn}`,
    'asetpts=PTS-STARTPTS',
    `afade=t=in:st=0:d=${EDGE_FADE_IN}`,
    `afade=t=out:st=${(seconds - EDGE_FADE_OUT).toFixed(6)}:d=${EDGE_FADE_OUT}`,
  ].join(',');
  const common = ['-i', source, '-af', filter, '-map_metadata', '-1', '-vn'];
  const ogg = join(outDir, `${track.out}.ogg`);
  const m4a = join(outDir, `${track.out}.m4a`);
  run([...common, '-c:a', 'libvorbis', '-q:a', VORBIS_QUALITY, ogg]);
  run([...common, '-c:a', 'aac', '-b:a', AAC_BITRATE, '-movflags', '+faststart', m4a]);
  for (const file of [ogg, m4a]) {
    const bytes = statSync(file).size;
    console.log(`${file.slice(root.length + 1)}  ${(bytes / 1048576).toFixed(2)} MB  ${Math.round((bytes * 8) / seconds / 1000)} kbit/s  ${seconds.toFixed(2)} s`);
  }
}
