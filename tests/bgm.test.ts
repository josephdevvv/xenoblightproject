import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { BGM_FADE_MS, BGM_FILES, BgmDirector, bgmFormats, bgmForMap, bgmForScene, CATEGORY_BGM, MAP_BGM, type BgmOutput, type BgmTrackId } from '../src/audio/BgmRules';
import { SCENES } from '../src/config/constants';
import { AUDIO_VOLUME, clampVolume, DEFAULT_AUDIO_LEVELS, masterGain, musicGain, readAudioLevels, sfxGain, volumeGain } from '../src/settings/AudioLevels';
import { getAudioLevels, onAudioLevelsChange, setAudioLevels, useAudioStorage } from '../src/settings/AudioSetting';
import { loadSettings, saveSettings, SETTINGS_STORAGE_KEY, type SettingsStorage } from '../src/settings/SettingsStore';
import { setUiScale, useUiScaleStorage } from '../src/settings/UiScaleSetting';
import { findMissingTranslations, translate } from '../src/i18n';
import { MAP_CATEGORIES, MAP_REGISTRY, mapCategory } from '../src/world/loading/MapRegistry';
import { WINDOW_SPACE } from '../src/ui/layout/UiScale';

const read = (f: string): string => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const memory = (): SettingsStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

/** The audio side as the director sees it: records every command and counts the voices that exist. */
class FakeAudio implements BgmOutput {
  readonly log: string[] = [];
  readonly loading = new Set<BgmTrackId>();
  readonly decoded = new Set<BgmTrackId>();
  voice: BgmTrackId | null = null;
  voices = 0;
  maxVoices = 0;
  starts = 0;

  load(track: BgmTrackId): void {
    assert.ok(!this.loading.has(track), `${track} is not loaded twice at once`);
    this.loading.add(track);
    this.log.push(`load ${track}`);
  }
  start(track: BgmTrackId): void {
    assert.equal(this.voices, 0, 'a voice starts only when none exists');
    assert.ok(this.decoded.has(track), `${track} is decoded before it starts`);
    this.voice = track;
    this.voices++;
    this.starts++;
    this.maxVoices = Math.max(this.maxVoices, this.voices);
    this.log.push(`start ${track}`);
  }
  fade(from: number, to: number, ms: number): void {
    assert.ok(this.voice, 'a fade needs a voice');
    this.log.push(`fade ${from.toFixed(2)}>${to} ${Math.round(ms)}`);
  }
  stop(): void {
    assert.equal(this.voices, 1, 'only an existing voice is stopped');
    this.voice = null;
    this.voices--;
    this.log.push('stop');
  }
  release(track: BgmTrackId): void {
    assert.notEqual(this.voice, track, 'the playing track is never released');
    this.decoded.delete(track);
    this.log.push(`release ${track}`);
  }
  /** The fetch + decode finishes. */
  finish(director: BgmDirector, track: BgmTrackId, ok = true): void {
    assert.ok(this.loading.delete(track), `${track} was being loaded`);
    if (ok) this.decoded.add(track);
    director.loaded(track, ok);
  }
  take(): string[] {
    return this.log.splice(0);
  }
}

const setup = (): { audio: FakeAudio; director: BgmDirector } => {
  const audio = new FakeAudio();
  return { audio, director: new BgmDirector(audio) };
};

test('BGM rules: the menu and character creation share a track, Dawnkeep has its own, Ashen maps share their category\'s, any other map is silent', () => {
  assert.equal(bgmForScene(SCENES.MainMenu), 'main_menu');
  assert.equal(bgmForScene(SCENES.CharacterCreation), 'main_menu', 'the same track: it never restarts between the two');
  assert.equal(bgmForScene(SCENES.Game, 'dawnkeep'), 'dawnkeep');
  assert.equal(bgmForScene(SCENES.Game, 'ashen_crossroads'), 'ashen_zone', 'the Ashen category\'s track');
  assert.equal(bgmForScene(SCENES.Game, 'no_such_map'), null, 'a map without a track or a category: silent');
  assert.equal(bgmForScene(SCENES.Game), null);
  for (const id of ['toString', 'constructor', '__proto__', '']) assert.equal(bgmForScene(SCENES.Game, id), null, id);
  for (const scene of [SCENES.Boot, SCENES.System, SCENES.GameUI, SCENES.DebugOverlay, SCENES.MonsterPreview]) assert.equal(bgmForScene(scene, 'dawnkeep'), null, scene);
  // every map with music of its own is a real map
  for (const id of Object.keys(MAP_BGM)) assert.ok(MAP_REGISTRY[id], id);
  assert.ok(MAP_REGISTRY.dawnkeep && MAP_REGISTRY.ashen_crossroads);
  assert.equal(BGM_FADE_MS, 1000);
  // OGG first; the AAC copy only where OGG Vorbis cannot be decoded (or as the second try)
  assert.deepEqual(bgmFormats(true), ['ogg', 'm4a']);
  assert.deepEqual(bgmFormats(false), ['m4a']);
});

