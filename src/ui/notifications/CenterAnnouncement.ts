import type Phaser from 'phaser';
import { PALETTE } from '../../config/palette';
import { t, type TranslationKey } from '../../i18n';
import { localize } from '../../i18n/phaser';
import { uiView } from '../layout/UiLayers';
import { typo } from '../UITheme';
import { announcementAlpha, announcementDone, announcementLayout, announcementTextWidth } from './AnnouncementTiming';

/** The banners' look (BannerStack): dark panel, thin gold frame, brighter corners. */
const COLORS = { fill: 0x0e0e12, fillAlpha: 0.9, border: 0xc49a45, accent: 0xf0cc55 } as const;

interface Shown {
  key: TranslationKey;
  params?: Record<string, string | number>;
  frame: Phaser.GameObjects.Graphics;
  text: Phaser.GameObjects.Text;
  ageMs: number;
}

/**
 * A prominent announcement in the middle of the screen (the class level cap): one at a time, 5 s with a smooth fade
 * in and out (AnnouncementTiming), in the selected language (re-drawn when the language changes). Purely visual, like
 * the banners: Graphics and Text only, nothing interactive, so it never takes a click, a key or a touch - movement
 * and combat go on underneath.
 */
export class CenterAnnouncement {
  private shown: Shown | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly depth: number,
  ) {
    localize(scene, () => {
      if (this.shown) this.draw(this.shown);
    });
  }

  /** Shows it now (a newer one replaces the one on screen). */
  show(key: TranslationKey, params?: Record<string, string | number>): void {
    this.clear();
    const frame = this.scene.add.graphics().setDepth(this.depth).setAlpha(0);
    const text = this.scene.add.text(0, 0, '', { ...typo('section', PALETTE.white), align: 'center' }).setOrigin(0.5, 0).setDepth(this.depth + 1).setAlpha(0);
    this.shown = { key, params, frame, text, ageMs: 0 };
    this.draw(this.shown);
  }

  /** Every frame, on the scene clock. */
  update(deltaMs: number): void {
    const s = this.shown;
    if (!s) return;
    s.ageMs += Number.isFinite(deltaMs) && deltaMs > 0 ? deltaMs : 0;
    if (announcementDone(s.ageMs)) {
      this.clear();
      return;
    }
    const alpha = announcementAlpha(s.ageMs);
    s.frame.setAlpha(alpha);
    s.text.setAlpha(alpha);
  }

  /** On screen now (for checks). */
  get visible(): boolean {
    return this.shown !== null;
  }

  /** The text on screen (for checks), or null. */
  get message(): string | null {
    return this.shown?.text.text ?? null;
  }

  clear(): void {
    this.shown?.frame.destroy();
    this.shown?.text.destroy();
    this.shown = null;
  }

  private draw(s: Shown): void {
    const view = uiView(this.scene, 'hud');
    s.text.setWordWrapWidth(announcementTextWidth(view.width), true);
    s.text.setText(t(s.key, s.params));
    const L = announcementLayout(view.width, view.height, s.text.width, s.text.height);
    s.text.setPosition(Math.round(view.width / 2), L.y + Math.round((L.height - s.text.height) / 2));
    const g = s.frame.clear();
    g.fillStyle(COLORS.fill, COLORS.fillAlpha).fillRect(L.x, L.y, L.width, L.height);
    g.fillStyle(COLORS.border, 1)
      .fillRect(L.x, L.y, L.width, 1)
      .fillRect(L.x, L.y + L.height - 1, L.width, 1)
      .fillRect(L.x, L.y, 1, L.height)
      .fillRect(L.x + L.width - 1, L.y, 1, L.height);
    g.fillStyle(COLORS.accent, 1);
    const right = L.x + L.width - 1;
    const bottom = L.y + L.height - 1;
    for (const [cx, cy, dx, dy] of [[L.x, L.y, 1, 1], [right, L.y, -1, 1], [L.x, bottom, 1, -1], [right, bottom, -1, -1]] as const) {
      g.fillRect(Math.min(cx, cx + dx * 4), cy, 5, 1).fillRect(cx, Math.min(cy, cy + dy * 4), 1, 5);
    }
  }
}
