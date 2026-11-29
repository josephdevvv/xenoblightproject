import Phaser from 'phaser';
import type { Point } from '../core/types';
import { PlayerMovement, type CollisionQuery } from '../player/PlayerMovement';
import { createNameLabel, NAME_LABEL_COLORS } from '../ui/world/WorldNameLabel';
import { NameplateBars } from '../ui/world/NameplateBars';
import type { IsometricMap } from '../world/IsometricMap';
import type { TileBox } from '../world/structures/StructureLayer';
import { MONSTER_FACINGS, facingForDirection, type MonsterFacing } from './art/MonsterArt';
import { MonsterAnimator } from './MonsterAnimator';
import { monsterInfoName, type MonsterDefinition } from './MonsterDefinition';
import { WanderBehavior } from './WanderBehavior';
import type { MonsterSound } from '../audio/SfxRules';
import { ELITE_RESPAWNS } from './EliteRespawn';

let nextMonsterId = 1;

/** Chasing / returning without progress for this long = give up (walk home / snap home). */
const STUCK_MS = 1500;
/** Seconds the corpse stays (after the death clip) before fading out. */
const CORPSE_MS = 900;
const FADE_MS = 450;
/**
 * Aggressive monsters: after giving up on a target it could not reach, it waits at least this long before it chases
 * again, and does not chase again while the player still stands where the failed chase was heading.
 */
export const AGGRO_RETRY_MS = 4000;
/** "Still standing there": within this many tiles of the spot the unreachable chase was heading for. */
export const AGGRO_SAME_SPOT_TILES = 1.5;

/** Why a monster is chasing: it was attacked (retaliation, leash rules) or it saw the player (aggressive, its radius). */
export type ChaseReason = 'retaliate' | 'aggro';

/**
 * Behaviour states. `wander` is the original idle wandering; `chase` starts when the monster is attacked
 * (retaliation: approach, then attack at its interval); `return` walks home and heals; `dying` plays the
 * death clip; `gone` waits to respawn at the spawn point.
 */
export type MonsterMode = 'wander' | 'chase' | 'return' | 'dying' | 'gone';

/** What a monster needs from the combat system each frame. */
export interface MonsterCombatContext {
  /** The player's position while it can be fought, else null (defeated / respawning). */
  player: Point | null;
  /** A monster attack reached its contact frame: resolve the hit there (once per attack). */
  onAttackContact(monster: MonsterEntity): void;
}

/**
 * One monster in the world: an animated sprite on its ground root (MonsterAnimator), its name and a small
 * HP bar under its feet, wandering / retaliating movement (same tile-space movement + collision as the
 * player) and its combat state (HP, death, respawn). Damage and hit chance are decided by the combat
 * system; the monster only receives the result.
 */
export class MonsterEntity {
  readonly id = `monster-${nextMonsterId++}`;
  readonly animator: MonsterAnimator;
  /** Name label, anchored to the ground root (never to the animated frame). */
  readonly label: Phaser.GameObjects.Text;
  /** Spawn point in continuous tile space (centre of the wander circle, respawn point). */
  readonly home: Point;
  /** Name + green HP bar under the ground root (shared nameplate style). */
  private readonly hpBar: NameplateBars;
  private targeted = false;
  private readonly movement: PlayerMovement;
  private readonly behavior: WanderBehavior | null;
  /** Its sounds (attack animation starts / damaged / dies) - the scene plays them by distance (audio/SfxRules MONSTER_SFX). */
  onSound: ((sound: MonsterSound) => void) | null = null;
  private mode: MonsterMode = 'wander';
  private hp: number;
  private attackCooldownMs = 0;
  private stuckMs = 0;
  private respawnInMs = 0;
  /** Flying monsters: bobbing clock and the shadow on the ground point. */
  private flightClock = 0;
  private readonly shadow: Phaser.GameObjects.Ellipse | null;
  private lifeCount = 1;
  private chaseReason: ChaseReason = 'retaliate';
  /** Aggressive monsters: no new chase before this runs out, nor near the spot of the last unreachable target. */
  private aggroBlockedMs = 0;
  private unreachableSpot: Point | null = null;
  /**
   * Called whenever it is attacked (a hit, a miss or the killing blow) - the spawner's Social Aggro hook. Joining the
   * fight (joinFight) never calls it, so the call never spreads further.
   */
  onProvoked: ((monster: MonsterEntity) => void) | null = null;
  /** Elites: the spawn point's key in the respawn book (ELITE_RESPAWNS) - its respawn runs on that wall clock. */
  eliteKey: string | null = null;