test('BGM director: nothing plays before the browser allows sound; the wanted track starts once it does', () => {
  const { audio, director } = setup();
  director.request('main_menu');
  assert.deepEqual(audio.take(), ['load main_menu'], 'fetched ahead of the first key / click / touch');
  audio.finish(director, 'main_menu');
  director.update(5000);
  assert.deepEqual(audio.take(), [], 'locked: no voice');
  assert.equal(director.playing, null);
  director.setUnlocked(true);
  assert.deepEqual(audio.take(), ['start main_menu', 'fade 0.00>1 1000']);
  director.setUnlocked(true);
  assert.deepEqual(audio.take(), []);
  // unlocked first, loaded later: starts when the data arrives
  const late = setup();
  late.director.setUnlocked(true);
  late.director.request('dawnkeep');
  assert.deepEqual(late.audio.take(), ['load dawnkeep']);
  late.audio.finish(late.director, 'dawnkeep');
  assert.deepEqual(late.audio.take(), ['start dawnkeep', 'fade 0.00>1 1000']);
  // the screen changed while it was locked: only the track wanted at the unlock plays
  const moved = setup();
  moved.director.request('main_menu');
  moved.audio.finish(moved.director, 'main_menu');
  moved.director.request(null);
  moved.director.setUnlocked(true);
  assert.equal(moved.audio.starts, 0);
  assert.deepEqual(moved.audio.take(), ['load main_menu', 'release main_menu']);
});

test('BGM director: Main Menu <-> Character Creation keeps the one voice - no restart, no second voice', () => {
  const { audio, director } = setup();
  director.setUnlocked(true);
  director.request(bgmForScene(SCENES.MainMenu));
  audio.finish(director, 'main_menu');
  director.update(400);
  assert.equal(director.fadeLevel, 0.4);
  audio.take();
  for (let i = 0; i < 20; i++) {
    director.request(bgmForScene(i % 2 ? SCENES.MainMenu : SCENES.CharacterCreation));
    director.update(100);
  }
  assert.deepEqual(audio.take(), [], 'nothing was asked of the audio side');
  assert.equal(audio.starts, 1);
  assert.equal(director.playing, 'main_menu');
  assert.equal(director.fadeLevel, 1);
});

test('BGM director: entering the world fades the menu track out over one second, then the map track fades in', () => {
  const { audio, director } = setup();
  director.setUnlocked(true);
  director.request('main_menu');
  audio.finish(director, 'main_menu');
  director.update(1000);
  audio.take();
  // a map without music: the menu track fades out and its data is dropped
  director.request(bgmForScene(SCENES.Game, 'no_such_map'));
  assert.deepEqual(audio.take(), ['fade 1.00>0 1000']);
  director.update(999);
  assert.equal(director.playing, 'main_menu', 'still fading');
  director.update(1);
  assert.deepEqual(audio.take(), ['stop', 'release main_menu']);
  assert.equal(director.playing, null);
  assert.equal(audio.decoded.size, 0);
  // Dawnkeep: loaded during the old track's fade, started only after it has stopped
  director.request('main_menu');
  audio.finish(director, 'main_menu');
  director.update(1000);
  audio.take();
  director.request(bgmForScene(SCENES.Game, 'dawnkeep'));
  assert.deepEqual(audio.take(), ['fade 1.00>0 1000', 'load dawnkeep']);
  audio.finish(director, 'dawnkeep');
  assert.deepEqual(audio.take(), [], 'the old voice still exists: no second one');
  director.update(1000);
  assert.deepEqual(audio.take(), ['stop', 'release main_menu', 'start dawnkeep', 'fade 0.00>1 1000']);
  director.update(1000);
  assert.equal(director.fadeLevel, 1);
  // leaving Dawnkeep for a map without music, and coming back before the fade has ended: it fades back in, no restart
  director.request(bgmForScene(SCENES.Game, 'no_such_map'));
  director.update(600);
  director.request(bgmForScene(SCENES.Game, 'dawnkeep'));
  assert.deepEqual(audio.take(), ['fade 1.00>0 1000', 'fade 0.40>1 600']);
  director.update(600);
  assert.equal(director.fadeLevel, 1);
  assert.equal(audio.starts, 3);
  assert.equal(audio.maxVoices, 1);
  // the data arrives after the old track has gone: it starts then
  director.request('main_menu');
  director.update(1000);
  assert.deepEqual(audio.take(), ['fade 1.00>0 1000', 'load main_menu', 'stop', 'release dawnkeep']);
  audio.finish(director, 'main_menu');
  assert.deepEqual(audio.take(), ['start main_menu', 'fade 0.00>1 1000']);
});

