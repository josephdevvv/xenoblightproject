import Phaser from 'phaser';
import type { TileBox } from '../world/structures/StructureLayer';
import { actionDirectionFromGroundVector, directionFromGroundVector, type ActionDirection, type Direction } from '../core/Direction';
import type { Point, TileCoord } from '../core/types';
import type { PlayerActionClip } from '../combat/WeaponAttackClip';
import type { CharacterView } from '../characters/CharacterView';
import type { IsometricMap } from '../world/IsometricMap';
import { Pathfinder } from '../world/navigation/Pathfinder';
import { TileOccupancy, WalkerCollision } from '../world/navigation/Occupancy';
import { AvoidedTiles, AvoidingGrid } from '../world/navigation/AvoidedTiles';
import { PathFollower, type MoveOptions } from './PathFollower';
import { PlayerMovement } from './PlayerMovement';

export const PLAYER_MOVEMENT = {
  speed: 3.6, // tiles per second
  radius: 0.22, // tiles
} as const;

/** Logical movement state: drives the walk animation and is shown in the HUD. */
export type MovementState = 'idle' | 'walk';

/** Player actions that will get 4-direction animations (SE, SW, NE, NW). Walking stays 8-directional. */
export type PlayerAction = 'attack' | 'hit' | 'cast' | 'death';

/**
 * Hook for the future player action animations. No attack / hit / cast / death art exists yet, so the
 * default returns false and the controller keeps the existing visual state (standing frame turned towards
 * the target). Replace with an implementation that plays the 4-direction clips once the art arrives.
 */
export interface PlayerActionAnimations {
  /**
   * Returns true when it played an animation for the action. `timeScale`: playback speed (attacks follow ASPD).
   * `attackClip`: which attack animation a swing plays (Unarmed Punch with an empty weapon slot) - the same clip the
   * combat system timed the hit on; for a cast, the shared cast clip of the weapon in hand.
   */
  play(action: PlayerAction, facing: ActionDirection, timeScale?: number, attackClip?: PlayerActionClip): boolean;
  /** Stops every action clip (interrupted attack, death, respawn). */
  reset?(): void;
}

const NO_ACTION_ANIMATIONS: PlayerActionAnimations = { play: () => false };

/**
 * Central player controller: input -> movement (tile space) -> view (world space) -> animator.
 * Movement rules live in PlayerMovement; sprite selection lives in CharacterAnimator.
 * While moving the walk clip plays; when movement stops the last facing direction is kept and its
 * static standing frame is shown immediately.
 */
export class PlayerController {
  private readonly movement: PlayerMovement;
  private readonly pathfinder: Pathfinder;
  private facing: Direction = 'S';
  private state: MovementState = 'idle';
  /** Click-to-move: the path and its re-planning around monsters / NPCs that step into the way. */
  private readonly follower: PathFollower;
  /** The map's collision plus the tiles living monsters and NPCs stand on (movement and pathfinding alike). */
  readonly collision: WalkerCollision;
  /** The grid routes are planned on (portals kept off, tiles avoided after getting stuck). */
  private readonly planning: AvoidingGrid;
  /** Mobile joystick: a ground unit direction while held (it wins over a path while it lasts). */
  private steering: Point | null = null;
  /** Held in place by an attack swing (CombatSystem): a path or the joystick is kept and followed when it lets go. */
  private held = false;
  actions: PlayerActionAnimations = NO_ACTION_ANIMATIONS;

  constructor(
    private readonly map: IsometricMap,
    readonly view: CharacterView,
    spawn: Point,
    /** Tiles of living monsters and NPCs (the scene sets them every frame); none = only the map collides. */
    occupancy: TileOccupancy = new TileOccupancy(map.layout.cols),
  ) {
    this.collision = new WalkerCollision(map.layout, occupancy, () => this.getFootprint());
    this.movement = new PlayerMovement(spawn, this.collision, PLAYER_MOVEMENT);
    // routes are planned on the same collision, keeping away from tiles the walk got stuck at a moment ago
    const avoided = new AvoidedTiles(map.layout.cols);
    const planning = new AvoidingGrid(this.collision, avoided, () => this.getFootprint());
    this.pathfinder = new Pathfinder(planning, { radius: PLAYER_MOVEMENT.radius });
    this.planning = planning;
    this.follower = new PathFollower(this.movement, this.pathfinder, planning, PLAYER_MOVEMENT.speed, planning);
    this.syncView();
  }

  /**
   * Desktop: by mouse only (click-to-move along a found path; no keyboard movement keys). Mobile: the virtual joystick
   * steers directly (with the same collision and speed) and wins over a path while it is held.
   */
  update(deltaMs: number): void {
    // held (an attack swing is playing): no step and no turn - what was asked for waits, nothing is dropped
    if (this.held) {
      this.state = 'idle';
      this.syncView();
      return;
    }
    const moved = this.steering ? this.steerStep(deltaMs) : this.followPath(deltaMs);
    this.state = moved ? 'walk' : 'idle';

    this.syncView();
  }

