import { DEFAULT_LANGUAGE, isLanguage, type Language } from '../i18n/languages';
import { clampUiScale, UI_SCALE } from '../ui/layout/UiScale';
import { clampAudioLevels, readAudioLevels, type AudioLevels } from './AudioLevels';
import { isControlScheme, type ControlScheme } from './ControlScheme';

/**
 * Player settings, saved in the browser (localStorage) - there is no account / server yet.
 * Only explicit player choices are stored; anything missing or invalid falls back to the default.
 * The browser / OS language is deliberately ignored: new players always start in Thai.
 */
export interface PlayerSettings {
  language: Language;
  /**
   * In-game UI scale the player chose (percent, from 100, step 5), or null = never chosen: the platform default
   * applies (UiScale `defaultUiScale`). Version 1 records wrote 100 - the only default then - with every save, so a
   * stored 100 there counts as never chosen.
   */
  uiScale: number | null;
  /** Desktop control scheme the player chose, or null = never chosen: the first-time selection window asks (desktop only). */
  controlScheme: ControlScheme | null;
  /** Sound levels the player set (Master Volume, Music Volume, Mute); absent = never changed: the defaults apply (AudioLevels). */
  audio?: AudioLevels;
}

export const SETTINGS_STORAGE_KEY = 'xenoblight.settings.v1';

/** Minimal storage interface (localStorage in the game, an in-memory map in tests). */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function defaultSettings(): PlayerSettings {
  return { language: DEFAULT_LANGUAGE, uiScale: null, controlScheme: null };
}

export function browserStorage(): SettingsStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // storage blocked by privacy settings
  }
}

export function loadSettings(storage: SettingsStorage | null = browserStorage()): PlayerSettings {
  const settings = defaultSettings();
  if (!storage) return settings;
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (raw === null) return settings;
    const data: unknown = JSON.parse(raw);
    if (typeof data === 'object' && data !== null && isLanguage((data as { language?: unknown }).language)) {
      settings.language = (data as { language: Language }).language;
    }
    if (typeof data === 'object' && data !== null) {
      const { uiScale, version } = data as { uiScale?: unknown; version?: unknown };
      const chosen = typeof uiScale === 'number' && Number.isFinite(uiScale) && !(version === 1 && uiScale === UI_SCALE.default);
      if (chosen) settings.uiScale = clampUiScale(uiScale);
      const { controlScheme } = data as { controlScheme?: unknown };
      if (isControlScheme(controlScheme)) settings.controlScheme = controlScheme;
      const audio = readAudioLevels((data as { audio?: unknown }).audio);
      if (audio) settings.audio = audio;
    }
  } catch {
    // Unreadable record: keep the defaults (it is overwritten on the next save).
  }
  return settings;
}

/** Returns false if the browser refused to store it. */
export function saveSettings(settings: PlayerSettings, storage: SettingsStorage | null = browserStorage()): boolean {
  if (!storage) return false;
  try {
    // only what the player chose is written: a missing field means "never chosen" when it is read again
    const record = {
      version: 2,
      language: settings.language,
      ...(settings.uiScale === null ? {} : { uiScale: clampUiScale(settings.uiScale) }),
      ...(isControlScheme(settings.controlScheme) ? { controlScheme: settings.controlScheme } : {}),
      ...(settings.audio ? { audio: clampAudioLevels(settings.audio) } : {}),
    };
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}