test('BGM director: restarts, map changes, respawns and returning to the menu never leave a second voice', () => {
  const tracks: (BgmTrackId | null)[] = ['main_menu', 'dawnkeep', null];
  let seed = 12345;
  const random = (n: number): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >>> 8) % n;
  };
  const { audio, director } = setup();
  for (let i = 0; i < 4000; i++) {
    const action = random(10);
    if (action < 4) director.request(tracks[random(3)]);
    else if (action < 7) director.update([0, 16, 250, 1000, 5000][random(5)]);
    else if (action === 7) director.setUnlocked(random(4) > 0);
    else if (audio.loading.size) audio.finish(director, [...audio.loading][random(audio.loading.size)], random(5) > 0);
    assert.ok(audio.voices <= 1);
    assert.equal(director.playing, audio.voice);
    assert.ok(director.fadeLevel >= 0 && director.fadeLevel <= 1);
    // only the wanted track and the one still fading out are kept in memory
    for (const track of audio.decoded) assert.ok(track === director.wanted || track === audio.voice, `${track} is still needed`);
  }
  assert.equal(audio.maxVoices, 1);
  assert.ok(audio.starts > 50, 'the run did play music');
  // it settles on the wanted track
  director.setUnlocked(true);
  director.request('dawnkeep');
  for (let i = 0; i < 4; i++) {
    for (const track of [...audio.loading]) audio.finish(director, track);
    director.update(1000);
  }
  assert.equal(audio.voice, 'dawnkeep');
  assert.equal(director.fadeLevel, 1);
  assert.deepEqual([...audio.decoded], ['dawnkeep']);
});

test('BGM director: a track that fails to load stays silent and is tried again the next time a screen asks', () => {
  const { audio, director } = setup();
  director.setUnlocked(true);
  director.request('dawnkeep');
  audio.finish(director, 'dawnkeep', false);
  director.update(1000);
  assert.deepEqual(audio.take(), ['load dawnkeep'], 'no retry loop, no voice');
  director.request('dawnkeep');
  assert.deepEqual(audio.take(), ['load dawnkeep']);
  audio.finish(director, 'dawnkeep');
  assert.deepEqual(audio.take(), ['start dawnkeep', 'fade 0.00>1 1000']);
});

test('Sound levels: steps of 10 within 0-100, a perceptual gain curve, mute silences the master stage', () => {
  assert.deepEqual(DEFAULT_AUDIO_LEVELS, { master: 100, music: 70, sfx: 80, muted: false });
  assert.equal(clampVolume(74, 50), 70);
  assert.equal(clampVolume(-20, 50), 0);
  assert.equal(clampVolume(250, 50), 100);
  for (const bad of [undefined, null, '80', NaN, Infinity, {}]) assert.equal(clampVolume(bad, 50), 50);
  assert.equal(volumeGain(0), 0);
  assert.equal(volumeGain(100), 1);
  assert.equal(volumeGain(50), 0.25);
  for (let p = AUDIO_VOLUME.min; p < AUDIO_VOLUME.max; p += AUDIO_VOLUME.step) assert.ok(volumeGain(p) < volumeGain(p + AUDIO_VOLUME.step));
  assert.equal(masterGain({ master: 100, music: 70, sfx: 80, muted: false }), 1);
  assert.equal(masterGain({ master: 100, music: 70, sfx: 80, muted: true }), 0);
  assert.equal(musicGain({ master: 10, music: 100, sfx: 0, muted: true }), 1, 'the music channel is its own stage');
  // SFX Volume: its own channel - the music setting never changes it, and it never changes the music
  assert.equal(sfxGain({ master: 10, music: 0, sfx: 100, muted: true }), 1);
  assert.equal(sfxGain({ master: 100, music: 100, sfx: 50, muted: false }), 0.25);
  assert.equal(sfxGain({ master: 100, music: 100, sfx: 0, muted: false }), 0);
  assert.equal(musicGain({ master: 100, music: 60, sfx: 0, muted: false }), musicGain({ master: 100, music: 60, sfx: 100, muted: false }));
  // a record saved before SFX Volume existed keeps working: the default is filled in
  assert.equal(readAudioLevels({ master: 100, music: 20, muted: false })!.sfx, 80);
  assert.equal(readAudioLevels(undefined), null);
  assert.equal(readAudioLevels('loud'), null);
  assert.deepEqual(readAudioLevels({ master: 44, muted: 'yes' }), { master: 40, music: 70, sfx: 80, muted: false });
});

