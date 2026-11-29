import { clampAudioLevels, DEFAULT_AUDIO_LEVELS, type AudioLevels } from './AudioLevels';
import { browserStorage, loadSettings, saveSettings, type SettingsStorage } from './SettingsStore';

/**
 * The sound levels in use (Master Volume, Music Volume, SFX Volume, Mute): the player's saved choice, or - never changed - the
 * defaults. Read once and kept in memory; a change is saved with the other player settings and announced at once
 * (the audio follows it while it plays - no reload).
 */
let current: AudioLevels | null = null;
let storage: SettingsStorage | null | undefined;
const listeners = new Set<(levels: AudioLevels) => void>();

const store = (): SettingsStorage | null => (storage === undefined ? browserStorage() : storage);

/** Tests: an in-memory store (null = none). */
export function useAudioStorage(s: SettingsStorage | null): void {
  storage = s;
  current = null;
}

export function getAudioLevels(): AudioLevels {
  if (current === null) current = loadSettings(store()).audio ?? { ...DEFAULT_AUDIO_LEVELS };
  return { ...current };
}

/** Changes some of the levels (snapped to a step), saves and announces them. Returns the levels now in use. */
export function setAudioLevels(change: Partial<AudioLevels>): AudioLevels {
  const before = getAudioLevels();
  const next = clampAudioLevels({ ...before, ...change });
  if (next.master === before.master && next.music === before.music && next.sfx === before.sfx && next.muted === before.muted) return next;
  current = next;
  const settings = loadSettings(store());
  settings.audio = next;
  saveSettings(settings, store());
  for (const fn of [...listeners]) fn({ ...next });
  return { ...next };
}

export function onAudioLevelsChange(fn: (levels: AudioLevels) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
