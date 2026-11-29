import Phaser from 'phaser';
import { masterGain, musicGain, type AudioLevels } from '../settings/AudioLevels';
import { getAudioLevels, onAudioLevelsChange } from '../settings/AudioSetting';
import { BGM_FILES, BgmDirector, bgmFormats, bgmForScene, type BgmOutput, type BgmTrackId } from './BgmRules';

/**
 * Background music on Phaser's sound manager: its audio context, its unlock after the first key / click / touch, its
 * pause while the game is in the background and its master stage (which carries Master Volume and Mute, so later
 * sound effects follow them too). The rules are in BgmRules; this file only carries out the director's commands.
 *
 * One voice: a looping buffer source (the Web Audio loop is sample-exact - no gap at the loop point) -> its fade gain
 * -> the music channel gain (Music Volume) -> Phaser's master stage. Fades and volume changes are scheduled on the
 * audio clock, so a busy frame (a map being built) cannot make them stutter.
 *
 * Tracks are fetched and decoded when a screen first asks for them and dropped again when they are no longer wanted
 * (three minutes of decoded stereo is about 70 MB).
 */

/** Time constant (seconds) of a volume / mute change: it settles within about 30 ms - no zipper noise, no click. */
const LEVEL_TIME_CONSTANT = 0.01;

interface Voice {
  track: BgmTrackId;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export interface BgmSnapshot {
  wanted: BgmTrackId | null;
  playing: BgmTrackId | null;
  fadeLevel: number;
  /** Music voices that exist right now (0 or 1). */
  voices: number;
  /** Voices started / stopped since the game started. */
  started: number;
  stopped: number;
  /** Tracks whose decoded data is in memory. */
  loaded: BgmTrackId[];
  /** Playback position of the voice within its track, in seconds (null: no voice). */
  position: number | null;
  /** Length of the playing track, in seconds (null: no voice). */
  duration: number | null;
  unlocked: boolean;
  contextState: string;
  masterGain: number;
  musicGain: number;
}

class BgmPlayer implements BgmOutput {
  private readonly context: AudioContext;
  private readonly channel: GainNode;
  private readonly buffers = new Map<BgmTrackId, AudioBuffer>();
  private readonly director = new BgmDirector(this);
  private voice: Voice | null = null;
  private voiceStartedAt = 0;
  private started = 0;
  private stopped = 0;
  private lastTime: number;

  constructor(
    private readonly manager: Phaser.Sound.WebAudioSoundManager,
    private readonly canPlayOgg: boolean,
  ) {
    this.context = manager.context;
    this.channel = this.context.createGain();
    this.channel.connect(manager.destination);
    this.lastTime = this.context.currentTime;
    const levels = getAudioLevels();
    this.channel.gain.value = musicGain(levels);
    manager.masterVolumeNode.gain.value = masterGain(levels);
  }

  request(track: BgmTrackId | null): void {
    this.advance();
    this.director.request(track);
  }

  /** Once per game step: the audio clock and the unlock state. */
  step(): void {
    this.advance();
    this.director.setUnlocked(!this.manager.locked);
  }

  /**
   * Brings the director up to the audio clock (fades stand still while the context is suspended). Called before
   * anything else is told to the director, so a fade it starts is timed from this very moment - a voice is never
   * stopped before its fade-out has reached silence.
   */
  private advance(): void {
    const now = this.context.currentTime;
    this.director.update((now - this.lastTime) * 1000);
    this.lastTime = now;
  }

  /** Master Volume / Mute on Phaser's master stage, Music Volume on the music channel - while the music plays. */
  applyLevels(levels: AudioLevels): void {
    const now = this.context.currentTime;
    this.manager.masterVolumeNode.gain.setTargetAtTime(masterGain(levels), now, LEVEL_TIME_CONSTANT);
    this.channel.gain.setTargetAtTime(musicGain(levels), now, LEVEL_TIME_CONSTANT);
  }

  destroy(): void {
    this.stop();
    this.buffers.clear();
    this.channel.disconnect();
  }