test('Sound levels are saved in the player settings record, live, next to the other settings', () => {
  const store = memory();
  // never changed: nothing is written and the record keeps its shape
  assert.equal(loadSettings(store).audio, undefined);
  saveSettings({ language: 'en', uiScale: null, controlScheme: null }, store);
  assert.deepEqual(JSON.parse(store.data.get(SETTINGS_STORAGE_KEY)!), { version: 2, language: 'en' });
  saveSettings({ language: 'en', uiScale: 120, controlScheme: 'keyboard_only', audio: { master: 80, music: 30, sfx: 50, muted: true } }, store);
  assert.deepEqual(JSON.parse(store.data.get(SETTINGS_STORAGE_KEY)!), { version: 2, language: 'en', uiScale: 120, controlScheme: 'keyboard_only', audio: { master: 80, music: 30, sfx: 50, muted: true } });
  assert.deepEqual(loadSettings(store), { language: 'en', uiScale: 120, controlScheme: 'keyboard_only', audio: { master: 80, music: 30, sfx: 50, muted: true } });
  for (const raw of ['{"version":2,"language":"en","audio":7}', '{"version":2,"language":"en","audio":null}', 'not json']) {
    store.setItem(SETTINGS_STORAGE_KEY, raw);
    assert.equal(loadSettings(store).audio, undefined, raw);
  }
  // the live value: defaults until changed; a change is saved and announced at once; other settings are kept
  const s = memory();
  useAudioStorage(s);
  useUiScaleStorage(s);
  assert.deepEqual(getAudioLevels(), DEFAULT_AUDIO_LEVELS);
  const heard: unknown[] = [];
  const off = onAudioLevelsChange((levels) => heard.push(levels));
  setUiScale(125);
  assert.deepEqual(setAudioLevels({ music: 40 }), { master: 100, music: 40, sfx: 80, muted: false });
  setAudioLevels({ music: 40 });
  assert.equal(heard.length, 1, 'no change, no announcement');
  setAudioLevels({ muted: true });
  setAudioLevels({ master: 105 });
  assert.equal(heard.length, 2, 'already at the top');
  setAudioLevels({ master: 90 });
  assert.deepEqual(heard[2], { master: 90, music: 40, sfx: 80, muted: true });
  assert.deepEqual(loadSettings(s).audio, { master: 90, music: 40, sfx: 80, muted: true });
  assert.equal(loadSettings(s).uiScale, 125, 'the other settings stay');
  setUiScale(130);
  assert.deepEqual(loadSettings(s).audio, { master: 90, music: 40, sfx: 80, muted: true }, 'saving another setting keeps the sound levels');
  off();
  setAudioLevels({ muted: false });
  assert.equal(heard.length, 3);
  // a new session reads what was saved
  useAudioStorage(s);
  assert.deepEqual(getAudioLevels(), { master: 90, music: 40, sfx: 80, muted: false });
  useAudioStorage(null);
  useUiScaleStorage(null);
  assert.deepEqual(getAudioLevels(), DEFAULT_AUDIO_LEVELS, 'no storage: the defaults');
  useAudioStorage(null);
});

