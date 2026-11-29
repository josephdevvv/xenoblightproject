import type { Point } from '../core/types';
import type { Pathfinder } from '../world/navigation/Pathfinder';
import type { PlayerMovement } from './PlayerMovement';

/** A blocked walk (no progress for this long) is planned again - then abandoned. */
export const STUCK_MS = 400;
/** At most one new plan this often while following a path (a monster stepping in and out never makes it shake). */
export const REPLAN_MIN_MS = 250;
/** New plans for one walk before it is given up (no endless re-planning around a crowd). */
export const MAX_REPLANS = 8;

/** What the follower needs to know about the collision: when it changed (a monster on another tile). */
export interface ChangingCollision {
  readonly revision: number | string;
}

/**
 * Click-to-move walking along a found path - pure (no Phaser), unit-tested. The path is planned with the walker's own
 * collision (the map + the tiles of living monsters and NPCs), and kept honest while walking:
 *  - when the occupied tiles changed and someone now stands in the rest of the way, a new path to the same goal is
 *    planned around them;
 *  - when the walk is pressed against something for STUCK_MS, it is planned again once more;
 *  - re-planning is calm (one plan per REPLAN_MIN_MS, MAX_REPLANS per walk): no shaking back and forth, no endless
 *    search. With no way left the walk simply ends - the caller (the combat loop, Auto Play) tries again later.
 * The walker is never moved through anything and never put anywhere: it only ever takes collision-checked steps.
 */
export class PathFollower {
  private path: Point[] = [];
  private goal: Point | null = null;
  private stuckMs = 0;
  private plannedWith: number | string = '';
  private sinceReplanMs = 0;
  private replans = 0;

  constructor(
    private readonly movement: PlayerMovement,
    private readonly pathfinder: Pathfinder,
    private readonly collision: ChangingCollision,
    /** Ground speed (tiles per second): the last step lands on a waypoint instead of overshooting it. */
    private readonly speed: number,
  ) {}

  /** Walks to a point along a found path. False when there is no way there (nothing is followed then). */
  moveTo(goal: Point): boolean {
    const path = this.pathfinder.findPath(this.movement.position, goal);
    if (!path || path.length === 0) {
      this.stop();
      return false;
    }
    this.path = path;
    this.goal = { ...goal };
    this.stuckMs = 0;
    this.replans = 0;
    this.plannedWith = this.collision.revision;
    return true;
  }

  stop(): void {
    this.path = [];
    this.goal = null;
    this.stuckMs = 0;
    this.replans = 0;
  }

  hasPath(): boolean {
    return this.path.length > 0;
  }

  /** The waypoints still ahead (copies). */
  get waypoints(): Point[] {
    return this.path.map((p) => ({ ...p }));
  }

  /** How often the current walk was planned again. */
  get replanCount(): number {
    return this.replans;
  }

  /**
   * One frame of walking. Returns the direction it went (for the facing) and whether the walker moved; a frame without
   * a path does nothing.
   */
  update(deltaMs: number): { moved: boolean; direction: Point | null } {
    this.sinceReplanMs += deltaMs;
    if (!this.path.length) return { moved: false, direction: null };
    // a monster / NPC moved to another tile since the plan: if it stands in the way now, walk around it
    if (this.collision.revision !== this.plannedWith && this.sinceReplanMs >= REPLAN_MIN_MS) {
      this.plannedWith = this.collision.revision;
      if (!this.pathClear() && !this.replan()) {
        this.stop();
        return { moved: false, direction: null };
      }
    }
    const dt = deltaMs / 1000;
    const pos = this.movement.position;
    let next = this.path[0]!;
    let dx = next.x - pos.x;
    let dy = next.y - pos.y;
    let dist = Math.hypot(dx, dy);
    while (dist < 0.02 && this.path.length) {
      this.path.shift();
      if (!this.path.length) {
        this.goal = null;
        return { moved: false, direction: null };
      }
      next = this.path[0]!;
      dx = next.x - pos.x;
      dy = next.y - pos.y;
      dist = Math.hypot(dx, dy);
    }
    const stepLength = this.speed * dt;
    // last bit: a shorter step lands exactly on the waypoint instead of overshooting it
    const scale = dist < stepLength ? dist / stepLength : 1;
    const moved = this.movement.step({ x: dx / dist, y: dy / dist }, dt, scale);
    const direction = { x: dx, y: dy };
    if (!moved) {
      this.stuckMs += deltaMs;
      // pressed against something (someone stepped in front): one new plan around it, else the walk ends - it never
      // keeps pushing into the blocked tile
      if (this.stuckMs > STUCK_MS && !this.replan()) this.stop();
      return { moved: false, direction };
    }
    this.stuckMs = 0;
    return { moved: true, direction };
  }

  /** A new path to the same goal around what stands in the way now. False = no way (or no more tries). */
  private replan(): boolean {
    if (!this.goal || this.replans >= MAX_REPLANS) return false;
    this.replans++;
    this.sinceReplanMs = 0;
    this.plannedWith = this.collision.revision;
    const path = this.pathfinder.findPath(this.movement.position, this.goal);
    if (!path || path.length === 0) return false;
    this.path = path;
    this.stuckMs = 0;
    return true;
  }

  /** The rest of the path still runs clear of everything. */
  private pathClear(): boolean {
    let from: Point = this.movement.position;
    for (const p of this.path) {
      if (!this.pathfinder.clearLine(from, p)) return false;
      from = p;
    }
    return true;
  }
}
