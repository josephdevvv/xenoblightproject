/**
 * Sound levels the player sets in Settings: Master Volume, Music Volume (the BGM channel), SFX Volume (the sound
 * effects channel) and Mute. Pure rules
 * (unit-tested); the value in use lives in AudioSetting, the saved record in SettingsStore.
 *
 * Volumes are whole percentages, 0-100 in steps of 10. Master and Mute act on everything the game plays; Music only
 * on the background music, SFX only on the sound effects - the two never change each other.
 */
export interface AudioLevels {
  /** Master Volume, percent. */
  master: number;
  /** Music (BGM) Volume, percent. */
  music: number;
  /** Sound effects Volume, percent. */
  sfx: number;
  muted: boolean;
}

export const AUDIO_VOLUME = { min: 0, max: 100, step: 10 } as const;

/** Until the player changes them: everything at full, the music a little under it (room for sound effects). */
export const DEFAULT_AUDIO_LEVELS: Readonly<AudioLevels> = { master: 100, music: 70, sfx: 80, muted: false };

/** A stored / chosen volume as a valid percentage: a whole step within 0-100 (`fallback` for anything that is not a number). */
export function clampVolume(percent: unknown, fallback: number): number {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return fallback;
  const stepped = Math.round(percent / AUDIO_VOLUME.step) * AUDIO_VOLUME.step;
  return Math.min(AUDIO_VOLUME.max, Math.max(AUDIO_VOLUME.min, stepped));
}

export function clampAudioLevels(levels: AudioLevels): AudioLevels {
  return {
    master: clampVolume(levels.master, DEFAULT_AUDIO_LEVELS.master),
    music: clampVolume(levels.music, DEFAULT_AUDIO_LEVELS.music),
    sfx: clampVolume(levels.sfx, DEFAULT_AUDIO_LEVELS.sfx),
    muted: levels.muted === true,
  };
}

/** The `audio` field of a saved settings record, or null when it holds no sound levels (never changed / unreadable). */
export function readAudioLevels(data: unknown): AudioLevels | null {
  if (typeof data !== 'object' || data === null) return null;
  // (a record saved before SFX Volume existed has no `sfx`: it gets the default)
  const { master, music, sfx, muted } = data as { master?: unknown; music?: unknown; sfx?: unknown; muted?: unknown };
  return {
    master: clampVolume(master, DEFAULT_AUDIO_LEVELS.master),
    music: clampVolume(music, DEFAULT_AUDIO_LEVELS.music),
    sfx: clampVolume(sfx, DEFAULT_AUDIO_LEVELS.sfx),
    muted: muted === true,
  };
}

/**
 * The gain (0-1) of a volume percentage. Squared: loudness is heard roughly logarithmically, so each step of the
 * setting sounds like a similar step (50 % is about -12 dB, not -6 dB).
 */
export function volumeGain(percent: number): number {
  const p = Math.min(AUDIO_VOLUME.max, Math.max(AUDIO_VOLUME.min, percent)) / AUDIO_VOLUME.max;
  return p * p;
}

/** Gain of the master stage: silent while muted. */
export function masterGain(levels: AudioLevels): number {
  return levels.muted ? 0 : volumeGain(levels.master);
}

/** Gain of the music (BGM) channel, before the master stage. */
export function musicGain(levels: AudioLevels): number {
  return volumeGain(levels.music);
}

/** Gain of the sound effects channel, before the master stage (independent of the music channel). */
export function sfxGain(levels: AudioLevels): number {
  return volumeGain(levels.sfx);
}
