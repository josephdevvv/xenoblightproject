import Phaser from 'phaser';
import { PALETTE } from '../../config/palette';
import type { CharacterData } from '../../data/CharacterData';
import { t, type TranslationKey, type TranslationParams } from '../../i18n';
import { labels } from '../../i18n/labels';
import { localize } from '../../i18n/phaser';
import {
  activeTreeDefinition,
  availablePoints,
  checkUpgrade,
  isCenterUnlocked,
  rankOf,
  spentPoints,
  tutorialStep,
  type PassiveProgress,
  type PassiveTutorialStep,
} from '../../passives/PassiveProgress';
import { passiveNode, type PassiveEffect, type PassiveNodeDefinition } from '../../passives/PassiveTree';
import { SKILL_DEFINITIONS, skillsAffectedBy } from '../../skills/SkillDefinitions';
import { parseModKey } from '../../skills/SkillMods';
import { PassiveTreeService } from '../../passives/PassiveTreeService';
import { CharacterStatusService } from '../../status/CharacterStatusService';
import { DERIVED_DISPLAY, formatStatValue } from '../../status/DerivedStats';
import { GameServices } from '../../systems/GameServices';
import { fitText } from '../text/fitText';
import type { TypographyRole } from '../text/Typography';
import { typo } from '../UITheme';
import {
  connectorRects,
  nodePlacement,
  octagonRows,
  PASSIVE_VANGUARD_ICON_SHEET,
  passiveNodeIcon,
  VANGUARD_ICON_TEXTURE,
  VANGUARD_SKILL_ICON_SHEET,
  VANGUARD_SKILL_ICON_TEXTURE,
  PASSIVE_ICON_SHEET,
  PASSIVE_ICON_TEXTURE,
  PASSIVE_TREE_LAYERS,
  passiveTreeTextureKey,
  TREE_UI,
  zoomButtonRects,
  type Rect,
} from './PassiveTreeLayout';
import { boundsOf, centreOn, clampView, drawnBox, fullyInside, isDrag, lineWidthAt, MAX_ZOOM, MIN_ZOOM, panBy, reveal, showsRanksAt, stepZoom, TREE_ZOOM, windowPointOf, zoomAt, type Box, type TreeView } from './PassiveTreeView';
import { layerZoom, pointerIn, TEXT_RESOLUTION_KEY, uiView } from '../layout/UiLayers';

/** Pack colours (flat, from the layer art). */
const C = {
  line: 0xe7e7ee,
  dim: 0x3a3a45,
  fill: 0x0e0e12,
  red: 0xd3424b,
  redText: '#d3424b',
  lineText: '#e7e7ee',
} as const;
const PERCENT_STATS = new Set<string>([...DERIVED_DISPLAY.filter((d) => d.percent).map((d) => d.key as string), 'aspdPercent']);

interface NodeView {
  def: PassiveNodeDefinition;
  x: number;
  y: number;
  size: number;
  cut: number;
  frame: Phaser.GameObjects.Graphics;
  icon: Phaser.GameObjects.Image;
  rank: Phaser.GameObjects.Text;
  zone: Phaser.GameObjects.Zone;
}

/** A rectangle button on the baked art: hit zone, game-rendered label, 1-px hover outline, dim veil. */
export class FrameButton {
  readonly label: Phaser.GameObjects.Text;
  private readonly hover: Phaser.GameObjects.Graphics;
  private readonly veil: Phaser.GameObjects.Rectangle;
  readonly zone: Phaser.GameObjects.Zone;
  private enabled = true;
  private pressed = false;

  constructor(scene: Phaser.Scene, root: Phaser.GameObjects.Container, private readonly rect: Rect, color: string, onClick: () => void) {
    const [x, y, w, h] = rect;
    this.label = scene.add.text(Math.round(x + w / 2), Math.round(y + h / 2), '', typo('button', color)).setOrigin(0.5);
    this.hover = scene.add.graphics().setVisible(false);
    strokeRect(this.hover, x + 2, y + 2, w - 4, h - 4, C.line);
    this.veil = scene.add.rectangle(x + 1, y + 1, w - 2, h - 2, C.fill, 0.6).setOrigin(0, 0).setVisible(false);
    this.zone = scene.add.zone(x, y, w, h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    this.zone.on('pointerover', () => this.hover.setVisible(this.enabled));
    this.zone.on('pointerout', () => this.resetHover());
    this.zone.on('pointerdown', () => (this.pressed = true));
    this.zone.on('pointerup', () => {
      const fire = this.pressed && this.enabled;
      this.pressed = false;
      if (fire) onClick();
    });
    root.add([this.hover, this.label, this.veil, this.zone]);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.veil.setVisible(!on);
    if (!on) this.hover.setVisible(false);
  }

  resetHover(): void {
    this.hover.setVisible(false);
    this.pressed = false;
  }

  /** Shows or removes the button (a removed one takes no clicks). */
  setVisible(on: boolean): void {
    this.label.setVisible(on);
    this.veil.setVisible(on && !this.enabled);
    this.zone.setVisible(on);
    if (this.zone.input) this.zone.input.enabled = on;
    if (!on) this.resetHover();
  }

  get bounds(): Rect {
    return this.rect;
  }
}

function strokeRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, color: number): void {
  g.fillStyle(color, 1);
  g.fillRect(x, y, w, 1);
  g.fillRect(x, y + h - 1, w, 1);
  g.fillRect(x, y, 1, h);
  g.fillRect(x + w - 1, y, 1, h);
}

