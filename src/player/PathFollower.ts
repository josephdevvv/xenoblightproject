import type { Point } from '../core/types';
import type { AvoidingGrid } from '../world/navigation/AvoidedTiles';
import type { Pathfinder } from '../world/navigation/Pathfinder';
import type { PlayerMovement } from './PlayerMovement';

/** A walk that gets nowhere (less than PROGRESS_STEP from where it last made headway) for this long is stuck. */
export const STUCK_MS = 400;
/** Real headway on the ground (tiles): sliding to and fro against something, or pushing on the spot, is not. */
export const PROGRESS_STEP = 0.25;
/** At most one new plan this often while following a path (a monster stepping in and out never makes it shake). */
export const REPLAN_MIN_MS = 250;
/** New plans in a row without real headway before a walk is given up (no endless re-planning around a crowd). */
export const MAX_REPLANS = 8;
/**
 * Headway (tiles): the way left to the goal is this much shorter than it ever was on this walk - the count of plans in
 * a row starts again. It can only get shorter so often, so going to and fro never counts.
 */
export const REPLAN_HEADWAY = 1;
/** A new walk to a goal this close to the current one is the same walk (the combat loop re-planning its approach). */
export const SAME_GOAL_TILES = 1.5;

/** What the follower needs to know about the collision: when it changed (a monster on another tile). */
export interface ChangingCollision {
  readonly revision: number | string;
}

export interface MoveOptions {
  /** A manual destination: when it cannot be reached, walk to the reachable tile nearest to it. */
  nearest?: boolean;
}

/**
 * Walking along a found path (click-to-move, Navigate, combat approach, Auto Play) - pure (no Phaser), unit-tested.
 * The path is planned with the walker's own collision (the map with every object's ground collision, the tiles of
 * living monsters and NPCs), and kept honest:
 *  - when the occupied tiles changed and someone now stands in the rest of the way, a new path to the same goal is
 *    planned around them;
 *  - stuck = the walker got nowhere on the ground for STUCK_MS (pressed against something, or sliding to and fro). The
 *    tile ahead is then avoided for a while (AvoidedTiles) and the walk is planned again around it - never down the
 *    same blocked way. This holds across new walks to the same goal (the combat loop re-plans its approach every few
 *    hundred ms: that never hides being stuck);
 *  - re-planning is calm (one plan per REPLAN_MIN_MS, at most MAX_REPLANS in a row without the way left getting
 *    REPLAN_HEADWAY tiles shorter than ever): no shaking back and forth, no endless search, yet a long walk through
 *    traffic is not given up. With no way left the walk simply ends - the caller (the combat loop, Auto Play) tries
 *    something else;
 *  - a walk that ended short of its goal looks once more (someone may have stepped aside) and goes on only when that
 *    really gets it closer.
 * The walker is never moved through anything and never put anywhere: it only ever takes collision-checked steps.
 */
export class PathFollower {
  private path: Point[] = [];
  /** Where the current leg (the line to path[0]) starts: the walker's spot when planned, else the waypoint before. */
  private legStart: Point | null = null;
  private goal: Point | null = null;
  private nearest = false;
  private plannedWith: number | string = '';
  private sinceReplanMs = 0;
  private replans = 0;
  /** The shortest the way left to the goal has been on this walk (new lows reset the count of plans in a row). */
  private bestLeft = Infinity;
  /** Where the walker last made headway on the ground, and for how long it has not since. */
  private anchor: Point | null = null;
  private stillMs = 0;

  constructor(
    private readonly movement: PlayerMovement,
    private readonly pathfinder: Pathfinder,
    private readonly collision: ChangingCollision,
    /** Ground speed (tiles per second): the last step lands on a waypoint instead of overshooting it. */
    private readonly speed: number,
    /** The planning grid: tiles routes keep away from for now (those it got stuck at), and the walk's destination. */
    private readonly planning: AvoidingGrid | null = null,
  ) {}

  /** Walks to a point along a found path. False when there is no way there (nothing is followed then). */
  moveTo(goal: Point, opts: MoveOptions = {}): boolean {
    // the same walk asked for again (the approach re-planned): being stuck so far still counts
    const same = this.path.length > 0 && !!this.goal && Math.hypot(goal.x - this.goal.x, goal.y - this.goal.y) <= SAME_GOAL_TILES;
    this.planning?.setDestination(goal);
    const path = this.pathfinder.findPath(this.movement.position, goal, { nearest: opts.nearest });
    if (!path || path.length === 0) {
      this.stop();
      return false;
    }
    this.path = path;
    this.legStart = { ...this.movement.position };
    this.goal = { ...goal };
    this.nearest = !!opts.nearest;
    this.plannedWith = this.collision.revision;
    if (!same) {
      this.replans = 0;
      this.bestLeft = this.wayLeft();
      this.resetProgress();
    }
    return true;
  }

