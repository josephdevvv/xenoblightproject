import type { Point } from '../core/types';

export interface CollisionQuery {
  /** True when a footprint box (continuous tile space) may be occupied. */
  isAreaFree(box: { minX: number; minY: number; maxX: number; maxY: number }): boolean;
}

export interface MovementConfig {
  /** Ground speed in tiles per second. */
  speed: number;
  /** Half-size of the square collision footprint, in tiles. */
  radius: number;
}

/** Longest step simulated in one go, to avoid tunnelling through a tile on a frame hitch. */
const MAX_STEP_SECONDS = 1 / 30;
/**
 * A diagonal step is checked in pieces this long (tiles): the box around each piece is at most half of it wider than
 * what the footprint really sweeps over, so the step is refused only by what really is (all but) on its way - a line the
 * pathfinder accepted (it checks more broadly) is walked as planned.
 */
export const SWEEP_PIECE = 0.005;

/**
 * Pure movement + collision in tile (ground) space. No rendering, no input, no Phaser.
 * Axis-separated resolution lets the player slide along walls and obstacles.
 */
export class PlayerMovement {
  readonly position: Point;

  constructor(
    start: Point,
    private readonly collision: CollisionQuery,
    private readonly config: MovementConfig,
  ) {
    this.position = { ...start };
  }

  /**
   * @param direction unit vector in tile space (or zero)
   * @param speedScale multiplies the configured speed (chasing, or a shorter final step onto a waypoint)
   * @returns true if the position changed
   */
  step(direction: Point, deltaSeconds: number, speedScale = 1): boolean {
    if (direction.x === 0 && direction.y === 0) return false;
    let remaining = deltaSeconds;
    let moved = false;
    while (remaining > 0) {
      const dt = Math.min(remaining, MAX_STEP_SECONDS);
      remaining -= dt;
      const dx = direction.x * this.config.speed * speedScale * dt;
      const dy = direction.y * this.config.speed * speedScale * dt;
      // a diagonal step goes straight when everything it sweeps over is free - it stays on the line a path was planned
      // along, and it never squeezes past a corner; otherwise each axis on its own (sliding along walls, as before)
      if (dx !== 0 && dy !== 0 && this.canSweep(dx, dy)) {
        this.position.x += dx;
        this.position.y += dy;
        moved = true;
        continue;
      }
      if (dx !== 0) moved = this.advance('x', dx) || moved;
      if (dy !== 0) moved = this.advance('y', dy) || moved;
    }
    return moved;
  }

  /** Moves along one axis; when blocked, halves the step a few times to end up flush with the obstacle. */
  private advance(axis: 'x' | 'y', delta: number): boolean {
    let step = delta;
    for (let i = 0; i < 5; i++) {
      const nx = axis === 'x' ? this.position.x + step : this.position.x;
      const ny = axis === 'y' ? this.position.y + step : this.position.y;
      // the whole stretch it passes, not only where it lands: a thin post is never stepped over
      if (this.canSweepTo(nx, ny)) {
        this.position.x = nx;
        this.position.y = ny;
        return true;
      }
      step /= 2;
    }
    return false;
  }

  /** Everything a diagonal step sweeps over is free (checked in SWEEP_PIECE pieces: never past a corner). */
  private canSweep(dx: number, dy: number): boolean {
    const { x, y } = this.position;
    const pieces = Math.max(1, Math.ceil(Math.hypot(dx, dy) / SWEEP_PIECE));
    for (let i = 1; i <= pieces; i++) {
      const ax = x + (dx * (i - 1)) / pieces;
      const ay = y + (dy * (i - 1)) / pieces;
      if (!this.boxFree(ax, ay, x + (dx * i) / pieces, y + (dy * i) / pieces)) return false;
    }
    return true;
  }

  /** A straight (one-axis) move from here: the box covering the footprint before and after is exactly what it sweeps. */
  private canSweepTo(nx: number, ny: number): boolean {
    return this.boxFree(this.position.x, this.position.y, nx, ny);
  }

  private boxFree(ax: number, ay: number, bx: number, by: number): boolean {
    const r = this.config.radius;
    return this.collision.isAreaFree({ minX: Math.min(ax, bx) - r, minY: Math.min(ay, by) - r, maxX: Math.max(ax, bx) + r, maxY: Math.max(ay, by) + r });
  }
}
