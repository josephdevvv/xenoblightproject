import Phaser from 'phaser';
import { sfxGain, type AudioLevels } from '../settings/AudioLevels';
import { getAudioLevels, onAudioLevelsChange } from '../settings/AudioSetting';
import { distanceGain, SFX_ASSETS, SFX_IDS, sfxBaseGain, SfxVoices, type SfxId } from './SfxRules';

/**
 * Sound effects on Phaser's sound manager - the same audio context, unlock and master stage as the music (Bgm.ts),
 * so Master Volume and Mute act on both, while SFX Volume is this channel's own gain (independent of the music's).
 *
 *   voice (buffer source -> its gain: the sound's level x distance) -> SFX channel (SFX Volume) -> limiter -> master
 *
 * The limiter (a fast compressor near full scale) keeps a busy fight from clipping. The rules - which sounds, how
 * loud, how many at once, how distance quiets them - are in SfxRules; this file only plays.
 *
 * All sounds are small (under 1 MB together): they are fetched and decoded once when the game starts. Nothing plays
 * before the browser allows sound (the first key / click / touch) or before a sound is decoded - such a play is
 * simply dropped, never queued to burst out later.
 */
const LEVEL_TIME_CONSTANT = 0.01;

export interface SfxPlayOptions {
  /** Where in the file to start (ms): SfxRules.sfxCue. Default: the sound's onset. */
  offsetMs?: number;
  /** Distance from the player in tiles (someone else's sound). Omitted: the player's own sound, at full level. */
  distance?: number;
  /** Who makes the sound (a monster / NPC instance): the repeat guard is per source. */
  source?: string;
}

export interface SfxPlayRecord {
  id: SfxId;
  /** Audio clock time it started (s). */
  at: number;
  gain: number;
  offsetMs: number;
}

export interface SfxSnapshot {
  loaded: number;
  failed: SfxId[];
  unlocked: boolean;
  channelGain: number;
  /** Voices sounding now. */
  voices: number;
  /** Plays started / dropped since the game started. */
  played: number;
  dropped: number;
  /** The last plays (newest last). */
  recent: SfxPlayRecord[];
}

class SfxPlayer {
  private readonly context: AudioContext;
  private readonly channel: GainNode;
  private readonly limiter: DynamicsCompressorNode;
  private readonly buffers = new Map<SfxId, AudioBuffer>();
  private readonly failed = new Set<SfxId>();
  private readonly voices = new SfxVoices();
  private played = 0;
  private dropped = 0;
  private recent: SfxPlayRecord[] = [];

  constructor(private readonly manager: Phaser.Sound.WebAudioSoundManager) {
    this.context = manager.context;
    this.channel = this.context.createGain();
    this.limiter = this.context.createDynamicsCompressor();
    // a limiter: nothing below -3 dB is touched; above it the level is held (fast attack, short release)
    this.limiter.threshold.value = -3;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.08;
    this.channel.connect(this.limiter);
    this.limiter.connect(manager.destination);
    this.channel.gain.value = sfxGain(getAudioLevels());
    for (const id of SFX_IDS) void this.load(id);
  }

  applyLevels(levels: AudioLevels): void {
    const now = this.context.currentTime;
    const target = sfxGain(levels);
    // while something sounds: a short glide (no click); in silence: set outright (an idle gain node is not rendered,
    // so a scheduled change would only be taken up - and read back - once the next sound plays)
    if (this.voices.active(now * 1000) > 0) this.channel.gain.setTargetAtTime(target, now, LEVEL_TIME_CONSTANT);
    else {
      this.channel.gain.cancelScheduledValues(now);
      this.channel.gain.value = target;
    }
  }

  /** Plays a sound now. Returns false when it was dropped (not allowed yet, not decoded, too far, over a limit). */
  play(id: SfxId, options: SfxPlayOptions = {}): boolean {
    const buffer = this.buffers.get(id);
    const far = options.distance === undefined ? 1 : distanceGain(options.distance);
    if (!buffer || this.manager.locked || this.context.state !== 'running' || far <= 0) return this.drop();
    const asset = SFX_ASSETS[id];
    const offsetMs = Math.min(Math.max(0, options.offsetMs ?? asset.onsetMs), Math.max(0, asset.endMs - 1));
    // the audible part only: from the offset to where the sound has died away (the silent tail is not played and
    // does not hold a voice)
    const lengthMs = Math.max(1, Math.min(asset.endMs, buffer.duration * 1000) - offsetMs);
    const nowMs = this.context.currentTime * 1000;
    if (!this.voices.tryStart(id, nowMs, lengthMs, options.source)) return this.drop();
    const gainValue = sfxBaseGain(id) * far;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const gain = this.context.createGain();
    gain.gain.value = gainValue;
    source.connect(gain);
    gain.connect(this.channel);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start(0, offsetMs / 1000, lengthMs / 1000);
    this.played++;
    this.recent.push({ id, at: this.context.currentTime, gain: gainValue, offsetMs });
    if (this.recent.length > 60) this.recent.shift();
    return true;
  }

  snapshot(): SfxSnapshot {
    return {
      loaded: this.buffers.size,
      failed: [...this.failed],
      unlocked: !this.manager.locked,
      channelGain: this.channel.gain.value,
      voices: this.voices.active(this.context.currentTime * 1000),
      played: this.played,
      dropped: this.dropped,
      recent: [...this.recent],
    };
  }

  destroy(): void {
    this.buffers.clear();
    this.voices.clear();
    this.channel.disconnect();
    this.limiter.disconnect();
  }

  private drop(): false {
    this.dropped++;
    return false;
  }

  private async load(id: SfxId): Promise<void> {
    const { file, fallbackFile } = SFX_ASSETS[id];
    let failure: unknown;
    // an OGG sound has an AAC copy: tried only where the OGG cannot be fetched or decoded (Safari before 18.4)
    for (const url of fallbackFile ? [file, fallbackFile] : [file]) {
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.arrayBuffer();
        // callback form: older Safari has no promise form
        this.buffers.set(id, await new Promise<AudioBuffer>((resolve, reject) => this.context.decodeAudioData(data, resolve, reject)));
        return;
      } catch (error) {
        failure = error;
      }
    }
    this.failed.add(id);
    console.warn(`[sfx] ${id} could not be loaded`, failure);
  }
}

let player: SfxPlayer | null = null;

/**
 * Starts the sound effects for a game (once, from main.ts, after the music). Without Web Audio there are none and no
 * error; a page that never calls this stays silent.
 */
export function installSfx(game: Phaser.Game): void {
  if (player || !(game.sound instanceof Phaser.Sound.WebAudioSoundManager)) return;
  const sfx = new SfxPlayer(game.sound);
  player = sfx;
  const offLevels = onAudioLevelsChange((levels) => sfx.applyLevels(levels));
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    offLevels();
    sfx.destroy();
    if (player === sfx) player = null;
  });
}

/** Plays a sound effect (see SfxPlayOptions). False: it was dropped. Does nothing on a page without sound. */
export function playSfx(id: SfxId, options?: SfxPlayOptions): boolean {
  return player?.play(id, options) ?? false;
}

/** What the sound effects are doing (debugging / automated checks). null: no sound system on this page. */
export function sfxSnapshot(): SfxSnapshot | null {
  return player?.snapshot() ?? null;
}