  stop(): void {
    this.path = [];
    this.goal = null;
    this.replans = 0;
    this.resetProgress();
  }

  hasPath(): boolean {
    return this.path.length > 0;
  }

  /** The waypoints still ahead (copies). */
  get waypoints(): Point[] {
    return this.path.map((p) => ({ ...p }));
  }

  /** How often the current walk was planned again in a row (without real headway in between). */
  get replanCount(): number {
    return this.replans;
  }

  /**
   * One frame of walking. Returns the direction it went (for the facing) and whether the walker moved; a frame without
   * a path does nothing.
   */
  update(deltaMs: number): { moved: boolean; direction: Point | null } {
    this.sinceReplanMs += deltaMs;
    this.planning?.avoided.tick(deltaMs);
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
      this.legStart = this.path.shift()!;
      if (!this.path.length) {
        // the walk ended short of its goal (planned while something stood in the way, or the nearest reachable
        // tile): one more look - a monster may have stepped aside since; it goes on only when that gets it closer
        if (!this.goal || !this.extend()) {
          this.goal = null;
          this.resetProgress();
          return { moved: false, direction: null };
        }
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
    // real headway on the ground since the last time it made some
    this.anchor ??= { ...pos };
    if (Math.hypot(pos.x - this.anchor.x, pos.y - this.anchor.y) >= PROGRESS_STEP) {
      this.anchor = { ...pos };
      this.stillMs = 0;
    } else this.stillMs += deltaMs;
    if (this.stillMs > STUCK_MS) {
      // stuck: keep away from what is ahead and plan around it - else the walk ends (it never keeps pushing)
      this.avoidAhead(direction);
      this.resetProgress();
      if (!this.replan()) this.stop();
      return { moved: false, direction };
    }
    return { moved, direction };
  }

  private resetProgress(): void {
    this.anchor = null;
    this.stillMs = 0;
  }

  /** The tile just ahead in the walking direction (past the walker's own footprint) is avoided for a while. */
  private avoidAhead(direction: Point): void {
    const avoided = this.planning?.avoided;
    if (!avoided) return;
    const len = Math.hypot(direction.x, direction.y);
    if (len === 0) return;
    const pos = this.movement.position;
    const own = { col: Math.floor(pos.x), row: Math.floor(pos.y) };
    for (const reach of [0.6, 1.1]) {
      const tile = { col: Math.floor(pos.x + (direction.x / len) * reach), row: Math.floor(pos.y + (direction.y / len) * reach) };
      if (tile.col !== own.col || tile.row !== own.row) {
        avoided.add(tile);
        return;
      }
    }
  }

  /** A new path to the same goal around what stands in the way now. False = no way (or no more tries). */
  private replan(): boolean {
    if (!this.goal) return false;
    // a long walk through moving monsters may need many plans; plans in a row without getting anywhere are capped
    const left = this.wayLeft();
    if (left < this.bestLeft - REPLAN_HEADWAY) {
      this.bestLeft = left;
      this.replans = 0;
    }
    if (this.replans >= MAX_REPLANS) return false;
    this.replans++;
    this.sinceReplanMs = 0;
    this.plannedWith = this.collision.revision;
    const path = this.pathfinder.findPath(this.movement.position, this.goal, { nearest: this.nearest });
    if (!path || path.length === 0) return false;
    this.path = path;
    this.legStart = { ...this.movement.position };
    return true;
  }

  /**
   * At the end of a path that stopped short of the goal: a new plan, kept only when it really ends closer to the goal
   * (by at least REPLAN_HEADWAY / 2 tiles) - else the walk is over where it is. Counts as a new plan (capped in a row).
   */
  private extend(): boolean {
    const goal = this.goal!;
    const pos = this.movement.position;
    const left = Math.hypot(goal.x - pos.x, goal.y - pos.y);
    if (left < 0.1 || !this.replan()) return false;
    const end = this.path[this.path.length - 1];
    if (end && Math.hypot(goal.x - end.x, goal.y - end.y) < left - REPLAN_HEADWAY / 2) return true;
    this.path = [];
    return false;
  }

  /** Length of the way still ahead: from the walker along the waypoints, then on to the goal itself. */
  private wayLeft(): number {
    let from: Point = this.movement.position;
    let total = 0;
    for (const p of this.path) {
      total += Math.hypot(p.x - from.x, p.y - from.y);
      from = p;
    }
    return this.goal ? total + Math.hypot(this.goal.x - from.x, this.goal.y - from.y) : total;
  }

  /**
   * The rest of the path still runs clear of everything. The current leg is checked from where it starts - exactly the
   * line that was accepted when it was planned (the walker walks on it), so only a real change can fail it.
   */
  private pathClear(): boolean {
    let from: Point = this.legStart ?? this.movement.position;
    for (const p of this.path) {
      if (!this.pathfinder.clearLine(from, p)) return false;
      from = p;
    }
    return true;
  }
}