test('BGM files: OGG Vorbis (+ the AAC fallback) under public/, the WAV sources outside it', () => {
  for (const [track, base] of Object.entries(BGM_FILES)) {
    assert.match(base, /^assets\/audio\/bgm\/[a-z_]+$/, `${track}: relative to the page (the game is served from a sub-path)`);
    const ogg = fs.readFileSync(`public/${base}.ogg`);
    assert.equal(ogg.toString('latin1', 0, 4), 'OggS', `${track}.ogg`);
    assert.ok(ogg.subarray(0, 64).includes(Buffer.from('\x01vorbis', 'latin1')), `${track}.ogg is Vorbis`);
    const m4a = fs.readFileSync(`public/${base}.m4a`);
    assert.equal(m4a.toString('latin1', 4, 8), 'ftyp', `${track}.m4a`);
    assert.ok(ogg.length < 6 * 1024 * 1024 && m4a.length < 6 * 1024 * 1024, 'a few MB per track');
  }
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  assert.deepEqual(walk('public').filter((f) => /\.wav$/i.test(f)), [], 'no uncompressed audio is shipped');
  for (const source of ['MainMenuBGM.wav', 'DawnKeepBGM.wav']) assert.ok(fs.existsSync(`art-source/audio/bgm/${source}`), source);
  const tool = read('tools/encode-bgm.mjs');
  assert.match(tool, /\{ source: 'MainMenuBGM\.wav', out: 'main_menu', leadIn: [\d.]+ \}/);
  assert.match(tool, /\{ source: 'DawnKeepBGM\.wav', out: 'dawnkeep', leadIn: [\d.]+ \}/);
  assert.match(tool, /'-c:a', 'libvorbis', '-q:a', VORBIS_QUALITY/);
});

