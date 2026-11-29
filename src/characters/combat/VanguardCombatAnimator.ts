import Phaser from 'phaser';
import type { ActionDirection, Direction } from '../../core/Direction';
import type { PlayerAction, PlayerActionAnimations } from '../../player/PlayerController';
import { bodyNormalizeFor } from '../CharacterBodyMetrics';
import { CHARACTER_CANVAS_ROOT, CHARACTER_FRAME_HEIGHT, CHARACTER_FRAME_WIDTH } from '../CharacterSheetLayout';
import type { CharacterView } from '../CharacterView';
import { isVanguardAttackClip, isVanguardCastClip, VANGUARD_WEAPON_CLIPS, vanguardAnimKey, vanguardSheetKey, type VanguardCastClip, type VanguardClip, type VanguardCombatSet, type VanguardStanceSet, type VanguardWeaponSet } from './VanguardCombatArt';

/** 8-way facing -> the 4 combat facings (combat sheets have SE, SW, NE, NW). */
const FOUR_WAY: Record<Direction, ActionDirection> = { N: 'NE', NE: 'NE', E: 'SE', SE: 'SE', S: 'SW', SW: 'SW', W: 'NW', NW: 'NW' };

/**
 * The Vanguard's combat clips on the character sprite (the PlayerController action hook), by the set in hand - the
 * Greatsword's, the Sword & Shield's, or the unarmed set with neither of the two:
 *   - the set's combat idle loops while in combat and standing (its first frame is the approved stance);
 *   - an attack plays the clip the combat system chose (the set's basic attack, or a skill's own clip);
 *   - the set's hit reaction when hit - never cutting off an attack (the red flash still shows);
 *   - a cast plays the shared cast clip the combat system names (the weapon's `greatsword_cast` / `sword_shield_cast`)
 *     when this character has that sheet - otherwise nothing plays and the cast goes off without a clip.
 * One-shots return to the combat idle. Walking hands the sprite back to the 8-direction walk / static art. Equipping or
 * unequipping switches the set at once (the next idle, swing or hit uses the new one). Frames share the static canvas
 * root (32, 57) and the body scale, so switching never moves or resizes the character. Visual only.
 */
export class VanguardCombatAnimator implements PlayerActionAnimations {
  private acting: VanguardClip | VanguardCastClip | null = null;
  private stance: VanguardStanceSet | null = null;
  private facing: ActionDirection = 'SE';
  private inCombat = false;

  constructor(
    private readonly view: CharacterView,
    private readonly set: VanguardCombatSet,
    /** The weapon set in hand now (null: none of the Vanguard's two). */
    private readonly weapon: () => VanguardWeaponSet | null,
  ) {
    view.sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, this.onComplete, this);
  }

  play(action: PlayerAction, facing: ActionDirection, timeScale = 1, attackClip?: string): boolean {
    const set = this.stanceSet();
    let clip: VanguardClip | VanguardCastClip | null = null;
    if (action === 'attack') clip = isVanguardAttackClip(attackClip) ? attackClip : VANGUARD_WEAPON_CLIPS[set].basic;
    else if (action === 'hit') clip = VANGUARD_WEAPON_CLIPS[set].hit;
    // a cast: the shared cast clip named by the caller, when its sheet is loaded for this look
    else if (action === 'cast') clip = isVanguardCastClip(attackClip) && this.view.sprite.scene.textures.exists(vanguardSheetKey(this.set, attackClip)) ? attackClip : null;
    if (!clip) return false;
    const isHit = action === 'hit';
    if (isHit && this.acting && !this.isHitClip(this.acting)) return false;
    this.facing = facing;
    this.acting = clip;
    this.stance = null;
    this.show(clip, timeScale);
    return true;
  }

  /** The clip playing now (null = none). */
  getActing(): VanguardClip | VanguardCastClip | null {
    return this.acting;
  }

  isInStance(): boolean {
    return this.stance !== null;
  }

  /** The 4-way facing the combat art shows now. */
  getFacing(): ActionDirection {
    return this.facing;
  }

  /** Per frame: the weapon's combat idle while in combat and standing; walking (or leaving combat) gives the sprite back. */
  update(inCombat: boolean, moving: boolean, facing: Direction): void {
    this.inCombat = inCombat;
    if (moving) {
      this.facing = FOUR_WAY[facing];
      if (this.acting || this.stance) this.release();
      return;
    }
    if (this.acting) return;
    const want = inCombat ? this.stanceSet() : null;
    if (want === this.stance) return;
    if (want) {
      // (also when the weapon set changed while standing in combat: the other set's idle takes over)
      this.stance = want;
      this.show(VANGUARD_WEAPON_CLIPS[want].idle);
    } else {
      this.release();
    }
  }

  /** Stops every clip and hands the sprite back (death, respawn). */
  reset(): void {
    this.release();
  }

  /** The clip set for what is in hand now: a weapon set, else the unarmed set. */
  private stanceSet(): VanguardStanceSet {
    return this.weapon() ?? 'unarmed';
  }

  private isHitClip(clip: VanguardClip | VanguardCastClip): boolean {
    return clip === 'greatsword_hit_reaction' || clip === 'sword_shield_hit_reaction' || clip === 'unarmed_hit_reaction';
  }

  private show(clip: VanguardClip | VanguardCastClip, timeScale = 1): void {
    const sprite = this.view.sprite;
    this.view.animator.setHeld(true);
    const normalize = bodyNormalizeFor(this.view.getTextureKey()) ?? 1;
    sprite.setOrigin(CHARACTER_CANVAS_ROOT.x / CHARACTER_FRAME_WIDTH, CHARACTER_CANVAS_ROOT.y / CHARACTER_FRAME_HEIGHT);
    sprite.setScale(this.view.animator.getBaseScale() * normalize);
    sprite.play({ key: vanguardAnimKey(this.set, clip, this.facing), timeScale });
  }

  private release(): void {
    this.acting = null;
    this.stance = null;
    if (this.view.animator.isHeld()) {
      this.view.sprite.stop();
      this.view.animator.setHeld(false);
    }
  }

  private onComplete(anim: Phaser.Animations.Animation): void {
    if (!this.acting || !anim.key.startsWith(`player.${this.set.key}.${this.acting}.`)) return;
    this.acting = null;
    if (this.inCombat) {
      const set = this.stanceSet();
      this.stance = set;
      this.show(VANGUARD_WEAPON_CLIPS[set].idle);
    } else {
      this.release();
    }
  }
}
