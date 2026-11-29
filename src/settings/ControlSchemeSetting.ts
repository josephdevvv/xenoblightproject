import { DEFAULT_CONTROL_SCHEME, isControlScheme, type ControlScheme } from './ControlScheme';
import { browserStorage, loadSettings, saveSettings, type SettingsStorage } from './SettingsStore';

/**
 * The desktop control scheme in use: the player's saved choice, or - never chosen - the default (Mouse + Keyboard)
 * while the first-time selection window asks. Read once and kept in memory; a change is saved and announced at once
 * (the controls, the labels and the hints follow it - no reload).
 */
let chosen: ControlScheme | null | undefined;
let storage: SettingsStorage | null | undefined;
const listeners = new Set<(scheme: ControlScheme) => void>();

const store = (): SettingsStorage | null => (storage === undefined ? browserStorage() : storage);

/** Tests: an in-memory store (null = none). */
export function useControlSchemeStorage(s: SettingsStorage | null): void {
  storage = s;
  chosen = undefined;
}

/** What the player chose, or null: never chosen (the first-time selection is still to come). */
export function chosenControlScheme(): ControlScheme | null {
  if (chosen === undefined) chosen = loadSettings(store()).controlScheme;
  return chosen;
}

/** The scheme the controls follow now. */
export function getControlScheme(): ControlScheme {
  return chosenControlScheme() ?? DEFAULT_CONTROL_SCHEME;
}

/** Chooses, saves and announces a scheme. Listeners hear a first choice too, even when it is the default. */
export function setControlScheme(scheme: ControlScheme): void {
  if (!isControlScheme(scheme) || scheme === chosenControlScheme()) return;
  chosen = scheme;
  const settings = loadSettings(store());
  settings.controlScheme = scheme;
  saveSettings(settings, store());
  for (const fn of [...listeners]) fn(scheme);
}

export function onControlSchemeChange(fn: (scheme: ControlScheme) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