  /**
   * Walks to a point (tile space) along a found path. Returns false when there is no way there. `nearest` (a manual
   * click): an unreachable destination is walked as close as the way allows instead.
   */
  moveTo(goal: Point, opts: MoveOptions = {}): boolean {
    return this.follower.moveTo(goal, opts);
  }

  /**
   * Tiles routes never cross: the map's portals (stepping on one warps). A walk whose destination is on one of them (a
   * click on the portal) still walks onto it.
   */
  keepOff(tiles: Iterable<TileCoord>): void {
    this.planning.keepOff(tiles);
  }

  /** Could the player stand on this tile's centre now (map collision, monsters and NPCs)? */
  canStandOn(col: number, row: number): boolean {
    return this.pathfinder.standable(col, row);
  }

  /** Mobile joystick: walk in a ground (tile-space) unit direction until it is let go (null). */
  steer(direction: Point | null): void {
    this.steering = direction && (direction.x !== 0 || direction.y !== 0) ? { x: direction.x, y: direction.y } : null;
  }

  isSteering(): boolean {
    return this.steering !== null;
  }

  /**
   * The attack animation lock: while held the character stands where it is (idle at once, so the swing's clip is
   * never handed back to the walk cycle); a path or joystick direction given meanwhile is kept and followed as soon
   * as the hold ends.
   */
  hold(on: boolean): void {
    this.held = on;
    if (on) this.state = 'idle';
  }

  isHeld(): boolean {
    return this.held;
  }

  private steerStep(deltaMs: number): boolean {
    const dir = this.steering!;
    const d = directionFromGroundVector(dir.x, dir.y);
    if (d) this.facing = d;
    return this.movement.step(dir, deltaMs / 1000);
  }

  stopPath(): void {
    this.follower.stop();
  }

  hasPath(): boolean {
    return this.follower.hasPath();
  }

  /** Turns the (standing) character towards a tile-space point. */
  faceTowards(p: Point): void {
    const d = directionFromGroundVector(p.x - this.movement.position.x, p.y - this.movement.position.y);
    if (d) this.facing = d;
    this.syncView();
  }

  /** 4-way facing for action animations towards a point (attack / hit / cast / death). */
  actionFacingTowards(p: Point): ActionDirection {
    return actionDirectionFromGroundVector(p.x - this.movement.position.x, p.y - this.movement.position.y);
  }

  /** Stops at once where the player stands: no path, standing frame of the current facing (death). */
  halt(): void {
    this.stopPath();
    this.steering = null;
    this.state = 'idle';
    this.syncView();
  }

  /**
   * Moves the player to a point without touching its path or the joystick (a skill's leap, step by step): the
   * caller has checked the way; collision is not applied here.
   */
  place(p: Point): void {
    this.movement.position.x = p.x;
    this.movement.position.y = p.y;
    this.syncView();
  }

  /** Puts the player on a point at once (respawn). */
  teleport(p: Point): void {
    this.stopPath();
    this.steering = null;
    this.movement.position.x = p.x;
    this.movement.position.y = p.y;
    this.state = 'idle';
    this.syncView();
  }

  private followPath(deltaMs: number): boolean {
    const { moved, direction } = this.follower.update(deltaMs);
    const d = direction ? directionFromGroundVector(direction.x, direction.y) : null;
    if (d) this.facing = d;
    return moved;
  }

  /** Position in continuous tile space. */
  getTilePosition(): Point {
    return { ...this.movement.position };
  }

  getWorldPosition(): Point {
    return this.map.tileToWorld(this.movement.position.x, this.movement.position.y);
  }

  getFacing(): Direction {
    return this.facing;
  }

  getState(): MovementState {
    return this.state;
  }

  /** Collision footprint in tile space. */
  getFootprint(): TileBox {
    const { x, y } = this.movement.position;
    const r = PLAYER_MOVEMENT.radius;
    return { minX: x - r, minY: y - r, maxX: x + r, maxY: y + r };
  }

  /** Approximate on-screen area covered by the character sprite (for depth / occlusion tests). */
  getScreenRect(): Phaser.Geom.Rectangle {
    const world = this.getWorldPosition();
    // Covers both sheets: standing art reaches ~54 px above the feet, walk art ~60 px.
    return new Phaser.Geom.Rectangle(world.x - 15, world.y - 60, 30, 62);
  }

  private syncView(): void {
    const world = this.getWorldPosition();
    this.view.setPosition(world.x, world.y);
    this.view.setDepth(this.map.resolveDepth(this.getFootprint(), world.y, this.getScreenRect()));
    this.view.animator.setMotion(this.state === 'walk' ? 'walk' : 'stand', this.facing);
  }
}
