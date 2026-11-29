import type Phaser from 'phaser';
import type { ActionDirection } from '../../core/Direction';
import type { Gender } from '../../data/AppearanceCatalog';
import { AURA_IDS, auraParts, type AuraId, type AuraPart } from '../../characters/combat/VanguardVfxArt';
import type { VanguardWeaponSet } from '../../characters/combat/VanguardCombatArt';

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
}

/**
 * The buff auras (War Cry, Iron Will): three looping pieces each, attached to the character - `bodyBehind` under
 * everything, `ground` over it and under the character, `bodyFront` over the character (hair included) - at the
 * approved per-stance offsets, at the character's scale, following every step. An aura loops for as long as its buff
 * runs and is removed the moment it ends; both can show together; the same aura is never doubled. Weapon or facing
 * changes only move the pieces to the other stance's approved offsets (the loop keeps playing). Visual only.
 */
export class BuffAuraLayer {
  private readonly running = new Map<AuraId, Running>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly owner: AuraOwner,
  ) {}

  /** The auras that should show now: starts the missing ones, removes the ended ones (never restarts a running one). */
  sync(active: readonly string[]): void {
    for (const id of AURA_IDS) {
      const on = active.includes(id);
      if (on && !this.running.has(id)) this.start(id);
      else if (!on && this.running.has(id)) this.stop(id);
    }
  }

  /** Every frame: on the character, in its stance. */
  update(): void {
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
      r.sprites.forEach((s, i) => {
        s.setPosition(body.x, body.y)
          .setScale(Math.abs(body.scaleX), Math.abs(body.scaleY))
          .setDepth(body.depth + r.parts[i]!.layer * 0.1)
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
  get pieces(): { id: AuraId; texture: string; depth: number; playing: boolean; x: number; y: number }[] {
    return [...this.running.values()].flatMap((r) => r.sprites.map((s) => ({ id: r.id, texture: s.texture.key, depth: s.depth, playing: s.anims.isPlaying, x: s.x, y: s.y })));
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
    this.running.set(id, { id, sprites, parts, stance: `${this.owner.weapon()}_${this.owner.facing()}` });
    this.update();
  }

  private stop(id: AuraId): void {
    const r = this.running.get(id);
    if (!r) return;
    for (const s of r.sprites) s.destroy();
    this.running.delete(id);
  }
}
