import type Phaser from 'phaser';
import type { ActionDirection } from '../../core/Direction';
import type { Gender } from '../../data/AppearanceCatalog';
import { AURA_IDS, auraParts, type AuraId, type AuraPart } from '../../characters/combat/VanguardVfxArt';
import type { VanguardWeaponSet } from '../../characters/combat/VanguardCombatArt';
import { auraFinished, auraOpacity, BUFF_AURA_TIMING, type AuraTiming } from './BuffAuraTiming';

export interface AuraOwner {
  /** The character's sprite now (position = ground root, scale, depth). */
  sprite(): Phaser.GameObjects.Sprite;
  gender: Gender;
  /** The stance the character shows now: weapon set (the aura's approved offsets are per stance) and 4-way facing. */
  weapon(): VanguardWeaponSet;
  facing(): ActionDirection;
  /** Hidden while the character itself is not shown (death). */
  visible(): boolean;
}

interface Running {
  id: AuraId;
  sprites: Phaser.GameObjects.Sprite[];
  parts: AuraPart[];
  stance: string;
  /** Since its buff was cast (ms): full opacity, then the fade (BuffAuraTiming). */
  elapsedMs: number;
}

/**
 * The buff auras (War Cry, Iron Will, and any later persistent buff aura): three looping pieces each, attached to the
 * character - `bodyBehind` under everything, `ground` over it and under the character, `bodyFront` over the character
 * (hair included) - at the approved per-stance offsets, at the character's scale, following every step.
 *
 * Shown only around the cast (BuffAuraTiming, global): a successful cast or recast plays the aura at its normal opacity
 * for 2 s, then it fades to nothing over 0.5 s and is removed - the buff itself keeps running its whole duration (its
 * icon and timer stay). A recast while it shows restarts it from full opacity; it is never doubled. An aura whose buff
 * ends (or is cleared) is removed at once. Both auras can show together, each on its own clock. Weapon or facing
 * changes only move the pieces to the other stance's approved offsets (the loop keeps playing). Visual only.
 */
export class BuffAuraLayer {
  private readonly running = new Map<AuraId, Running>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly owner: AuraOwner,
    private readonly timing: AuraTiming = BUFF_AURA_TIMING,
  ) {}

  /** A buff was successfully cast or recast: its aura plays from the start (replacing one still showing). */
  play(id: string): void {
    if (!isAuraId(id)) return;
    this.stop(id);
    this.start(id);
  }

  /** The buffs running now: the aura of one that ended is removed at once (nothing is started here). */
  sync(active: readonly string[]): void {
    for (const id of [...this.running.keys()]) if (!active.includes(id)) this.stop(id);
  }

  /** Every frame: on the character, in its stance, at its opacity; one that has faded out is removed. */
  update(deltaMs = 0): void {
    if (!this.running.size) return;
    for (const r of [...this.running.values()]) {
      r.elapsedMs += deltaMs;
      if (auraFinished(r.elapsedMs, this.timing)) this.stop(r.id);
    }
    if (!this.running.size) return;
    const body = this.owner.sprite();
    const visible = this.owner.visible();
    const stance = `${this.owner.weapon()}_${this.owner.facing()}`;
    for (const r of this.running.values()) {
      if (r.stance !== stance) {
        r.parts = auraParts(r.id, this.owner.gender, this.owner.weapon(), this.owner.facing());
        r.stance = stance;
        r.sprites.forEach((s, i) => s.setOrigin(r.parts[i]!.originX, r.parts[i]!.originY));
      }
      const opacity = auraOpacity(r.elapsedMs, this.timing);
      r.sprites.forEach((s, i) => {
        s.setPosition(body.x, body.y)
          .setScale(Math.abs(body.scaleX), Math.abs(body.scaleY))
          .setDepth(body.depth + r.parts[i]!.layer * 0.1)
          .setAlpha(opacity)
          .setVisible(visible);
      });
    }
  }

  /** The auras showing now. */
  get activeIds(): AuraId[] {
    return [...this.running.keys()];
  }

  /** Sprites on screen (3 per aura). */
  get spriteCount(): number {
    let n = 0;
    for (const r of this.running.values()) n += r.sprites.length;
    return n;
  }

  /** For checks: each running piece's texture, depth and whether its loop is playing. */
  get pieces(): { id: AuraId; texture: string; depth: number; playing: boolean; x: number; y: number; alpha: number }[] {
    return [...this.running.values()].flatMap((r) => r.sprites.map((s) => ({ id: r.id, texture: s.texture.key, depth: s.depth, playing: s.anims.isPlaying, x: s.x, y: s.y, alpha: s.alpha })));
  }

  clear(): void {
    for (const id of [...this.running.keys()]) this.stop(id);
  }

  /** Scene shutdown: Phaser destroys the sprites itself - only forget them. */
  dispose(): void {
    this.running.clear();
  }

  private start(id: AuraId): void {
    const parts = auraParts(id, this.owner.gender, this.owner.weapon(), this.owner.facing());
    if (!parts.every((p) => this.scene.textures.exists(p.texture) && this.scene.anims.exists(p.anim))) return; // art not loaded: nothing shown
    const sprites = parts.map((p) => {
      const s = this.scene.add.sprite(0, 0, p.texture).setOrigin(p.originX, p.originY);
      s.play(p.anim);
      return s;
    });
    this.running.set(id, { id, sprites, parts, stance: `${this.owner.weapon()}_${this.owner.facing()}`, elapsedMs: 0 });
    this.update();
  }

  private stop(id: AuraId): void {
    const r = this.running.get(id);
    if (!r) return;
    for (const s of r.sprites) s.destroy();
    this.running.delete(id);
  }
}

function isAuraId(id: string): id is AuraId {
  return (AURA_IDS as readonly string[]).includes(id);
}
