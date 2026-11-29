import Phaser from 'phaser';
import { DEPTH } from '../../config/constants';
import type { Point } from '../../core/types';
import { AOE_PREVIEW, flashAlpha, footprintEdges, rangeOutline } from '../AoePreview';

/**
 * Draws skill targeting on the ground (see AoePreview for the rules and the look):
 *   aim    while a ground-targeted skill is being aimed: the cast range outline and the tiles it would affect
 *   flash  the tiles of a cast that just started, until its impact frame (then a short fade)
 * Tiles are drawn on the map's own 64 x 32 grid (corner to corner), on the ground layer: above the terrain, below
 * every character, monster and object.
 */
export class AoePreviewLayer {
  private readonly aim: Phaser.GameObjects.Graphics;
  private readonly flashG: Phaser.GameObjects.Graphics;
  private flashState: { elapsed: number; holdMs: number } | null = null;
  private aimKey = '';

  constructor(
    scene: Phaser.Scene,
    private readonly tileToWorld: (x: number, y: number) => Point,
  ) {
    this.flashG = scene.add.graphics().setDepth(DEPTH.GroundFx + 30);
    this.aim = scene.add.graphics().setDepth(DEPTH.GroundFx + 31);
  }

  /** The aiming preview: the range around `centre` (when given) and the destination's tiles. Redrawn only on a change. */
  showAim(tiles: readonly Point[], valid: boolean, range: { centre: Point; radius: number } | null): void {
    const key = `${valid ? 1 : 0}|${tiles.map((t) => `${t.x},${t.y}`).join(';')}|${range ? `${range.centre.x.toFixed(2)},${range.centre.y.toFixed(2)},${range.radius}` : ''}`;
    if (key === this.aimKey) return;
    this.aimKey = key;
    const g = this.aim.clear();
    if (range) {
      const pts = rangeOutline(range.centre, range.radius).map((p) => this.tileToWorld(p.x, p.y));
      g.lineStyle(AOE_PREVIEW.rangeWidth, AOE_PREVIEW.rangeColor, AOE_PREVIEW.rangeAlpha).strokePoints(pts, true);
    }
    this.drawTiles(g, tiles, valid);
  }

  clearAim(): void {
    if (!this.aimKey) return;
    this.aimKey = '';
    this.aim.clear();
  }

  get aiming(): boolean {
    return this.aimKey !== '';
  }

  /** A cast started: its tiles stay until the impact frame (`holdMs` from now), then fade. */
  flash(tiles: readonly Point[], holdMs: number): void {
    const g = this.flashG.clear().setAlpha(1);
    if (!tiles.length) {
      this.flashState = null;
      return;
    }
    this.drawTiles(g, tiles, true);
    this.flashState = { elapsed: 0, holdMs };
  }

  get flashing(): boolean {
    return this.flashState !== null;
  }

  update(deltaMs: number): void {
    const f = this.flashState;
    if (!f) return;
    f.elapsed += deltaMs;
    const a = flashAlpha(f.elapsed, f.holdMs);
    if (a <= 0) this.clearFlash();
    else this.flashG.setAlpha(a);
  }

  clearFlash(): void {
    this.flashState = null;
    this.flashG.clear();
  }

  /** Everything off (death, leaving the map, a control scheme change). */
  clear(): void {
    this.clearAim();
    this.clearFlash();
  }

  destroy(): void {
    this.aim.destroy();
    this.flashG.destroy();
  }

  private drawTiles(g: Phaser.GameObjects.Graphics, tiles: readonly Point[], valid: boolean): void {
    const P = AOE_PREVIEW;
    g.fillStyle(valid ? P.fillColor : P.invalidColor, valid ? P.fillAlpha : P.invalidFillAlpha);
    for (const t of tiles) {
      g.fillPoints([this.tileToWorld(t.x, t.y), this.tileToWorld(t.x + 1, t.y), this.tileToWorld(t.x + 1, t.y + 1), this.tileToWorld(t.x, t.y + 1)], true);
    }
    g.lineStyle(P.edgeWidth, valid ? P.edgeColor : P.invalidColor, valid ? P.edgeAlpha : P.invalidEdgeAlpha);
    for (const e of footprintEdges(tiles)) {
      const a = this.tileToWorld(e.a.x, e.a.y);
      const b = this.tileToWorld(e.b.x, e.b.y);
      g.lineBetween(a.x, a.y, b.x, b.y);
    }
  }
}