  constructor(
    scene: Phaser.Scene,
    private readonly map: IsometricMap,
    readonly definition: MonsterDefinition,
    /** Spawn position in continuous tile space. */
    position: Point,
    collision: CollisionQuery,
    seed: number,
  ) {
    this.home = { ...position };
    this.hp = definition.combat.maxHp;
    this.movement = new PlayerMovement(position, collision, {
      speed: definition.behavior?.speed ?? definition.combat.chaseSpeed,
      radius: definition.footprintRadius,
    });
    this.behavior = definition.behavior?.type === 'wander' ? new WanderBehavior(this.home, definition.behavior, seed) : null;

    // Deterministic starting facing so a group of the same monster does not all look the same way.
    const facing: MonsterFacing = MONSTER_FACINGS[Math.abs(seed) % MONSTER_FACINGS.length];
    this.animator = new MonsterAnimator(scene, definition.art, facing);
    // its name (an Elite is marked: "[Elite] Giant Land Jellyfish")
    this.label = createNameLabel(scene, monsterInfoName(definition), NAME_LABEL_COLORS.monster);
    this.hpBar = new NameplateBars(scene, ['hp']);
    this.shadow = definition.flight ? scene.add.ellipse(0, 0, 18, 7, 0x000000, 0.32) : null;
    this.syncSprite();
  }

  /** How far the body is drawn above the ground point now (0 for monsters that walk). */
  private lift(): number {
    const f = this.definition.flight;
    if (!f) return 0;
    if (!this.isAlive()) return f.heightPx; // the death clip falls from the flying height by itself
    return f.heightPx + Math.round(Math.sin((this.flightClock / f.bobPeriodMs) * Math.PI * 2) * f.bobPx);
  }

  /** The animated body sprite (bounds, picking, depth). */
  get sprite(): Phaser.GameObjects.Sprite {
    return this.animator.sprite;
  }

  /** Current position in continuous tile space. */
  get position(): Point {
    return this.movement.position;
  }

  /** World position of the feet. */
  get world(): Point {
    return this.map.tileToWorld(this.movement.position.x, this.movement.position.y);
  }

  get moves(): boolean {
    return this.behavior !== null;
  }

  getMode(): MonsterMode {
    return this.mode;
  }

  getHp(): number {
    return this.hp;
  }

  /** Can be targeted, damaged and blocks other monsters. */
  /** Which life this is (1 = first spawn, +1 per respawn): kill rewards are paid once per life. */
  get life(): number {
    return this.lifeCount;
  }

  isAlive(): boolean {
    return this.mode !== 'dying' && this.mode !== 'gone';
  }

  isWalking(): boolean {
    return this.behavior?.isWalking() ?? false;
  }

  /** Ground footprint in tile space (at the current position, or at `at`). */
  footprint(at: Point = this.movement.position): TileBox {
    const r = this.definition.footprintRadius;
    return { minX: at.x - r, minY: at.y - r, maxX: at.x + r, maxY: at.y + r };
  }

  /** Marks the player's target (name highlighted). Repainted only when it changes. */
  setTargeted(on: boolean): void {
    if (on === this.targeted) return;
    this.targeted = on;
    this.label.setColor(on ? '#ffd27a' : NAME_LABEL_COLORS.monster);
  }

