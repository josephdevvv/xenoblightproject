/**
 * The game camera's zoom (pure, unit-tested). Only the WORLD camera zooms - the HUD, windows and touch controls are
 * another scene with their own cameras and never change size.
 *
 * The level is a factor on the camera's normal zoom: 1 = 100 % (the view the game always had), from 75 % to 125 %.
 *   desktop  mouse wheel up = in, down = out, 5 % per notch (never while the pointer is over the UI)
 *   mobile   two fingers on the world. This game's direction is REVERSED from the usual pinch, as designed:
 *            fingers moving APART zoom OUT, fingers moving TOGETHER zoom IN
 * The camera eases to the chosen level (approachZoom) and stays centred on the player (the follow is unchanged).
 * The level is kept for the session, so it survives a map change; it is not a saved setting.
 */
export const CAMERA_ZOOM = {
  min: 0.75,
  max: 1.25,
  default: 1,
  /** One wheel notch. */
  wheelStep: 0.05,
  /** Share of the remaining difference covered per 60 fps frame while easing. */
  response: 0.2,
  /** Closer than this, the camera is put exactly on the level (no endless creeping). */
  epsilon: 0.001,
  /** Two fingers closer together than this (screen px) are not a pinch yet. */
  minPinchDistance: 24,
} as const;

export function clampCameraZoom(level: number): number {
  if (!Number.isFinite(level)) return CAMERA_ZOOM.default;
  return Math.min(CAMERA_ZOOM.max, Math.max(CAMERA_ZOOM.min, level));
}

/** The level after one wheel notch (deltaY < 0 = wheel up = in), on the 5 % grid. */
export function wheelZoom(level: number, deltaY: number): number {
  if (deltaY === 0) return clampCameraZoom(level);
  const step = CAMERA_ZOOM.wheelStep;
  const next = Math.round(level / step) + (deltaY < 0 ? 1 : -1);
  return clampCameraZoom(Math.round(next * step * 1000) / 1000);
}

/**
 * The level while pinching, from the level and finger distance the pinch started with. Reversed on purpose: twice the
 * distance (fingers apart) halves the zoom (out); half the distance (fingers together) doubles it (in).
 */
export function pinchZoom(startLevel: number, startDistance: number, distance: number): number {
  if (!(startDistance > 0) || !(distance > 0)) return clampCameraZoom(startLevel);
  return clampCameraZoom((startLevel * startDistance) / distance);
}

/** One eased step from `current` towards `target` (frame-rate independent); exactly `target` once close enough. */
export function approachZoom(current: number, target: number, deltaMs: number): number {
  const diff = target - current;
  if (Math.abs(diff) <= CAMERA_ZOOM.epsilon) return target;
  const t = 1 - Math.pow(1 - CAMERA_ZOOM.response, Math.max(0, deltaMs) / (1000 / 60));
  const next = current + diff * t;
  return Math.abs(target - next) <= CAMERA_ZOOM.epsilon ? target : next;
}

export interface TouchPoint {
  x: number;
  y: number;
}

/**
 * Two-finger pinch on the world. Fingers are told to it only when they touch the WORLD (never a HUD control, the
 * joystick or a skill button), so the joystick, the skill buttons and skill aiming keep their own fingers.
 *   down() -> 'pinch' when the second world finger lands (the caller then takes back whatever the first finger's
 *             tap ordered and orders nothing for the second); 'single' for a lone finger (an ordinary tap)
 *   move() -> the new zoom level while two fingers are down, else null
 * The pinch ends when a finger lifts; the finger that stays down orders nothing (it never gets a new touch-down).
 */
export class PinchGesture {
  private readonly touches = new Map<number, TouchPoint>();
  private start: { distance: number; level: number } | null = null;

  get active(): boolean {
    return this.start !== null;
  }

  /** World fingers down now. */
  get count(): number {
    return this.touches.size;
  }

  has(id: number): boolean {
    return this.touches.has(id);
  }

  down(id: number, at: TouchPoint, level: number): 'pinch' | 'single' | 'ignored' {
    if (this.touches.size >= 2 && !this.touches.has(id)) return 'ignored'; // a third finger changes nothing
    this.touches.set(id, { x: at.x, y: at.y });
    if (this.touches.size < 2) return 'single';
    this.start = { distance: Math.max(CAMERA_ZOOM.minPinchDistance, this.distance()), level };
    return 'pinch';
  }

  move(id: number, at: TouchPoint): number | null {
    const touch = this.touches.get(id);
    if (!touch) return null;
    touch.x = at.x;
    touch.y = at.y;
    if (!this.start || this.touches.size < 2) return null;
    return pinchZoom(this.start.level, this.start.distance, Math.max(CAMERA_ZOOM.minPinchDistance, this.distance()));
  }

  up(id: number): void {
    if (!this.touches.delete(id)) return;
    this.start = null;
  }

  clear(): void {
    this.touches.clear();
    this.start = null;
  }

  private distance(): number {
    const [a, b] = [...this.touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
}

let sessionLevel: number = CAMERA_ZOOM.default;

/** The zoom level chosen in this session (kept across maps). */
export function sessionCameraZoom(): number {
  return sessionLevel;
}

export function setSessionCameraZoom(level: number): number {
  sessionLevel = clampCameraZoom(level);
  return sessionLevel;
}
