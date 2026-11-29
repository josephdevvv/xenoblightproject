import type Phaser from 'phaser';
import { DEPTH } from '../../config/constants';
import type { ActionDirection } from '../../core/Direction';
import type { Point } from '../../core/types';
import type { VanguardSkillVfx, VanguardVfxPart } from '../../characters/combat/VanguardVfxArt';
import { FACING_STEP } from '../SkillFootprint';

const ANIMATION_COMPLETE = 'animationcomplete';

export interface VanguardVfxCaster {
  /** The caster's sprite now (position = ground root, scale = the drawn scale, depth = its place in the world). */
  sprite(): Phaser.GameObjects.Sprite;
  alive(): boolean;
  /** World px of a tile-space step (the isometric projection): where one tile along a facing lies on screen. */
  tileToWorld(x: number, y: number): Point;
  tilePosition(): Point;
}

interface Active {
  sprite: Phaser.GameObjects.Sprite;
  part: VanguardVfxPart;
  /** World offset of a "tiles forward" copy (px). */
  shift: Point;
  /** Where an anchored part stays. */
  fixed: Point | null;
  depth: number;
}

/**
 * The Vanguard's skill effects: separate sprites, never part of the character sheet. An `onCaster` part follows the
 * caster while it plays (drawn over the caster at DEPTH.AttackVfx, or just under its sprite); an `anchored` part stays
 * on the ground where the skill landed and is depth-sorted there (its behind layer under the caster, its front layer
 * over it), so the caster may walk away while it finishes. Parts are drawn at the caster's own scale (x the part's
 * footprint scale) with nearest-neighbour pixels; the caster and the weapon are never scaled. One-shot, pooled, no
 * input, no body. Death ends the following parts; clear() ends everything; dispose() on scene shutdown.
 */
export class VanguardVfxLayer {
  private readonly active: Active[] = [];
  private readonly pool: Phaser.GameObjects.Sprite[] = [];
  private spawned = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly caster: VanguardVfxCaster,
  ) {}

  /** Starts a skill's effect now. `speed`: the clip's playback speed (the effect keeps time with it). */
  play(vfx: VanguardSkillVfx, facing: ActionDirection, speed = 1): number {
    let started = 0;
    const body = this.caster.sprite();
    for (const part of vfx.parts) {
      if (!this.scene.textures.exists(part.texture) || !this.scene.anims.exists(part.anim)) continue;
      const sprite = this.pool.pop() ?? this.create();
      const scale = Math.abs(body.scaleX) * part.scale;
      const shift = this.forward(facing, part.tilesForward);
      const fixed = part.follow ? null : { x: body.x + part.offsetX * Math.abs(body.scaleX), y: body.y + part.offsetY * Math.abs(body.scaleY) };
      const depth = part.order === 'over' ? (part.follow ? DEPTH.AttackVfx : body.depth + 0.5) : body.depth - 0.5;
      const entry: Active = { sprite, part, shift, fixed, depth };
      this.active.push(entry);
      this.spawned++;
      sprite.setTexture(part.texture).setOrigin(part.originX, part.originY).setScale(scale).setAlpha(1).setVisible(true).setActive(true);
      this.place(entry);
      sprite.play({ key: part.anim, timeScale: speed > 0 ? speed : 1 });
      started++;
    }
    return started;
  }

  /** Every frame: following parts stay on the caster; a dead caster ends them. */
  update(): void {
    if (!this.active.length) return;
    if (!this.caster.alive()) {
      for (const e of [...this.active]) if (e.part.follow) this.release(e.sprite);
    }
    for (const e of this.active) this.place(e);
  }

  get activeCount(): number {
    return this.active.length;
  }

  get stats(): { created: number; spawned: number; pooled: number } {
    return { created: this.active.length + this.pool.length, spawned: this.spawned, pooled: this.pool.length };
  }

  /** What is playing now (for checks): texture, world position, scale. */
  get playing(): { texture: string; x: number; y: number; scale: number; follow: boolean }[] {
    return this.active.map((e) => ({ texture: e.part.texture, x: e.sprite.x, y: e.sprite.y, scale: e.sprite.scaleX, follow: e.part.follow }));
  }

  clear(): void {
    for (const e of [...this.active]) this.release(e.sprite);
  }

  dispose(): void {
    this.active.length = 0;
    this.pool.length = 0;
  }

  /** World px of `tiles` steps along a facing (the map's own projection, so the copy lies on the next tile row). */
  private forward(facing: ActionDirection, tiles: number): Point {
    if (!tiles) return { x: 0, y: 0 };
    const p = this.caster.tilePosition();
    const f = FACING_STEP[facing];
    const a = this.caster.tileToWorld(p.x, p.y);
    const b = this.caster.tileToWorld(p.x + f.x * tiles, p.y + f.y * tiles);
    return { x: b.x - a.x, y: b.y - a.y };
  }

  private create(): Phaser.GameObjects.Sprite {
    const sprite = this.scene.add.sprite(0, 0, '__DEFAULT').setVisible(false);
    sprite.on(ANIMATION_COMPLETE, () => this.release(sprite));
    return sprite;
  }

  private place(e: Active): void {
    if (e.fixed) {
      e.sprite.setPosition(Math.round(e.fixed.x), Math.round(e.fixed.y)).setDepth(e.depth);
      return;
    }
    const body = this.caster.sprite();
    e.sprite.setPosition(Math.round(body.x + e.shift.x), Math.round(body.y + e.shift.y)).setDepth(e.part.order === 'over' ? DEPTH.AttackVfx : body.depth - 0.5);
  }

  private release(sprite: Phaser.GameObjects.Sprite): void {
    const i = this.active.findIndex((e) => e.sprite === sprite);
    if (i < 0) return;
    this.active.splice(i, 1);
    sprite.stop();
    sprite.setVisible(false).setActive(false);
    this.pool.push(sprite);
  }
}