  /** The name is highlighted as the target. */
  get isTargeted(): boolean {
    return this.targeted;
  }

  /**
   * Applies a landed hit (amount already decided by the combat rules). Returns false when the monster
   * cannot be damaged (dying / gone) - so a late hit never counts twice. Getting hit makes it retaliate.
   */
  takeDamage(amount: number): boolean {
    if (!this.isAlive()) return false;
    this.onProvoked?.(this); // attacked: its kind nearby may join (Social Aggro), even when this blow kills it
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp === 0) {
      this.die();
      return true;
    }
    // damaged and still alive: its hit sound (a miss - 0 damage - only wakes it up)
    if (amount > 0) this.onSound?.('hit');
    if (this.mode === 'wander' || this.mode === 'return') this.startChase();
    this.chaseReason = 'retaliate'; // attacked: the normal retaliation rules from now on (also after an aggressive start)
    // mid-attack the attack still lands: only flash red; otherwise play the hit reaction
    if (this.animator.isAttacking()) this.animator.flash();
    else this.animator.hit();
    this.drawHpBar();
    return true;
  }

  /** Stops fighting (player defeated): walk home and heal. */
  disengage(): void {
    if (this.mode === 'chase') this.startReturn();
  }

  /**
   * Social Aggro: another of its kind nearby was attacked - it joins the fight against the same attacker (the player)
   * when it is alive and not fighting yet. It does not alert anyone itself (no chain).
   */
  joinFight(): boolean {
    if (this.mode !== 'wander' && this.mode !== 'return') return false;
    this.startChase();
    this.chaseReason = 'retaliate';
    return true;
  }

  /** Why it chases now (only meaningful in the 'chase' mode). */
  getChaseReason(): ChaseReason {
    return this.chaseReason;
  }

  /** An Elite that died before this map was entered: it starts gone and comes back when its respawn time is up. */
  startGone(): void {
    this.mode = 'gone';
    this.hp = 0;
    this.sprite.setVisible(false);
    this.label.setVisible(false);
    this.shadow?.setVisible(false);
    this.hpBar.setVisible(false);
  }

  /**
   * Advances movement / combat by one frame.
   * @param canStand whether this monster may stand at a point (collision + other monsters + buildings)
   */
  update(deltaMs: number, canStand: (p: Point) => boolean, ctx: MonsterCombatContext): void {
    if (this.definition.flight && this.isAlive()) {
      this.flightClock = (this.flightClock + deltaMs) % this.definition.flight.bobPeriodMs;
      this.animator.sprite.y = Math.round(this.world.y) - this.lift();
    }
    if (this.eliteKey && !this.isAlive()) this.respawnInMs = ELITE_RESPAWNS.remainingMs(this.eliteKey); // wall clock
    this.aggroBlockedMs = Math.max(0, this.aggroBlockedMs - deltaMs);
    switch (this.mode) {
      case 'gone':
        if (!this.eliteKey) this.respawnInMs -= deltaMs;
        // never pop up on top of the player
        if (this.respawnInMs <= 0 && (!ctx.player || Math.hypot(ctx.player.x - this.home.x, ctx.player.y - this.home.y) > 2)) this.respawn();
        return;
      case 'dying':
        // the respawn delay counts from the death itself; the death clip and fade always play out first
        if (!this.eliteKey) this.respawnInMs -= deltaMs;
        return;
      case 'chase':
        this.updateChase(deltaMs, ctx);
        return;
      case 'return':
        this.updateReturn(deltaMs);
        return;
      case 'wander':
        if (this.seesPlayer(ctx.player)) {
          this.startChase();
          this.chaseReason = 'aggro';
          this.updateChase(deltaMs, ctx);
          return;
        }
        this.updateWander(deltaMs, canStand);
        return;
    }
  }

  /** Aggressive monsters: the player is within its radius and not where an earlier chase could not reach. */
  private seesPlayer(player: Point | null): boolean {
    const a = this.definition.aggressive;
    if (!a || !player || this.aggroBlockedMs > 0) return false;
    const p = this.movement.position;
    if (Math.hypot(player.x - p.x, player.y - p.y) > a.radiusTiles) return false;
    const spot = this.unreachableSpot;
    if (spot && Math.hypot(player.x - spot.x, player.y - spot.y) <= AGGRO_SAME_SPOT_TILES) return false;
    this.unreachableSpot = null;
    return true;
  }

  destroy(): void {
    this.animator.destroy();
    this.label.destroy();
    this.hpBar.destroy();
    this.shadow?.destroy();
  }

  // ---------------------------------------------------------------------------------------------

  private updateWander(deltaMs: number, canStand: (p: Point) => boolean): void {
    if (!this.behavior) return;
    const direction = this.behavior.update(this.movement.position, deltaMs, canStand);
    if (!direction) {
      this.animator.setMotion(false);
      return;
    }
    const before = { ...this.movement.position };
    const moved = this.movement.step(direction, deltaMs / 1000);
    const radius = this.definition.behavior?.radiusTiles ?? 0;
    const p = this.movement.position;
    if (Math.hypot(p.x - this.home.x, p.y - this.home.y) > radius) {
      // Sliding along a wall pushed it outside its circle: step back and choose another destination.
      p.x = before.x;
      p.y = before.y;
      this.behavior.blocked();
      this.animator.setMotion(false);
      return;
    }
    if (!moved) {
      this.behavior.blocked();
      this.animator.setMotion(false);
      return;
    }
    this.animator.setMotion(true, facingForDirection(p.x - before.x, p.y - before.y, this.animator.getFacing()));
    this.syncSprite();
  }

  private updateChase(deltaMs: number, ctx: MonsterCombatContext): void {
    const c = this.definition.combat;
    const p = this.movement.position;
    this.attackCooldownMs = Math.max(0, this.attackCooldownMs - deltaMs);
    if (!ctx.player || Math.hypot(p.x - this.home.x, p.y - this.home.y) > c.leashTiles) {
      this.startReturn();
      return;
    }
    const target = ctx.player;
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const dist = Math.hypot(dx, dy);
    // an aggressive chase (not provoked) ends once the player is beyond its radius: back to its roaming
    const aggro = this.definition.aggressive;
    if (this.chaseReason === 'aggro' && aggro && dist > aggro.radiusTiles && !this.animator.isAttacking()) {
      this.startReturn();
      return;
    }
    const facing = facingForDirection(dx, dy, this.animator.getFacing());
    if (dist <= c.attackRange) {
      this.stuckMs = 0;
      if (!this.animator.isAttacking()) this.animator.setMotion(false, facing);
      if (this.attackCooldownMs === 0 && !this.animator.isAttacking()) {
        this.attackCooldownMs = c.attackIntervalMs;
        this.animator.setMotion(false, facing);
        this.animator.attack(undefined, () => ctx.onAttackContact(this));
        this.onSound?.('attack'); // with the first frame of its attack animation
      }
      this.syncSprite();
      return;
    }
    if (this.animator.isAttacking()) return; // finish the swing before moving again
    this.moveTowards(dx / dist, dy / dist, deltaMs, facing, () => {
      if (this.chaseReason === 'aggro') {
        // could not reach the player: give up, and do not try again at once nor while the player stays there
        this.aggroBlockedMs = AGGRO_RETRY_MS;
        this.unreachableSpot = { ...target };
      }
      this.startReturn();
    });
  }

  private updateReturn(deltaMs: number): void {
    const p = this.movement.position;
    const dx = this.home.x - p.x;
    const dy = this.home.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.15) {
      this.mode = 'wander';
      this.heal();
      this.animator.setMotion(false);
      return;
    }
    const facing = facingForDirection(dx, dy, this.animator.getFacing());
    this.moveTowards(dx / dist, dy / dist, deltaMs, facing, () => {
      // cannot walk back (blocked): put it home rather than leave it stranded
      p.x = this.home.x;
      p.y = this.home.y;
      this.mode = 'wander';
      this.heal();
      this.animator.setMotion(false);
      this.syncSprite();
    });
  }

  private moveTowards(dx: number, dy: number, deltaMs: number, facing: MonsterFacing, onStuck: () => void): void {
    const base = this.definition.behavior?.speed ?? this.definition.combat.chaseSpeed;
    const moved = this.movement.step({ x: dx, y: dy }, deltaMs / 1000, this.definition.combat.chaseSpeed / base);
    this.animator.setMotion(moved, facing);
    if (!moved) {
      this.stuckMs += deltaMs;
      if (this.stuckMs > STUCK_MS) {
        this.stuckMs = 0;
        onStuck();
      }
      return;
    }
    this.stuckMs = 0;
    this.syncSprite();
  }

  private startChase(): void {
    this.mode = 'chase';
    this.stuckMs = 0;
    // first swing comes a moment after being provoked
    this.attackCooldownMs = Math.min(this.attackCooldownMs, this.definition.combat.attackIntervalMs * 0.4);
  }

  private startReturn(): void {
    this.mode = 'return';
    this.stuckMs = 0;
  }

  private heal(): void {
    this.hp = this.definition.combat.maxHp;
    this.drawHpBar();
  }

  private die(): void {
    this.mode = 'dying';
    this.onSound?.('death'); // once per death: a dying monster cannot be damaged again (takeDamage refuses)
    this.respawnInMs = this.definition.combat.respawnMs;
    if (this.eliteKey) ELITE_RESPAWNS.died(this.eliteKey, this.definition.combat.respawnMs);
    this.hpBar.setVisible(false);
    this.animator.die(() => {
      const scene = this.sprite.scene;
      scene.time.delayedCall(CORPSE_MS, () => {
        scene.tweens.add({
          targets: [this.sprite, this.label, ...(this.shadow ? [this.shadow] : [])],
          alpha: 0,
          duration: FADE_MS,
          onComplete: () => {
            this.sprite.setVisible(false);
            this.label.setVisible(false);
            this.shadow?.setVisible(false);
            this.mode = 'gone';
          },
        });
      });
    });
  }

  private respawn(): void {
    if (this.eliteKey) ELITE_RESPAWNS.respawned(this.eliteKey);
    this.lifeCount++;
    this.chaseReason = 'retaliate';
    this.aggroBlockedMs = 0;
    this.unreachableSpot = null;
    const p = this.movement.position;
    p.x = this.home.x;
    p.y = this.home.y;
    this.hp = this.definition.combat.maxHp;
    this.attackCooldownMs = 0;
    this.mode = 'wander';
    this.animator.reset();
    this.sprite.setAlpha(1).setVisible(true);
    this.label.setAlpha(1).setVisible(true);
    this.shadow?.setAlpha(1).setVisible(true);
    this.drawHpBar();
    this.syncSprite();
  }

  /** The green HP bar: always under a living monster's name, hidden from its death until it respawns. */
  private drawHpBar(): void {
    this.hpBar.set('hp', this.hp, this.definition.combat.maxHp);
    this.hpBar.setVisible(this.isAlive());
  }

  private syncSprite(): void {
    const world = this.world;
    const x = Math.round(world.x);
    const y = Math.round(world.y);
    // Same depth rule as characters: screen Y of the feet, corrected against nearby structure walls.
    const depth = this.map.resolveDepth(this.footprint(), world.y, this.animator.sprite.getBounds());
    this.animator.setRoot(x, y - this.lift(), depth);
    this.shadow?.setPosition(x, y).setDepth(depth - 1);
    // the green HP bar right under the feet, the name under it (it keeps that place while the bar is hidden)
    this.label.setPosition(x, this.hpBar.place(x, y));
  }
}