/**
 * Crisp octagon (outline + optional fill) with its top-left at (x, y). `stroke`: the outline's thickness in px (1;
 * 2 on a tree shown at half size, so the line is still one screen pixel) - drawn as rings, one inside the other.
 */
function drawOctagon(g: Phaser.GameObjects.Graphics, x: number, y: number, size: number, cut: number, line: number, fill: number | null, stroke = 1): void {
  for (let k = 1; k < stroke; k++) drawOctagon(g, x + k, y + k, size - 2 * k, cut, line, null);
  const rows = octagonRows(size, cut);
  rows.forEach(([l, r], row) => {
    if (fill !== null && row > 0 && row < size - 1 && r - l > 1) {
      g.fillStyle(fill, 1);
      g.fillRect(x + l + 1, y + row, r - l - 1, 1);
    }
    g.fillStyle(line, 1);
    if (row === 0 || row === size - 1) g.fillRect(x + l, y + row, r - l + 1, 1);
    else {
      g.fillRect(x + l, y + row, 1, 1);
      g.fillRect(x + r, y + row, 1, 1);
    }
  });
}

/**
 * The Drifter Passive Tree window (minimal layer pack chrome + data-driven tree). Mouse: click a node
 * to select it, UNLOCK / UPGRADE spends a point, RESET refunds the optional nodes, CLOSE / Esc / P
 * closes. Keyboard: arrows move the selection along the branches, Enter / Space upgrades. A modal blocker
 * swallows every click outside the window, so nothing reaches the world behind it.
 *
 * A large tree (the Vanguard's grid) is larger than the tree panel and is looked at through a view
 * (PassiveTreeView): the mouse wheel zooms towards the cursor, the + / - buttons in the panel's corner zoom on its
 * middle, a drag (mouse or finger) pans. Only the tree canvas - lines, nodes, the selection ring - moves and scales,
 * clipped to the tree panel; the frame, header, detail strip and buttons never do. A press that became a drag selects
 * nothing, and a node takes input only while it is wholly inside the panel. The Drifter's small tree is not moved.
 */
export class PassiveTreeWindow {
  static async load(): Promise<void> {
    const services = await GameServices.ready();
    await Promise.all([
      ...PASSIVE_TREE_LAYERS.map((layer) =>
        services.assets
          .load({ key: passiveTreeTextureKey(layer.id), type: 'image', url: layer.url })
          .catch((e: Error) => console.warn(`[passiveTree] ${e.message}`)),
      ),
      services.assets
        .load({ key: PASSIVE_ICON_TEXTURE, type: 'spritesheet', url: PASSIVE_ICON_SHEET.url, frameWidth: PASSIVE_ICON_SHEET.frameSize, frameHeight: PASSIVE_ICON_SHEET.frameSize })
        .catch((e: Error) => console.warn(`[passiveTree] ${e.message}`)),
      // the Vanguard's node / skill icons (the supplied 64-icon atlas)
      services.assets
        .load({ key: VANGUARD_ICON_TEXTURE, type: 'spritesheet', url: PASSIVE_VANGUARD_ICON_SHEET.url, frameWidth: PASSIVE_VANGUARD_ICON_SHEET.frameSize, frameHeight: PASSIVE_VANGUARD_ICON_SHEET.frameSize })
        .catch((e: Error) => console.warn(`[passiveTree] ${e.message}`)),
      // the Vanguard's 8 active-skill icons (Skill window, hotbar, Auto Play)
      services.assets
        .load({ key: VANGUARD_SKILL_ICON_TEXTURE, type: 'spritesheet', url: VANGUARD_SKILL_ICON_SHEET.url, frameWidth: VANGUARD_SKILL_ICON_SHEET.frameSize, frameHeight: VANGUARD_SKILL_ICON_SHEET.frameSize })
        .catch((e: Error) => console.warn(`[skills] ${e.message}`)),
    ]);
  }