test('BGM wiring: one music system from main.ts, each screen asks for its track, the settings act while it plays', () => {
  const main = read('src/main.ts');
  assert.match(main, /GameCursor\.install\(game\);\n[\s\S]{0,200}?\n\s+installBgm\(game\);/);
  assert.match(read('src/scenes/MainMenuScene.ts'), /create\(\): void \{\n\s+this\.busy = false;\n\s+this\.message = null;\n\s+playSceneBgm\(SCENES\.MainMenu\);/);
  assert.match(read('src/scenes/CharacterCreationScene.ts'), /create\(\): void \{\n\s+playSceneBgm\(SCENES\.CharacterCreation\);/);
  // the world: asked on every start of the scene (a new game, a loaded save, a portal to another map, returning)
  const game = read('src/scenes/GameScene.ts');
  assert.match(game, /this\.mapId = startMapId\(data\);\n\s+playSceneBgm\(SCENES\.Game, this\.mapId\);/);
  for (const f of ['src/scenes/GameUIScene.ts', 'src/scenes/SystemScene.ts', 'src/scenes/BootScene.ts']) assert.doesNotMatch(read(f), /playSceneBgm/, f);
  // the standalone map editor never starts the music system
  assert.doesNotMatch(read('src/world/editor/standalone.ts'), /installBgm|audio\/Bgm/);
  const bgm = read('src/audio/Bgm.ts');
  // one voice, looping natively (sample-exact), fades on the audio clock
  assert.match(bgm, /start\(track: BgmTrackId\): void \{\n\s+this\.stop\(\); \/\/ never a second voice/);
  assert.match(bgm, /source\.loop = true;/);
  assert.equal(bgm.match(/createBufferSource\(\)/g)?.length, 1, 'voices are created in one place');
  assert.match(bgm, /level\.cancelScheduledValues\(now\);\n\s+level\.setValueAtTime\(from, now\);\n\s+level\.linearRampToValueAtTime\(to, now \+ ms \/ 1000\);/);
  // Phaser's sound manager: its context, its unlock, its master stage
  assert.match(bgm, /if \(player \|\| !\(game\.sound instanceof Phaser\.Sound\.WebAudioSoundManager\)\) return;/, 'installed once; no Web Audio: no music, no error');
  assert.match(bgm, /this\.director\.setUnlocked\(!this\.manager\.locked\);/);
  // the director is brought up to the audio clock before every event, so a fade is timed from the moment it starts
  assert.match(bgm, /request\(track: BgmTrackId \| null\): void \{\n\s+this\.advance\(\);\n\s+this\.director\.request\(track\);/);
  assert.match(bgm, /step\(\): void \{\n\s+this\.advance\(\);\n\s+this\.director\.setUnlocked\(!this\.manager\.locked\);/);
  assert.equal(bgm.match(/this\.advance\(\);\n\s+this\.director\.loaded\(track, (true|false)\);/g)?.length, 2);
  assert.match(bgm, /this\.channel\.connect\(manager\.destination\);/);
  assert.match(bgm, /this\.manager\.masterVolumeNode\.gain\.setTargetAtTime\(masterGain\(levels\), now, LEVEL_TIME_CONSTANT\);\n\s+this\.channel\.gain\.setTargetAtTime\(musicGain\(levels\), now, LEVEL_TIME_CONSTANT\);/);
  assert.match(bgm, /const offLevels = onAudioLevelsChange\(\(levels\) => bgm\.applyLevels\(levels\)\);/);
  assert.match(bgm, /fetch\(`\$\{BGM_FILES\[track\]\}\.\$\{extension\}`\)/, 'only the encoded files are loaded');
  // pure modules: no Phaser at runtime
  for (const f of ['src/audio/BgmRules.ts', 'src/settings/AudioLevels.ts', 'src/settings/AudioSetting.ts']) assert.doesNotMatch(read(f), /import Phaser|from 'phaser'/, f);
});

test('Settings window: sound rows on every screen, within the room a window has', () => {
  const settings = read('src/ui/SettingsWindow.ts');
  assert.match(settings, /const refreshMaster = volumeRow\(0, 'settings\.masterVolume', 'master'\);\n\s+const refreshMusic = volumeRow\(1, 'settings\.musicVolume', 'music'\);\n\s+const refreshSfx = volumeRow\(2, 'settings\.sfxVolume', 'sfx'\);\n\s+const soundY = audioRow\(3, 'settings\.soundLabel'\);/);
  assert.match(settings, /setAudioLevels\(\{ muted: !getAudioLevels\(\)\.muted \}\);/);
  assert.match(settings, /const height = HEIGHT \+ AUDIO_HEIGHT \+ scaleRow \+ controlsRow \+ \(options\.onSaveGame \? SAVE_HEIGHT : 0\);/);
  const constant = (name: string): number => Number(new RegExp(`const ${name} = (\\d+);`).exec(settings)?.[1]);
  const tallest = constant('HEIGHT') + constant('AUDIO_HEIGHT') + constant('SCALE_HEIGHT') + constant('CONTROLS_HEIGHT') + constant('SAVE_HEIGHT');
  assert.ok(tallest <= WINDOW_SPACE.height, `the tallest Settings window (${tallest}) fits the window space`);
  assert.equal(constant('AUDIO_HEIGHT'), 4 * constant('AUDIO_ROW'), 'Master, Music, SFX, Sound on / muted');
  const missing = findMissingTranslations();
  assert.deepEqual([missing.th, missing.en], [[], []]);
  for (const key of ['settings.masterVolume', 'settings.musicVolume', 'settings.sfxVolume', 'settings.soundLabel', 'settings.soundOn', 'settings.soundMuted'] as const) {
    assert.notEqual(translate('th', key), key);
    assert.notEqual(translate('en', key), key);
  }
});

// ----------------------------------------------------------------------------------------------- map categories

test('Ashen category BGM: registered once for the category; a map joins by its category in the map registry', () => {
  assert.deepEqual(MAP_CATEGORIES, ['ashen']);
  assert.deepEqual(CATEGORY_BGM, { ashen: 'ashen_zone' });
  assert.equal(BGM_FILES.ashen_zone, 'assets/audio/bgm/ashen_zone');
  assert.equal(MAP_REGISTRY.ashen_crossroads!.category, 'ashen');
  assert.equal(mapCategory('ashen_crossroads'), 'ashen');
  assert.equal(MAP_REGISTRY.dawnkeep!.category, undefined, 'Dawnkeep is not an Ashen map');
  assert.deepEqual([mapCategory('dawnkeep'), mapCategory('nowhere'), mapCategory(undefined), mapCategory('toString')], [null, null, null, null]);
  assert.equal(bgmForMap('ashen_crossroads'), 'ashen_zone');
  assert.equal(bgmForMap('dawnkeep'), 'dawnkeep', 'unchanged');
  assert.equal(bgmForScene(SCENES.MainMenu), 'main_menu', 'unchanged');
  // a FUTURE Ashen map needs only its category: no entry in the BGM rules
  const future = (id: string | undefined) => (id === 'ashen_wastes' || id === 'ashen_crossroads' ? ('ashen' as const) : null);
  assert.equal(bgmForMap('ashen_wastes', future), 'ashen_zone');
  assert.equal(bgmForMap('elsewhere', future), null);
  // a map's own track comes before its category
  assert.equal(bgmForMap('dawnkeep', () => 'ashen'), 'dawnkeep');
  // the encoded files exist in both formats; the WAV master is kept as the source and is not shipped
  for (const ext of ['ogg', 'm4a']) assert.ok(fs.statSync(path.join(process.cwd(), 'public', `${BGM_FILES.ashen_zone}.${ext}`)).size > 1_000_000, ext);
  assert.ok(fs.existsSync(path.join(process.cwd(), 'art-source/audio/bgm/AshenZoneBGM.wav')));
  assert.ok(!fs.readdirSync(path.join(process.cwd(), 'public/assets/audio/bgm')).some((f) => f.toLowerCase().endsWith('.wav')), 'no WAV in the shipped files');
  assert.match(fs.readFileSync(path.join(process.cwd(), 'tools/encode-bgm.mjs'), 'utf8'), /\{ source: 'AshenZoneBGM\.wav', out: 'ashen_zone', leadIn: 0 \},/);
});

test('Ashen category BGM: one voice - it plays on between Ashen maps without a restart, and fades when the category is left or entered', () => {
  const { audio, director } = setup();
  const future = (id: string | undefined) => (id === 'ashen_wastes' || id === 'ashen_crossroads' ? ('ashen' as const) : null);
  director.setUnlocked(true);
  // menu -> Ashen Crossroads: the menu track fades out, the Ashen track loads meanwhile and fades in after it
  director.request('main_menu');
  audio.finish(director, 'main_menu');
  director.update(1000);
  audio.take();
  director.request(bgmForScene(SCENES.Game, 'ashen_crossroads'));
  assert.deepEqual(audio.take(), ['fade 1.00>0 1000', 'load ashen_zone']);
  audio.finish(director, 'ashen_zone');
  director.update(1000);
  assert.deepEqual(audio.take(), ['stop', 'release main_menu', 'start ashen_zone', 'fade 0.00>1 1000']);
  director.update(1000);
  assert.deepEqual([director.playing, director.fadeLevel], ['ashen_zone', 1]);
  audio.take();
  // Ashen -> another Ashen map (and back, many times): the same track is asked for - nothing happens at all
  for (const map of ['ashen_wastes', 'ashen_crossroads', 'ashen_wastes', 'ashen_crossroads']) {
    director.request(bgmForMap(map, future));
    director.update(16);
  }
  assert.deepEqual(audio.take(), [], 'no stop, no start, no fade: it simply plays on');
  assert.deepEqual([director.playing, director.fadeLevel, audio.voice], ['ashen_zone', 1, 'ashen_zone']);
  // leaving the category (to Dawnkeep): the usual fade out, then Dawnkeep's track
  director.request(bgmForScene(SCENES.Game, 'dawnkeep'));
  assert.deepEqual(audio.take(), ['fade 1.00>0 1000', 'load dawnkeep']);
  audio.finish(director, 'dawnkeep');
  assert.deepEqual(audio.take(), [], 'never two voices');
  director.update(1000);
  assert.deepEqual(audio.take(), ['stop', 'release ashen_zone', 'start dawnkeep', 'fade 0.00>1 1000']);
  director.update(1000);
  audio.take();
  // ...and entering it again: Dawnkeep fades out, the Ashen track starts from its beginning and fades in
  director.request(bgmForScene(SCENES.Game, 'ashen_crossroads'));
  assert.deepEqual(audio.take(), ['fade 1.00>0 1000', 'load ashen_zone']);
  audio.finish(director, 'ashen_zone');
  director.update(1000);
  assert.deepEqual(audio.take(), ['stop', 'release dawnkeep', 'start ashen_zone', 'fade 0.00>1 1000']);
  // turning back at once: the track that is fading out simply fades back in (no restart)
  director.update(1000);
  audio.take();
  director.request(bgmForScene(SCENES.Game, 'dawnkeep'));
  director.update(400);
  director.request(bgmForScene(SCENES.Game, 'ashen_crossroads'));
  const back = audio.take();
  assert.ok(back.some((c) => c.startsWith('fade 0.60>1')), back.join(' | '));
  assert.ok(!back.includes('stop') && !back.some((c) => c.startsWith('start')));
});
