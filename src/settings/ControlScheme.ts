/**
 * Desktop control schemes (pure, unit-tested). The player picks one the first time the game is entered on desktop;
 * the choice is saved with the other player settings and can be changed in Settings at any time (no restart).
 *
 *   mouse_keyboard  the mouse moves, targets and attacks (click-to-move, click a monster / an NPC); keys for the
 *                   hotbar, the potions and the windows
 *   keyboard_only   W A S D walks (screen directions), the nearest monster is locked by itself (the mobile target
 *                   selection), Space attacks it / talks to an NPC in reach; target skills go off on the locked monster
 *
 * Mobile (touch mode) has its own controls and never asks: the scheme only matters on desktop.
 */
export const CONTROL_SCHEMES = ['mouse_keyboard', 'keyboard_only'] as const;
export type ControlScheme = (typeof CONTROL_SCHEMES)[number];

/** Used until the player has chosen (the controls desktop always had). */
export const DEFAULT_CONTROL_SCHEME: ControlScheme = 'mouse_keyboard';

export function isControlScheme(v: unknown): v is ControlScheme {
  return typeof v === 'string' && (CONTROL_SCHEMES as readonly string[]).includes(v);
}

/** The first-time selection window: desktop only, and only until a scheme was chosen once. */
export function needsControlChoice(touch: boolean, chosen: ControlScheme | null): boolean {
  return !touch && chosen === null;
}

/** W A S D / Space act: desktop in Keyboard Only (mobile has the joystick and the sword button instead). */
export function usesKeyboardMovement(touch: boolean, scheme: ControlScheme): boolean {
  return !touch && scheme === 'keyboard_only';
}

/** The automatic monster target lock runs: always on mobile, on desktop in Keyboard Only. */
export function usesTargetLock(touch: boolean, scheme: ControlScheme): boolean {
  return touch || scheme === 'keyboard_only';
}