  private readonly root: Phaser.GameObjects.Container;
  /** The tree itself (lines, nodes, selection ring): its own container over the chrome, clipped to the tree panel. */
  private readonly canvas: Phaser.GameObjects.Container;
  /** Fixed things over the tree: the hint line, the key help, the tooltip and the zoom buttons. */
  private readonly overlay: Phaser.GameObjects.Container;
  private readonly origin: { x: number; y: number };
  /** A large tree: zoomed / panned (a small one always shows whole at 1x). */
  private readonly navigable: boolean;
  private readonly treeBounds: Box;
  private readonly viewport: Box;
  private view: TreeView = { zoom: 1, x: 0, y: 0 };
  /** Line thickness the tree was last drawn with (it is redrawn when the zoom changes it). */
  private drawnStroke = 1;
  private centred = false;
  /** A press inside the tree panel: becomes a pan once it moves far enough (and then never selects). */
  private drag: { pointer: number; startX: number; startY: number; from: TreeView; moved: boolean } | null = null;
  private readonly zoomIn: FrameButton | null = null;
  private readonly zoomOut: FrameButton | null = null;
  private readonly blocker: Phaser.GameObjects.Rectangle;
  private readonly lines: Phaser.GameObjects.Graphics;
  private readonly selectRing: Phaser.GameObjects.Graphics;
  private readonly nodes: NodeView[] = [];
  private readonly classText: Phaser.GameObjects.Text;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly pointsText: Phaser.GameObjects.Text;
  private readonly hintText: Phaser.GameObjects.Text;
  private readonly keysText: Phaser.GameObjects.Text;
  private readonly tooltip: Phaser.GameObjects.Text;
  private readonly detailIcon: Phaser.GameObjects.Image;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly rankText: Phaser.GameObjects.Text;
  private readonly requireText: Phaser.GameObjects.Text;
  private readonly effectTexts: Phaser.GameObjects.Text[];
  private readonly unlockButton: FrameButton;
  private readonly resetButton: FrameButton;
  private readonly closeButton: FrameButton;
  private readonly unsubscribe: () => void;
  private selectedId: string | null = null;
  private message: { key: TranslationKey; params?: TranslationParams; color: string } | null = null;
  private open = false;
  /** Called when the window opens / closes / the tutorial step changes (HUD guidance). */
  onStateChange: (() => void) | null = null;
  /** When the tutorial may guide the player (the tree itself always works). */
  tutorialEnabled: () => boolean = () => true;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly character: CharacterData,
    depth: number,
  ) {
    const { width: sw, height: sh } = uiView(scene, 'windows');
    const [wx, wy, ww, wh] = TREE_UI.window;
    const ox = Math.round((sw - ww) / 2) - wx;
    const oy = Math.round((sh - wh) / 2) - wy;

    this.blocker = scene.add.rectangle(0, 0, sw, sh, 0x000000, 0.55).setOrigin(0, 0).setDepth(depth).setInteractive();
    this.root = scene.add.container(ox, oy).setDepth(depth + 1);
    this.origin = { x: ox, y: oy };
    // the tree canvas: over the chrome, clipped to the inside of the tree panel (window coordinates, like the root)
    const [vx, vy, vw, vh] = TREE_UI.treePanel;
    this.viewport = { x: vx + 1, y: vy + 1, width: vw - 2, height: vh - 2 };
    this.canvas = scene.add.container(ox, oy).setDepth(depth + 2);
    const clip = scene.make.graphics({}, false);
    clip.fillStyle(0xffffff, 1).fillRect(ox + this.viewport.x, oy + this.viewport.y, this.viewport.width, this.viewport.height);
    this.canvas.setMask(clip.createGeometryMask());
    this.overlay = scene.add.container(ox, oy).setDepth(depth + 3);

    // 1. Chrome (pack layers in render order); a window-sized zone keeps clicks on empty areas inside.
    this.root.add(scene.add.zone(wx, wy, ww, wh).setOrigin(0, 0).setInteractive());
    for (const layer of PASSIVE_TREE_LAYERS) {
      const key = passiveTreeTextureKey(layer.id);
      if (scene.textures.exists(key)) this.root.add(scene.add.image(layer.x, layer.y, key).setOrigin(0, 0));
    }

    // 2. Header: class on the left, title in the centre box, points in the right box.
    const H = TREE_UI.header;
    this.classText = this.text(H.classX, H.textY, '', 'label', PALETTE.silver);
    const [tx, ty, tw, th] = H.title;
    this.titleText = this.text(tx + tw / 2, ty + th / 2, '', 'section', C.lineText).setOrigin(0.5);
    const [px, py, pw, ph] = H.points;
    this.pointsText = this.text(px + pw / 2, py + ph / 2, '', 'label', C.lineText).setOrigin(0.5);
    this.root.add([this.classText, this.titleText, this.pointsText]);

    // 3. Tree: lines under the nodes, selection ring.
    this.lines = scene.add.graphics();
    this.selectRing = scene.add.graphics();
    this.canvas.add([this.lines, this.selectRing]);
    const tree = activeTreeDefinition(this.progress());
    for (const def of tree.nodes) this.buildNode(def);
    this.navigable = tree.nodes.some((n) => n.grid);
    this.treeBounds = boundsOf(this.nodes);
    // (over a tree that can pass underneath, the fixed texts sit on the panel's own dark)
    this.hintText = this.text(TREE_UI.hint.cx, TREE_UI.hint.y, '', 'small', PALETTE.silver).setOrigin(0.5, 0);
    this.keysText = this.text(TREE_UI.keys.x, TREE_UI.keys.y, '', 'small', PALETTE.slate);
    if (this.navigable) for (const label of [this.hintText, this.keysText]) label.setBackgroundColor('#0e0e12').setPadding(3, 1, 3, 1);
    // (the navigation help: top-right of the panel, opposite the zoom buttons - out of the way of the tree's middle)
    if (this.navigable) this.keysText.setOrigin(1, 0).setPosition(vx + vw - 7, vy + 8);
    this.tooltip = this.text(0, 0, '', 'tooltip', PALETTE.white).setBackgroundColor(PALETTE.black).setPadding(3, 1, 3, 1).setOrigin(0.5, 1).setVisible(false);
    this.overlay.add([this.hintText, this.keysText]);
    if (this.navigable) {
      // zoom buttons: fixed in the panel's top-left corner (the mobile way to zoom; they work with a mouse too)
      const rects = zoomButtonRects();
      for (const rect of [rects.zoomIn, rects.zoomOut]) {
        const [bx, by, bw, bh] = rect;
        const plate = scene.add.graphics();
        plate.fillStyle(C.fill, 1).fillRect(bx, by, bw, bh);
        strokeRect(plate, bx, by, bw, bh, C.line);
        this.overlay.add(plate);
      }
      this.zoomIn = new FrameButton(scene, this.overlay, rects.zoomIn, C.lineText, () => this.zoomBy(1));
      this.zoomOut = new FrameButton(scene, this.overlay, rects.zoomOut, C.lineText, () => this.zoomBy(-1));
      this.zoomIn.label.setText('+');
      this.zoomOut.label.setText('\u2212');
    }

    // 4. Detail strip: icon, name / rank / requirement, effect, unlock button.
    const D = TREE_UI.detail;
    const frameHalf = Math.floor(PASSIVE_ICON_SHEET.frameSize / 2);
    this.detailIcon = scene.add.image(D.icon.cx - frameHalf, D.icon.cy - frameHalf, PASSIVE_ICON_TEXTURE, 0).setOrigin(0, 0);
    this.nameText = this.text(D.info.x, D.rows[0], '', 'label', PALETTE.white);
    this.rankText = this.text(D.info.x, D.rows[1], '', 'small', PALETTE.silver);
    this.requireText = this.text(D.info.x, D.rows[2], '', 'small', PALETTE.gray);
    this.effectTexts = D.rows.map((y) => this.text(D.effect.x, y, '', 'small', PALETTE.pale));
    this.root.add([this.detailIcon, this.nameText, this.rankText, this.requireText, ...this.effectTexts]);
    this.unlockButton = new FrameButton(scene, this.root, D.unlock, C.lineText, () => this.upgradeSelected());

    // 5. Footer.
    this.resetButton = new FrameButton(scene, this.root, TREE_UI.footer.reset, C.lineText, () => this.reset());
    this.closeButton = new FrameButton(scene, this.root, TREE_UI.footer.close, C.redText, () => this.close());
    this.overlay.add(this.tooltip);

    // Keyboard (only while open): arrows select, Enter / Space upgrade. P toggles (GameUIScene), Esc closes (GameScene).
    const onKey = (e: KeyboardEvent): void => {
      if (!this.open) return;
      const dir: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (dir[e.key]) {
        e.preventDefault();
        this.moveSelection(...dir[e.key]);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.upgradeSelected();
      }
    };
    scene.input.keyboard?.on('keydown', onKey);

    // Navigation (a large tree, while open): wheel = zoom towards the cursor; a press in the tree panel that moves
    // becomes a pan - mouse and finger alike. The world behind never hears any of it (the modal blocker).
    const inPanel = (p: Phaser.Input.Pointer): { x: number; y: number } | null => {
      const at = pointerIn(scene, this.root, p);
      const x = at.x - this.origin.x;
      const y = at.y - this.origin.y;
      const v = this.viewport;
      return x >= v.x && x < v.x + v.width && y >= v.y && y < v.y + v.height ? { x, y } : null;
    };
    const onWheel = (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number): void => {
      if (!this.open || !this.navigable || dy === 0) return;
      const at = inPanel(p);
      if (!at) return;
      (p.event as Event | undefined)?.preventDefault?.();
      this.zoomBy(dy < 0 ? 1 : -1, at); // wheel up = in, down = out
    };
    const onDown = (p: Phaser.Input.Pointer): void => {
      this.drag = null;
      if (!this.open || !this.navigable || p.button !== 0) return;
      const at = inPanel(p);
      // (not from a zoom button: holding one never drags the tree)
      if (!at || this.overZoomButton(at)) return;
      this.drag = { pointer: p.id, startX: at.x, startY: at.y, from: { ...this.view }, moved: false };
    };
    const onMove = (p: Phaser.Input.Pointer): void => {
      const d = this.drag;
      if (!d || p.id !== d.pointer || !this.open) return;
      const at = pointerIn(scene, this.root, p);
      const dx = at.x - this.origin.x - d.startX;
      const dy = at.y - this.origin.y - d.startY;
      if (!d.moved && !isDrag(dx, dy)) return;
      d.moved = true;
      this.tooltip.setVisible(false);
      this.setView(panBy(d.from, dx, dy, this.treeBounds, this.viewport));
    };
    // (the node under the finger hears its own pointerup first and sees `drag.moved`; then the drag ends here)
    const onUp = (p: Phaser.Input.Pointer): void => {
      if (this.drag && p.id === this.drag.pointer) this.drag = null;
    };
    scene.input.on(Phaser.Input.Events.POINTER_WHEEL, onWheel);
    scene.input.on(Phaser.Input.Events.POINTER_DOWN, onDown);
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, onMove);
    scene.input.on(Phaser.Input.Events.POINTER_UP, onUp);
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, onUp);

    this.unsubscribe = CharacterStatusService.onChange((changed) => {
      if (changed === this.character) this.refresh();
    });
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribe();
      scene.input.keyboard?.off('keydown', onKey);
      scene.input.off(Phaser.Input.Events.POINTER_WHEEL, onWheel);
      scene.input.off(Phaser.Input.Events.POINTER_DOWN, onDown);
      scene.input.off(Phaser.Input.Events.POINTER_MOVE, onMove);
      scene.input.off(Phaser.Input.Events.POINTER_UP, onUp);
      scene.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, onUp);
    });

    localize(scene, () => this.refresh());
    this.setVisible(false);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** The current tutorial step (HUD shows 'open'; the window shows 'select' / 'unlock'). */
  get tutorial(): PassiveTutorialStep {
    if (!this.tutorialEnabled()) return null;
    return tutorialStep(this.progress(), this.open, this.selectedId);
  }

  /** The control the tutorial asks for now (spotlight target), or null. */
  get tutorialControl(): Phaser.GameObjects.Zone | null {
    const step = this.tutorial;
    if (step === 'unlock') return this.unlockButton.zone;
    if (step !== 'select') return null;
    const { centerId } = activeTreeDefinition(this.progress());
    return this.nodes.find((n) => n.def.id === centerId)?.zone ?? null;
  }

  show(): void {
    // Tutorial: nothing selected so the player is asked to select the center; afterwards keep the last selection.
    const p = this.progress();
    if (!this.selectedId && isCenterUnlocked(p)) this.selectedId = activeTreeDefinition(p).centerId;
    this.message = null;
    this.setVisible(true);
    // the first time it opens: the class root in the middle of the panel; afterwards the view is as it was left
    if (this.navigable && !this.centred) {
      this.centred = true;
      const root = this.nodes.find((n) => n.def.id === activeTreeDefinition(p).centerId) ?? this.nodes[0]!;
      this.view = centreOn(root, TREE_ZOOM.initial, this.treeBounds, this.viewport);
    }
    this.applyView();
    this.refresh();
    this.onStateChange?.();
  }

  /** The view now (zoom, offset) and its limits - for checks. */
  get treeView(): Readonly<TreeView> {
    return this.view;
  }

  get isNavigable(): boolean {
    return this.navigable;
  }

  /** Was the press in progress a pan (so its release must select nothing)? */
  get isPanning(): boolean {
    return this.drag?.moved ?? false;
  }

  /** One zoom step in (+1) / out (-1) around a window point of the panel (default: its middle). */
  zoomBy(direction: 1 | -1, anchor?: { x: number; y: number }): void {
    if (!this.navigable) return;
    const v = this.viewport;
    this.setView(zoomAt(this.view, stepZoom(this.view.zoom, direction), anchor ?? { x: v.x + v.width / 2, y: v.y + v.height / 2 }, this.treeBounds, v));
  }

  private overZoomButton(at: { x: number; y: number }): boolean {
    return [this.zoomIn, this.zoomOut].some((b) => {
      if (!b) return false;
      const [x, y, w, h] = b.bounds;
      return at.x >= x && at.x < x + w && at.y >= y && at.y < y + h;
    });
  }

  private setView(view: TreeView): void {
    if (!this.navigable) return;
    this.view = clampView(view, this.treeBounds, this.viewport);
    this.tooltip.setVisible(false); // (it named a node where that node was drawn before)
    this.applyView();
    // the overview step draws its lines thicker and leaves the rank numbers out: redraw when that changes
    if (lineWidthAt(this.view.zoom) !== this.drawnStroke) this.refresh();
  }

  /**
   * Moves / scales the tree canvas to the view. A node takes input only while its whole frame is inside the panel
   * (the canvas is clipped there, and nothing outside it may be clicked through the detail strip or the header).
   * Rank numbers are re-rendered at the zoom, so they stay sharp; the zoom buttons dim at their limit.
   */
  private applyView(): void {
    const v = this.view;
    this.canvas.setPosition(this.origin.x + v.x, this.origin.y + v.y).setScale(v.zoom);
    const resolution = layerZoom(this.scene, 'windows') * Math.max(1, v.zoom);
    for (const n of this.nodes) {
      const half = (n.size - 1) / 2;
      const inside = !this.navigable || fullyInside(drawnBox(v, { x: n.x - half, y: n.y - half, width: n.size, height: n.size }), this.viewport);
      if (n.zone.input) n.zone.input.enabled = this.open && inside;
      if (this.navigable) n.rank.setData(TEXT_RESOLUTION_KEY, resolution);
    }
    this.zoomIn?.setEnabled(v.zoom < MAX_ZOOM);
    this.zoomOut?.setEnabled(v.zoom > MIN_ZOOM);
  }

  close(): void {
    this.drag = null;
    for (const b of [this.unlockButton, this.resetButton, this.closeButton, this.zoomIn, this.zoomOut]) b?.resetHover();
    this.tooltip.setVisible(false);
    this.setVisible(false);
    this.onStateChange?.();
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  select(nodeId: string): void {
    if (!passiveNode(activeTreeDefinition(this.progress()), nodeId)) return;
    this.selectedId = nodeId;
    this.message = null;
    this.refresh();
    this.onStateChange?.();
  }

  /** Upgrades the selected node (re-validated by the rules). */
  upgradeSelected(): void {
    const id = this.selectedId;
    if (!id) return;
    const before = this.progress();
    const wasCenterUnlocked = isCenterUnlocked(before);
    const error = PassiveTreeService.upgrade(this.character, id);
    const tree = activeTreeDefinition(this.progress());
    const node = passiveNode(tree, id)!;
    if (error) {
      const params: TranslationParams | undefined = error === 'level' ? { level: node.levelRequired ?? 0 } : node.requires ? { node: labels.passiveNode(node.requires) } : undefined;
      this.message = { key: `passive.errors.${error}` as TranslationKey, params, color: C.redText };
    } else if (tree.id === 'drifter' && !wasCenterUnlocked && isCenterUnlocked(this.progress())) {
      this.message = { key: 'passive.branchesOpen', color: C.redText };
    } else {
      const rank = rankOf(this.progress(), id);
      this.message = rank === 1
        ? { key: 'passive.unlocked', params: { node: labels.passiveNode(id) }, color: PALETTE.silver }
        : { key: 'passive.upgraded', params: { node: labels.passiveNode(id), rank }, color: PALETTE.silver };
    }
    this.refresh();
    this.onStateChange?.();
  }

  reset(): void {
    const refunded = PassiveTreeService.resetOptional(this.character);
    this.message = refunded > 0 ? { key: 'passive.resetDone', params: { points: refunded }, color: PALETTE.silver } : { key: 'passive.resetNothing', color: PALETTE.gray };
    this.refresh();
  }

  // ---------------------------------------------------------------------------------------------

  private progress(): PassiveProgress {
    return this.character.passives!;
  }

  private buildNode(def: PassiveNodeDefinition): void {
    const { x, y, size, cut } = nodePlacement(def);
    const half = (size - 1) / 2;
    const frame = this.scene.add.graphics();
    const frameHalf = Math.floor(PASSIVE_ICON_SHEET.frameSize / 2);
    const pic = passiveNodeIcon(def.icon);
    const icon = this.scene.add.image(x - frameHalf, y - frameHalf, pic.texture, pic.frame).setOrigin(0, 0);
    // the rank beside the frame's lower right corner, clear of the icon and of the connectors (which run through
    // the frames' middles) - every tree, now that a grid tree has the room
    const rank = this.text(x + half + (def.grid ? 3 : 1), y + half - 9, '', 'small', PALETTE.silver);
    const zone = this.scene.add.zone(x - half, y - half, size, size).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    // (a press that panned the tree selects nothing)
    zone.on('pointerup', () => {
      if (!this.isPanning) this.select(def.id);
    });
    zone.on('pointerover', () => {
      if (this.isPanning) return;
      // the tooltip is fixed-size, above the node where it is drawn now
      const at = windowPointOf(this.view, { x, y: y - half });
      this.tooltip.setText(labels.passiveNode(def.id)).setPosition(Math.round(at.x), Math.round(at.y) - 3).setVisible(true);
    });
    zone.on('pointerout', () => this.tooltip.setVisible(false));
    this.canvas.add([frame, icon, rank, zone]);
    this.nodes.push({ def, x, y, size, cut, frame, icon, rank, zone });
  }

  /** Arrow keys: the nearest node in that direction on the same row / column. */
  private moveSelection(dx: number, dy: number): void {
    const from = this.nodes.find((n) => n.def.id === this.selectedId) ?? this.nodes.find((n) => n.def.branch === 'center')!;
    if (!this.selectedId) {
      this.select(from.def.id);
      return;
    }
    let best: NodeView | null = null;
    let bestDist = Infinity;
    for (const n of this.nodes) {
      const vx = n.x - from.x;
      const vy = n.y - from.y;
      const along = vx * dx + vy * dy;
      const across = Math.abs(vx * dy - vy * dx);
      if (along <= 0 || across > 4) continue;
      if (along < bestDist) {
        bestDist = along;
        best = n;
      }
    }
    if (best) {
      this.select(best.def.id);
      // a keyboard selection is brought into view
      const half = (best.size - 1) / 2;
      this.setView(reveal(this.view, { x: best.x - half, y: best.y - half, width: best.size, height: best.size }, this.treeBounds, this.viewport));
    }
  }

  private refresh(): void {
    if (!this.open) return;
    const p = this.progress();
    const tree = activeTreeDefinition(p);
    const points = availablePoints(p);

    this.classText.setText(`${t('passive.classLabel')}  ${labels.passiveClass(tree.id)}`);
    this.titleText.setText(t('passive.title'));
    const dense = tree.nodes.some((n) => n.grid);
    const [, , pointsWidth] = TREE_UI.header.points;
    // a large tree also says how many points are in it
    fitText(this.pointsText, dense ? t('passive.pointsSpent', { points, spent: spentPoints(p) }) : t('passive.points', { points }), pointsWidth - 6);
    this.pointsText.setColor(points > 0 ? C.redText : C.lineText);
    this.keysText.setText(t(dense ? 'passive.navKeys' : 'passive.keys'));
    const level = this.character.status.level;

    // Lines: parent edge -> child edge, lit once the child has a rank.
    const stroke = this.navigable ? lineWidthAt(this.view.zoom) : 1;
    this.drawnStroke = stroke;
    const ranksShown = !this.navigable || showsRanksAt(this.view.zoom);
    this.lines.clear();
    // (the line follows the layout parent - `drawFrom` - which for a grid tree is not always the rule's prerequisite)
    for (const lit of [false, true]) {
      for (const n of this.nodes) {
        const from = n.def.drawFrom !== undefined ? n.def.drawFrom : n.def.requires;
        if (!from || rankOf(p, n.def.id) > 0 !== lit) continue;
        const parent = this.nodes.find((m) => m.def.id === from);
        if (!parent) continue;
        this.lines.fillStyle(lit ? C.line : C.dim, 1);
        // (1-px lines; `stroke` px thick across at the overview zoom)
        for (const [x, y, w, h] of connectorRects(parent, n)) {
          if (h === 1) this.lines.fillRect(x, y, w, stroke);
          else this.lines.fillRect(x, y, stroke, h);
        }
      }
    }

    // Nodes: locked (dim), available (white, icon half bright), learned (white, full icon).
    for (const n of this.nodes) {
      const rank = rankOf(p, n.def.id);
      const error = checkUpgrade(p, n.def.id, p.activeTree, level);
      const locked = rank === 0 && (error === 'requires' || error === 'level');
      const left = n.x - (n.size - 1) / 2, top = n.y - (n.size - 1) / 2;
      n.frame.clear();
      drawOctagon(n.frame, left, top, n.size, n.cut, locked ? C.dim : C.line, C.fill, stroke);
      if (rank > 0 && n.def.branch !== 'center' && !n.def.grid) drawOctagon(n.frame, left + 2, top + 2, n.size - 4, n.cut - 1, C.dim, null);
      n.icon.setAlpha(rank > 0 ? 1 : locked ? 0.28 : 0.6);
      const maxed = rank >= n.def.maxRank;
      n.rank.setText(`${rank}/${n.def.maxRank}`).setColor(maxed ? C.redText : rank > 0 ? PALETTE.pale : PALETTE.slate).setVisible(ranksShown);
    }

    // Selection ring (red, like the pack's selected state).
    this.selectRing.clear();
    const sel = this.nodes.find((n) => n.def.id === this.selectedId);
    if (sel) drawOctagon(this.selectRing, sel.x - (sel.size + 5) / 2, sel.y - (sel.size + 5) / 2, sel.size + 6, sel.cut + 2, C.red, null, stroke);

    // Hint line: the last action's message (the tutorial has its own spotlight and label).
    if (this.message) this.hintText.setText(t(this.message.key, this.message.params)).setColor(this.message.color);
    else this.hintText.setText('');

    this.refreshDetail(p, points);
    this.resetButton.label.setText(t('passive.reset'));
    this.closeButton.label.setText(t('passive.close'));
    this.resetButton.setEnabled(spentPoints(p) - rankOf(p, tree.centerId) > 0);
  }

  private refreshDetail(p: PassiveProgress, points: number): void {
    const D = TREE_UI.detail;
    const tree = activeTreeDefinition(p);
    const node = this.selectedId ? passiveNode(tree, this.selectedId) : undefined;
    const visible = !!node;
    for (const o of [this.detailIcon, this.nameText, this.rankText, this.requireText, ...this.effectTexts]) o.setVisible(visible);
    if (!node) {
      this.unlockButton.label.setText(t('passive.unlock'));
      this.unlockButton.setEnabled(false);
      return;
    }
    const rank = rankOf(p, node.id);
    const level = this.character.status.level;
    const pic = passiveNodeIcon(node.icon);
    this.detailIcon.setTexture(pic.texture, pic.frame);
    fitText(this.nameText, labels.passiveNode(node.id), D.info.right - D.info.x);
    this.rankText.setText(t('passive.rank', { rank, max: node.maxRank }));
    // requirement line: the node before it and / or the character level, red while unmet
    const levelMet = node.levelRequired === undefined || level >= node.levelRequired;
    const levelPart = node.levelRequired !== undefined && node.requires ? `  ·  ${t('passive.requiresLevel', { level: node.levelRequired })}` : '';
    if (!node.requires) {
      const first = node.levelRequired !== undefined && !levelMet ? t('passive.requiresLevelOnly', { level: node.levelRequired }) : t('passive.requiresFirst');
      this.requireText.setText(first).setColor(levelMet ? PALETTE.gray : C.redText);
    } else {
      const met = rankOf(p, node.requires) >= 1;
      fitText(this.requireText, t(met ? 'passive.requiresMet' : 'passive.requires', { node: labels.passiveNode(node.requires) }) + levelPart, D.info.right - D.info.x);
      this.requireText.setColor(met && levelMet ? PALETTE.gray : C.redText);
    }

    const width = D.effect.right - D.effect.x;
    const perRank = effectText(node.effects, 1);
    fitText(this.effectTexts[0], node.maxRank === 1 ? t('passive.effect', { effect: perRank }) : t('passive.perRank', { effect: perRank }), width);
    fitText(this.effectTexts[1], rank > 0 ? t('passive.current', { effect: effectText(node.effects, rank) }) : t('passive.noneYet'), width);
    this.effectTexts[1].setColor(rank > 0 ? PALETTE.white : PALETTE.gray);
    // third line: a weapon node says which weapon its effect needs (its ranks stay whatever is held)
    if (node.weapon) fitText(this.effectTexts[2], t('passive.weaponOnly', { weapon: t(`itemInfo.weaponTypes.${node.weapon}`) }), width);
    else this.effectTexts[2].setText('');
    this.effectTexts[2].setColor(PALETTE.gray);

    const maxed = rank >= node.maxRank;
    this.unlockButton.label.setText(t(maxed ? 'passive.maxed' : rank > 0 ? 'passive.upgrade' : 'passive.unlock'));
    this.unlockButton.setEnabled(!maxed && points > 0 && checkUpgrade(p, node.id, p.activeTree, level) === null);
  }

  private text(x: number, y: number, value: string, role: TypographyRole, color: string): Phaser.GameObjects.Text {
    return this.scene.add.text(Math.round(x), Math.round(y), value, typo(role, color));
  }

  private setVisible(visible: boolean): void {
    this.open = visible;
    this.blocker.setVisible(visible);
    if (visible) this.blocker.setInteractive();
    else this.blocker.disableInteractive();
    for (const layer of [this.root, this.canvas, this.overlay]) {
      layer.setVisible(visible);
      layer.each((child: Phaser.GameObjects.GameObject) => {
        if (child.input) child.input.enabled = visible;
      });
    }
    // (nodes outside the tree panel stay off; the zoom buttons keep their limit state)
    this.applyView();
  }
}

