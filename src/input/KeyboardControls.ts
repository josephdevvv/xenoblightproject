import { screenInputToGroundVector } from '../core/Direction';
import type { Point } from '../core/types';

/**
 * Keyboard Only controls (pure, unit-tested): W A S D as SCREEN directions and the action key.
 *
 *   W up, A left, S down, D right - as seen on screen; two keys held walk the diagonal between them.
 *   Space: the action key (attack the locked monster / talk to an NPC in reach).
 *
 * Keys are KeyboardEvent.code values (physical keys), so they work on any keyboard layout - Thai included. The held
 * keys become ONE ground (tile-space) unit direction: the same value the mobile joystick hands to GameScene.steer, so
 * collision, speed and the animation locks are the walk's own. A unit vector in ground space means a diagonal is
 * never faster than a straight walk.
 */
export const MOVE_KEYS: Readonly<Record<string, Point>> = {
  KeyW: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
};

/** Space: the basic attack on the locked target (or the talk to an NPC in reach). */
export const ACTION_KEY = 'Space';

export function isMoveKey(code: string): boolean {
  return Object.prototype.hasOwnProperty.call(MOVE_KEYS, code);
}

/** The movement keys held now. Opposite keys cancel each other (W + S stands still). */
export class MoveKeys {
  private readonly held = new Set<string>();

  /** A movement key went down (auto-repeat is harmless). False: not a movement key. */
  press(code: string): boolean {
    if (!isMoveKey(code)) return false;
    this.held.add(code);
    return true;
  }

  release(code: string): void {
    this.held.delete(code);
  }

  /** Every key is let go (the window lost the keyboard, the game paused, the scheme changed). */
  clear(): void {
    this.held.clear();
  }

  get any(): boolean {
    return this.held.size > 0;
  }

  /** The ground (tile-space) unit direction of the held keys, or null: none held, or they cancel out. */
  direction(): Point | null {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      x += MOVE_KEYS[code].x;
      y += MOVE_KEYS[code].y;
    }
    if (x === 0 && y === 0) return null;
    return screenInputToGroundVector(x, y);
  }
}