  snapshot(): BgmSnapshot {
    const duration = this.voice?.source.buffer?.duration ?? null;
    return {
      wanted: this.director.wanted,
      playing: this.director.playing,
      fadeLevel: this.director.fadeLevel,
      voices: this.voice ? 1 : 0,
      started: this.started,
      stopped: this.stopped,
      loaded: [...this.buffers.keys()],
      position: this.voice && duration ? (this.context.currentTime - this.voiceStartedAt) % duration : null,
      duration,
      unlocked: !this.manager.locked,
      contextState: this.context.state,
      masterGain: this.manager.masterVolumeNode.gain.value,
      musicGain: this.channel.gain.value,
    };
  }

  // --- BgmOutput (the director's commands) ---

  load(track: BgmTrackId): void {
    this.fetchTrack(track).then(
      (buffer) => {
        this.buffers.set(track, buffer);
        this.advance();
        this.director.loaded(track, true);
      },
      (error: unknown) => {
        console.warn(`[bgm] ${track} could not be loaded`, error);
        this.advance();
        this.director.loaded(track, false);
      },
    );
  }

  start(track: BgmTrackId): void {
    this.stop(); // never a second voice
    const buffer = this.buffers.get(track);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = this.context.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(this.channel);
    source.start();
    this.voice = { track, source, gain };
    this.voiceStartedAt = this.context.currentTime;
    this.started++;
  }

  fade(from: number, to: number, ms: number): void {
    if (!this.voice) return;
    const level = this.voice.gain.gain;
    const now = this.context.currentTime;
    level.cancelScheduledValues(now);
    level.setValueAtTime(from, now);
    level.linearRampToValueAtTime(to, now + ms / 1000);
  }

  stop(): void {
    const voice = this.voice;
    if (!voice) return;
    this.voice = null;
    this.stopped++;
    try {
      voice.source.stop();
    } catch {
      // already stopped
    }
    voice.source.disconnect();
    voice.gain.disconnect();
  }

  release(track: BgmTrackId): void {
    this.buffers.delete(track);
  }

  private async fetchTrack(track: BgmTrackId): Promise<AudioBuffer> {
    let failure: unknown = new Error('no playable format');
    for (const extension of bgmFormats(this.canPlayOgg)) {
      try {
        const response = await fetch(`${BGM_FILES[track]}.${extension}`);
        if (!response.ok) throw new Error(`${response.status} ${response.url}`);
        const data = await response.arrayBuffer();
        // callback form: older Safari has no promise form
        return await new Promise<AudioBuffer>((resolve, reject) => this.context.decodeAudioData(data, resolve, reject));
      } catch (error) {
        failure = error;
      }
    }
    throw failure;
  }
}

let player: BgmPlayer | null = null;

/**
 * Starts the music system for a game (once, from main.ts). Without Web Audio there is no music and no error. A page
 * that never calls this (the standalone map editor) stays silent: `playSceneBgm` does nothing there.
 */
export function installBgm(game: Phaser.Game): void {
  if (player || !(game.sound instanceof Phaser.Sound.WebAudioSoundManager)) return;
  const bgm = new BgmPlayer(game.sound, game.device.audio.ogg);
  player = bgm;
  const step = (): void => bgm.step();
  const offLevels = onAudioLevelsChange((levels) => bgm.applyLevels(levels));
  game.events.on(Phaser.Core.Events.STEP, step);
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    game.events.off(Phaser.Core.Events.STEP, step);
    offLevels();
    bgm.destroy();
    if (player === bgm) player = null;
  });
}

/** A screen says what it is (`scene`: its scene key; `mapId`: the map of the game scene): its music takes over. */
export function playSceneBgm(scene: string, mapId?: string): void {
  player?.request(bgmForScene(scene, mapId));
}

/** What the music is doing (debugging / automated checks). null: no music system on this page. */
export function bgmSnapshot(): BgmSnapshot | null {
  return player?.snapshot() ?? null;
}