/** "Melee ATK +3, Max HP +5" for `rank` ranks of a node's effects. */
export function effectText(effects: readonly PassiveEffect[], rank: number): string {
  return effects
    .map((e) => {
      const value = formatStatValue(e.amount * rank);
      if (e.kind === 'flat') return `${labels.derived(e.stat)} +${value}${PERCENT_STATS.has(e.stat) ? '%' : ''}`;
      if (e.kind === 'maxHpPercent') return t('passive.effects.maxHpPercent', { value });
      if (e.kind === 'percent') return t('passive.mods.statPercent', { stat: labels.derived(e.stat), value });
      if (e.kind === 'mod') return modText(e.key, e.amount * rank);
      // a skill passive names the skills it acts on now (Power Thrust, Heal), in the current language
      const skills = skillsAffectedBy(e.modifier).map((id) => labels.skillName(id)).join(', ');
      return t(`passive.effects.${e.modifier}`, { value, skills });
    })
    .join(', ');
}

/** One skill / combat modifier (skills/SkillMods key) in words, for `amount` (already x the rank). */
export function modText(key: string, amount: number): string {
  const { scope, id, name } = parseModKey(key);
  const skill = id ? labels.skillName(id) : '';
  const def = id ? (SKILL_DEFINITIONS as Record<string, (typeof SKILL_DEFINITIONS)[keyof typeof SKILL_DEFINITIONS] | undefined>)[id] : undefined;
  const value = formatStatValue(amount);
  if (scope === 'skill') {
    if (name === 'crowdDamagePercent') return t('passive.mods.crowdDamagePercent', { skill, value, count: def && def.kind === 'weapon' ? (def.crowdThreshold ?? 2) : 2 });
    if (name === 'aoeUpgrade' && def && def.kind === 'weapon' && def.upgradedArea) return t('passive.mods.aoeUpgrade', { skill, from: `${def.area.across}x${def.area.deep}`, to: `${def.upgradedArea.across}x${def.upgradedArea.deep}` });
    if (name === 'spCostPercent') return t('passive.mods.spCostPercent', { skill, value });
    if (name === 'ignoreDefPercent') return t('passive.mods.ignoreDefPercent', { skill, value });
    if (name === 'castRange') return t('passive.mods.castRange', { skill, value });
    return t('passive.mods.damagePercent', { skill, value });
  }
  if (scope === 'buff') return name === 'durationMs' ? t('passive.mods.durationMs', { skill, value: formatStatValue(amount / 1000) }) : t('passive.mods.effectPercent', { skill, value });
  if (key === 'basic.damagePercent') return t('passive.mods.basicDamagePercent', { value });
  if (key === 'basic.critRate') return t('passive.mods.basicCritRate', { value });
  if (key === 'counter.chance') return t('passive.mods.counterChance', { value });
  if (key === 'counter.damagePercent') return t('passive.mods.counterDamagePercent', { value });
  if (key === 'counter.icdMs') return t('passive.mods.counterIcdMs', { value: formatStatValue(amount / 1000) });
  if (key === 'incoming.damageReductionPercent') return t('passive.mods.incomingDamageReductionPercent', { value });
  return `${key} ${value}`;
}
