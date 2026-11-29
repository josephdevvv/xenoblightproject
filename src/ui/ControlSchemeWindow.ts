import type Phaser from 'phaser';
import { PALETTE } from '../config/palette';
import { t } from '../i18n';
import { localize } from '../i18n/phaser';
import { CONTROL_SCHEMES, type ControlScheme } from '../settings/ControlScheme';
import { drawOutline, drawPanelFrame, INV_COLORS as C } from './inventory/inventoryTheme';
import { CONTROL_WINDOW, controlCardRects, controlWindowHeight } from './ControlSchemeLayout';
import { typo } from './UITheme';
import { uiView } from './layout/UiLayers';

/**
 * The first-time control selection (desktop only, in game): "Mouse + Keyboard" or "Keyboard Only", each with what it
 * does. Modal - nothing behind it reacts and it closes only through a choice (the same choice can be changed in
 * Settings later). Never built on mobile.
 */
export class ControlSchemeWindow {
  private objects: (Phaser.GameObjects.Container | Phaser.GameObjects.Rectangle)[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly depth: number,
    private readonly onChoose: (scheme: ControlScheme) => void,
  ) {}

  get isOpen(): boolean {
    return this.objects.length > 0;
  }

  show(): void {
    if (this.isOpen) return;
    const { scene } = this;
    const { width: sw, height: sh } = uiView(scene, 'windows');
    const { width, pad } = CONTROL_WINDOW;
    const height = controlWindowHeight();
    const blocker = scene.add.rectangle(0, 0, sw, sh, 0x000000, 0.65).setOrigin(0, 0).setScrollFactor(0).setDepth(this.depth).setInteractive();
    const root = scene.add.container(Math.round((sw - width) / 2), Math.round((sh - height) / 2)).setScrollFactor(0).setDepth(this.depth + 1);
    const g = scene.add.graphics();
    drawPanelFrame(g, [0, 0, width, height]);
    g.fillStyle(C.red, 1).fillRect(pad - 9, 18, 4, 4);
    g.fillStyle(C.dim, 1).fillRect(pad, 38, width - pad * 2, 1);
    const title = scene.add.text(pad, 10, '', typo('section', C.lineText));
    // clicks on empty panel areas must not reach anything below
    root.add([scene.add.zone(0, 0, width, height).setOrigin(0, 0).setInteractive(), g, title]);

    const cards = controlCardRects().map((rect, i) => {
      const scheme = CONTROL_SCHEMES[i];
      const [x, y, w, h] = rect;
      drawOutline(g, rect, 0, C.dim);
      const hover = scene.add.graphics().setVisible(false);
      drawOutline(hover, rect, 0, C.line);
      const wrap = { wordWrap: { width: w - 24 } };
      const name = scene.add.text(x + 12, y + 9, '', typo('section', C.lineText));
      const move = scene.add.text(x + 12, y + 31, '', { ...typo('body', PALETTE.pale), ...wrap });
      const keys = scene.add.text(x + 12, y + 51, '', { ...typo('small', PALETTE.silver), ...wrap });
      const zone = scene.add.zone(x, y, w, h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      let pressed = false;
      zone.on('pointerover', () => hover.setVisible(true));
      zone.on('pointerout', () => {
        hover.setVisible(false);
        pressed = false;
      });
      zone.on('pointerdown', () => (pressed = true));
      zone.on('pointerup', () => {
        if (!pressed) return;
        this.close();
        this.onChoose(scheme);
      });
      root.add([hover, name, move, keys, zone]);
      return { scheme, name, move, keys };
    });
    const note = scene.add.text(Math.round(width / 2), height - pad - 6, '', typo('small', PALETTE.slate)).setOrigin(0.5);
    root.add(note);
    this.objects = [blocker, root];

    localize(scene, () => {
      if (!this.isOpen) return;
      title.setText(t('controls.chooseTitle'));
      note.setText(t('controls.changeLater'));
      for (const c of cards) {
        c.name.setText(t(`controls.${c.scheme}.name`));
        c.move.setText(t(`controls.${c.scheme}.move`));
        c.keys.setText(t(`controls.${c.scheme}.keys`));
      }
    });
  }

  close(): void {
    if (!this.isOpen) return;
    for (const o of this.objects) o.destroy();
    this.objects = [];
  }

  /** The scene is gone (its objects are already destroyed). */
  forget(): void {
    this.objects = [];
  }
}
