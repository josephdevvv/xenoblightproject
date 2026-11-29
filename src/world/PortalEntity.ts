import Phaser from 'phaser';
import type { Point } from '../core/types';
import { QuestMarker } from '../ui/world/QuestMarker';
import type { IsometricMap } from './IsometricMap';
import { portalArrowShown, portalVisible, portalVisualCentre, tileCentre, type PortalClip, type PortalDefinition, type PortalState } from './Portals';


/**
 * A portal on the map: its 64 x 128 animation (1x, crisp) with the art's own ground anchor on its drawn spot (28 px to the right of its tile - Portals), in the
 * facing of its placement, sorted with the scenery like an NPC,
 * hidden while locked. It loops while open; the moment it is opened in front of the player it plays its summon clip
 * once first (a gate that is already open when the map loads simply loops). While it waits to be gone through, the quest marker arrow floats above it (the same
 * arrow NPCs show). Not blocking: walking onto its tile warps (GameScene); a click on it walks onto it.
 */
export class PortalEntity {
  readonly image: Phaser.GameObjects.Sprite;
  private readonly arrow: QuestMarker;
  private readonly loopAnim: string | null;
  private readonly summonAnim: string | null;
  private shownState: PortalState | null = null;
  /** Where the arrow floats (the marker keeps this very point: moving it moves the arrow). */
  private readonly arrowAt: { x: number; y: number };

  constructor(
    scene: Phaser.Scene,
    private readonly map: IsometricMap,
    public definition: PortalDefinition,
  ) {
    // drawn at its visual centre (28 px right of the tile centre, the same screen height): sprite, arrow, depth
    const c = portalVisualCentre(definition.tile);
    const world = map.tileToWorld(c.x, c.y);
    const x = Math.round(world.x);
    const y = Math.round(world.y);
    const art = definition.art;
    const { key } = art;
    this.loopAnim = this.ensureClip(scene, art);
    this.summonAnim = this.ensureClip(scene, art.summon);
    // the art's ground anchor on the drawn spot (whole pixels: the sheet is shown 1:1)
    this.image = scene.add.sprite(x, y, key, 0).setOrigin(portalOriginX(definition), art.anchor.y / art.height).setFlipX(definition.mirror === true).setVisible(false);
    if (this.loopAnim) this.image.play(this.loopAnim);
    const r = 0.45;
    const box = { minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r };
    this.image.setDepth(map.resolveDepth(box, world.y, this.image.getBounds()));
    this.arrowAt = { x, y: y - art.anchor.y + 4 };
    this.arrow = new QuestMarker(scene, this.arrowAt);
  }

  /**
   * Puts it on another tile and / or mirrors it, at once: picture, depth and arrow. For a map tool placing it - the
   * game itself never moves a portal. The step-on trigger and everything that asks where it stands follow.
   */
  place(tile: { col: number; row: number }, mirror: boolean): void {
    this.definition = { ...this.definition, tile: { col: tile.col, row: tile.row }, mirror };
    const c = portalVisualCentre(tile);
    const world = this.map.tileToWorld(c.x, c.y);
    const x = Math.round(world.x);
    const y = Math.round(world.y);
    const art = this.definition.art;
    this.image.setPosition(x, y).setFlipX(mirror).setOrigin(portalOriginX(this.definition), art.anchor.y / art.height);
    const r = 0.45;
    this.image.setDepth(this.map.resolveDepth({ minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r }, world.y, this.image.getBounds()));
    this.arrowAt.x = x;
    this.arrowAt.y = y - art.anchor.y + 4;
  }

  /** Its tile centre (tile space): where a click or Navigate walks to - inside the step-on trigger. */
  get position(): Point {
    return tileCentre(this.definition.tile);
  }

  /** Shown now (for checks). */
  get visible(): boolean {
    return this.image.visible;
  }

  get arrowShown(): boolean {
    return this.arrow.type !== null;
  }

  /** Follows the saved state: hidden while locked, the arrow until it was gone through. */
  sync(state: PortalState): void {
    if (state === this.shownState) return;
    // opened just now, on this map: the summon clip once, then the loop (never on a map load, never again later)
    const appears = this.shownState === 'LOCKED' && portalVisible(state);
    this.shownState = state;
    this.image.setVisible(portalVisible(state));
    if (appears && this.summonAnim && this.loopAnim) {
      this.image.play(this.summonAnim);
      this.image.chain(this.loopAnim);
    }
    this.arrow.set(portalArrowShown(state) ? 'inProgress' : null);
  }

  /** Is a world point on the portal (its picture, plus a little slack)? Never while hidden. */
  contains(x: number, y: number, slack = 2): boolean {
    if (!this.image.visible) return false;
    const b = this.image.getBounds();
    return x >= b.left - slack && x <= b.right + slack && y >= b.top - slack && y <= b.bottom + slack;
  }

  update(deltaMs: number): void {
    this.arrow.update(deltaMs);
  }

  /** The animation playing now (for checks). */
  get playing(): string | null {
    return this.image.anims.currentAnim?.key ?? null;
  }

  /** Makes a clip's animation once (frame times from the art's metadata). Null when its texture is not loaded. */
  private ensureClip(scene: Phaser.Scene, clip: PortalClip): string | null {
    if (!scene.textures.exists(clip.key)) return null;
    const anim = `${clip.key}.play`;
    if (!scene.anims.exists(anim)) {
      // Phaser shows a frame for its own `duration` when it has one (Animation.getNextTick: frame.duration || msPerFrame),
      // so every frame carries its exact time from the metadata; frameRate only names the clip's average speed
      const total = clip.frameDurationsMs.reduce((sum, ms) => sum + ms, 0);
      scene.anims.create({ key: anim, frames: clip.frameDurationsMs.map((ms, frame) => ({ key: clip.key, frame, duration: ms })), frameRate: (1000 * clip.frames) / total, repeat: clip.loop ? -1 : 0 });
    }
    return anim;
  }

  destroy(): void {
    this.image.destroy();
    this.arrow.destroy();
  }
}

/** The sprite origin (x) that keeps the gate's foot on its spot: the art's ground anchor, mirrored for a mirrored gate. */
export function portalOriginX(definition: PortalDefinition): number {
  const { anchor, width } = definition.art;
  return (definition.mirror ? width - anchor.x : anchor.x) / width;
}
