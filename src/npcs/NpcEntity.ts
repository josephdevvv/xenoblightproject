import Phaser from 'phaser';
import type { Point } from '../core/types';
import { frameOpaqueBounds } from '../combat/vfx/HitAnchor';
import { QuestMarker } from '../ui/world/QuestMarker';
import { createNameLabel, NAME_LABEL_COLORS, placeNameLabel } from '../ui/world/WorldNameLabel';
import type { IsometricMap } from '../world/IsometricMap';
import { npcFrameSfx, type SfxId } from '../audio/SfxRules';
import { IdleCycle } from './IdleCycle';
import { NPC_DISPLAY_SCALE, npcSheetKey, type NpcDefinition } from './NpcDefinition';

/**
 * A stationary NPC on its tile: the idle routine (IdleCycle) picks the frame; all frames share the sheet's
 * measured ground anchor, so the feet stay on the tile. Depth: screen Y of the feet, corrected against walls (same rule as characters).
 * Name label under the feet (shared world label: same style and placement as the player and monsters),
 * fixed to the ground anchor - never following the animation. Quest marker above the head (GameScene says which).
 */
export class NpcEntity {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly label: Phaser.GameObjects.Text;
  readonly cycle: IdleCycle;
  readonly questMarker: QuestMarker;
  /** A frame of its idle animation makes a sound (the guards' shield taps) - the scene plays it by distance. */
  /** A frame of its animation makes a sound (`offsetMs`: where in the file it starts). */
  onSound: ((sound: SfxId, offsetMs?: number) => void) | null = null;
  /** The frame whose sound was last looked at (a sound plays once when the animation arrives on its frame). */
  private heardFrame = -1;
  private shown = -1;
  /** Where the quest marker floats (the marker keeps this very point: moving it moves the marker). */
  private readonly headTop: { x: number; y: number };

  constructor(
    scene: Phaser.Scene,
    private readonly map: IsometricMap,
    public definition: NpcDefinition,
  ) {
    const meta = definition.art.meta;
    this.cycle = new IdleCycle(definition.idle.stillMs, definition.idle.frameMs, meta.standFrame, meta.playFrames);
    const { col, row } = definition.tile;
    const world = map.tileToWorld(col + 0.5, row + 0.5);
    const x = Math.round(world.x);
    const y = Math.round(world.y);
    // one ground anchor for every frame (the sheet is registered to one feet row): no hop while animating
    this.sprite = scene.add
      .sprite(x, y, npcSheetKey(definition), meta.standFrame)
      .setOrigin(npcOriginX(definition), meta.anchor.y / meta.frameHeight)
      .setFlipX(definition.mirror === true)
      .setScale(NPC_DISPLAY_SCALE);
    const r = 0.3;
    const box = { minX: col + 0.5 - r, minY: row + 0.5 - r, maxX: col + 0.5 + r, maxY: row + 0.5 + r };
    this.showFrame(meta.standFrame);
    this.sprite.setDepth(map.resolveDepth(box, world.y, this.sprite.getBounds()));
    this.label = createNameLabel(scene, definition.name, NAME_LABEL_COLORS.npc);
    placeNameLabel(this.label, x, y);
    this.headTop = npcHeadTop(definition, x, y);
    this.questMarker = new QuestMarker(scene, this.headTop);
  }

  /**
   * Puts it on another tile and / or mirrors it, at once: figure, depth, name and quest marker. For a map tool placing
   * it - the game itself never moves an NPC. Everything that asks where it stands (`position`) follows.
   */
  place(tile: { col: number; row: number }, mirror: boolean): void {
    this.definition = { ...this.definition, tile: { col: tile.col, row: tile.row }, mirror };
    const meta = this.definition.art.meta;
    const world = this.map.tileToWorld(tile.col + 0.5, tile.row + 0.5);
    const x = Math.round(world.x);
    const y = Math.round(world.y);
    this.sprite.setPosition(x, y).setFlipX(mirror).setOrigin(npcOriginX(this.definition), meta.anchor.y / meta.frameHeight);
    const r = 0.3;
    const box = { minX: tile.col + 0.5 - r, minY: tile.row + 0.5 - r, maxX: tile.col + 0.5 + r, maxY: tile.row + 0.5 + r };
    this.sprite.setDepth(this.map.resolveDepth(box, world.y, this.sprite.getBounds()));
    placeNameLabel(this.label, x, y);
    Object.assign(this.headTop, npcHeadTop(this.definition, x, y));
  }

  /** Where it stands (tile space, tile centre). */
  get position(): Point {
    const { col, row } = this.definition.tile;
    return { x: col + 0.5, y: row + 0.5 };
  }

  /** Is a world point on the visible figure (plus a few px of slack)? */
  contains(x: number, y: number, slack = 4): boolean {
    const b = frameOpaqueBounds(this.sprite);
    if (!b) return false;
    const s = this.sprite.scaleX;
    const left = this.sprite.x - this.sprite.displayOriginX * s;
    const top = this.sprite.y - this.sprite.displayOriginY * s;
    // a mirrored figure is its frame flipped: so are the columns it fills
    const width = this.sprite.frame.width;
    const [from, to] = this.sprite.flipX ? [width - 1 - b.right, width - 1 - b.left] : [b.left, b.right];
    return x >= left + from * s - slack && x <= left + (to + 1) * s + slack && y >= top + b.top * s - slack && y <= top + (b.bottom + 1) * s + slack;
  }

  update(deltaMs: number): void {
    const frame = this.cycle.update(deltaMs);
    // a frame that makes a sound (audio/SfxRules NPC_FRAME_SFX): once, when the animation arrives on it
    if (frame !== this.heardFrame) {
      this.heardFrame = frame;
      const sound = npcFrameSfx(this.definition.id, frame);
      if (sound) this.onSound?.(sound.sound, sound.fromMs);
    }
    this.showFrame(frame);
    this.questMarker.update(deltaMs);
  }

  destroy(): void {
    this.sprite.destroy();
    this.label.destroy();
    this.questMarker.destroy();
  }

  private showFrame(frame: number): void {
    if (frame === this.shown) return;
    this.shown = frame;
    this.sprite.setFrame(frame);
  }
}

/** The sprite origin (x) that keeps its feet on its tile: the sheet's ground anchor, mirrored for a mirrored NPC. */
export function npcOriginX(definition: NpcDefinition): number {
  const { anchor, frameWidth } = definition.art.meta;
  return (definition.mirror ? frameWidth - anchor.x : anchor.x) / frameWidth;
}

/** World point (whole pixels) at the middle of the top of the head, for an NPC whose feet are at (x, y). */
export function npcHeadTop(definition: NpcDefinition, x: number, y: number): { x: number; y: number } {
  const { anchor } = definition.art.meta;
  // (a mirrored figure's head is on the other side of its feet)
  const side = definition.mirror ? -1 : 1;
  return {
    x: Math.round(x + side * (definition.head.x - anchor.x) * NPC_DISPLAY_SCALE),
    y: Math.round(y - (anchor.y - definition.head.top) * NPC_DISPLAY_SCALE),
  };
}
