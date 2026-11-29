/**
 * The attack animation lock (pure, unit-tested). Once a swing has started - a basic attack or an attack skill, any
 * class, any weapon - the character stays in it until its last frame is over: no chasing the target, no turning, no
 * walking, no other clip, no second swing. A target that leaves reach meanwhile is NOT followed at once; when the
 * swing is over its distance is checked again and the chase starts only if it is still out of reach.
 *
 * The lock is a clock, like the hit timing (never the playback): it runs for the swing's own length at the speed it
 * is played (clip length / ASPD time scale) and always runs out, so neither the animation nor the movement can get
 * stuck. Death clears it at once. What the player asks for while it runs (a walk, another target, the joystick, an
 * NPC, Self-Heal) is kept and done when it is over - nothing is thrown away, nothing cuts the swing.
 *
 * The hit frame, damage, VFX, attack interval and skill cooldowns are untouched: they are decided where they were.
 */

/** How long a swing holds the character: its clip from the first frame to the end of the last, at its playback speed. */
export function attackLockMs(swingMs: number, speed: number): number {
  if (!Number.isFinite(swingMs) || swingMs <= 0) return 0;
  return swingMs / (Number.isFinite(speed) && speed > 0 ? speed : 1);
}

/**
 * What the attack loop does with its (living) target this frame:
 *   hold   - a swing is playing: nothing (no chase, no turn, no new swing), whatever the distance;
 *   attack - in reach and the attack interval is over: the next swing;
 *   wait   - in reach, the interval still runs: stand facing the target;
 *   chase  - out of reach: walk after it.
 */
export type TargetStep = 'hold' | 'attack' | 'wait' | 'chase';

export function targetStep(s: { locked: boolean; distance: number; range: number; cooldownMs: number }): TargetStep {
  if (s.locked) return 'hold';
  if (s.distance <= s.range) return s.cooldownMs <= 0 ? 'attack' : 'wait';
  return 'chase';
}

export class AttackLock {
  private remainingMs = 0;

  /** A swing starts: held for `ms` from now (a longer lock already running is kept). */
  lock(ms: number): void {
    if (Number.isFinite(ms) && ms > this.remainingMs) this.remainingMs = ms;
  }

  /** Per frame, on the combat clock. Returns true on the frame the lock runs out (the swing's last frame is over). */
  update(deltaMs: number): boolean {
    if (this.remainingMs <= 0) return false;
    this.remainingMs = Math.max(0, this.remainingMs - (Number.isFinite(deltaMs) && deltaMs > 0 ? deltaMs : 0));
    return this.remainingMs === 0;
  }

  get locked(): boolean {
    return this.remainingMs > 0;
  }

  /** Time left in the swing (0 = free). */
  get remaining(): number {
    return this.remainingMs;
  }

  /** Death, respawn: the lock is gone at once (no "swing is over" follows). */
  clear(): void {
    this.remainingMs = 0;
  }
}
