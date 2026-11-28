import Phaser from 'phaser';
import { DEPTH } from '../../config/constants';
import type { IsometricMap, PlacedObstacle } from '../IsometricMap';
import type { MapObjectPlacement } from '../MapData';
import { OBSTACLES } from '../ObstacleCatalog';
import {
  DEFAULT_VARIANT,
  ENVIRONMENT_ASSET_LIMITS,
  ENVIRONMENT_CATEGORIES,
  environmentAsset,
  environmentAssetIds,
  environmentAssetProblems,
  environmentSpec,
  environmentTextureKey,
  environmentVariantIds,
  registerEnvironmentAsset,
  type EnvironmentAssetDef,
  type EnvironmentCategory,
  type MirrorMode,
} from '../objects/EnvironmentAssets';
import { MAP_OBJECTS, type LocalBox } from '../objects/MapObjectCatalog';
import { parseMapObjects, serializeMapObjects } from '../objects/MapObjectData';
import { anchorOf, depthBoxOf, MASK_SOLID } from '../objects/ObjectGeometry';
import { canMirror, isBuiltInObject, resolveObject } from '../objects/ObjectRegistry';
import { depthRelation, type TileBox } from '../structures/StructureGeometry';
import { EDITOR_FIXTURES, fixturePaintKeys, paintFixture } from './EditorFixtures';
import {
  assetIdFromFileName,
  brushPlacement,
  collisionMask,
  DEFAULT_BRUSH,
  displayScale,
  draftFromImage,
  resizeFootprint,
  toggleMaskTile,
  withDepthBox,
  withDisplayScale,
  type EditorBrush,
} from './ObjectEditorModel';

/** What the editor needs from the game scene it runs in. */
export interface ObjectEditorHost {
  scene: Phaser.Scene;
  map: IsometricMap;
  mapId: string;
  /** The player's ground box and current depth (the depth sorting preview). */
  playerFootprint(): TileBox;
  playerDepth(): number;
}

type History = { kind: 'add'; obstacle: PlacedObstacle } | { kind: 'remove'; placement: MapObjectPlacement };

const OVERLAY_DEPTH = DEPTH.NamePlate - 1;
const COLORS = { footprint: 0xffffff, blocked: 0xff3030, solid: 0xff9a20, depth: 0x50a8ff, anchor: 0xffe040, ok: 0x60ff80, bad: 0xff5050, player: 0x40ffff };

const STYLE = `
.xb-editor { position: fixed; top: 8px; right: 8px; width: 276px; max-height: calc(100vh - 16px); overflow-y: auto; z-index: 1000;
  background: rgba(14, 14, 20, 0.93); color: #d8d8e0; border: 1px solid #5a5a6a; font: 11px/1.35 Consolas, monospace; padding: 6px 8px; cursor: default; user-select: none; }
.xb-editor h3 { margin: 6px 0 3px; font-size: 11px; color: #ffd870; font-weight: normal; border-bottom: 1px solid #3a3a48; }
.xb-editor .row { display: flex; align-items: center; gap: 4px; margin: 2px 0; flex-wrap: wrap; }
.xb-editor label { color: #a8a8b8; }
.xb-editor input[type=number] { width: 48px; background: #20202a; color: #eee; border: 1px solid #4a4a5a; font: inherit; padding: 1px 2px; }
.xb-editor select { background: #20202a; color: #eee; border: 1px solid #4a4a5a; font: inherit; max-width: 100%; }
.xb-editor button { background: #2c2c3a; color: #e8e8f0; border: 1px solid #5a5a6a; font: inherit; padding: 2px 6px; cursor: pointer; }
.xb-editor button.on { background: #6a5420; border-color: #ffd870; color: #fff; }
.xb-editor button:disabled, .xb-editor input:disabled, .xb-editor select:disabled { opacity: 0.4; cursor: default; }
.xb-editor .mask { display: inline-grid; gap: 1px; margin: 2px 0; }
.xb-editor .mask button { width: 16px; height: 16px; padding: 0; background: #20202a; }
.xb-editor .mask button.solid { background: #c03030; }
.xb-editor .status { margin-top: 4px; min-height: 28px; color: #9fe0a0; white-space: pre-wrap; }
.xb-editor .status.bad { color: #ff8080; }
.xb-editor .note { color: #8a8a9a; }
.xb-editor textarea { width: 100%; height: 70px; background: #181820; color: #cfe; border: 1px solid #4a4a5a; font: 10px Consolas, monospace; }
`;

const HTML = `
<div class="row"><b>MAP OBJECT EDITOR</b> <span class="note" data-id="map"></span>
  <span style="flex:1"></span><button data-id="close" title="Close (F4)">x</button></div>
<div class="row"><button data-id="modePlace" class="on" title="Left click places, right click removes">Place</button>
  <button data-id="modeWalk" title="Clicks go to the game: walk around what you placed">Walk</button>
  <button data-id="undo">Undo</button></div>

<h3>Asset</h3>
<div class="row"><select data-id="asset"></select></div>
<div class="row"><label>Load PNG</label><input data-id="png" type="file" accept="image/png" style="width:170px"></div>
<div class="note" data-id="assetInfo"></div>

<h3>Orientation</h3>
<div class="row"><button data-id="original" class="on">Original</button><button data-id="mirrored">Mirrored</button>
  <label>variant</label><select data-id="variant"></select></div>

<h3>Instance (this placement)</h3>
<div class="row"><label>offset x</label><input data-id="offsetX" type="number" step="1" value="0">
  <label>y</label><input data-id="offsetY" type="number" step="1" value="0">
  <label>scale</label><input data-id="scale" type="number" step="0.05" min="0.05" value="1"></div>

<h3>Definition (the asset)</h3>
<div class="note" data-id="defNote"></div>
<div data-id="def">
<div class="row"><label>category</label><select data-id="category"></select>
  <label>mirror</label><select data-id="mirrorMode"><option>flip</option><option>variant</option><option>none</option></select></div>
<div class="row"><label>display scale</label><input data-id="displayScale" type="number" step="0.05" min="0.05">
  <span class="note" data-id="displayInfo"></span></div>
<div class="row"><label>anchor px x</label><input data-id="anchorX" type="number" step="1">
  <label>y</label><input data-id="anchorY" type="number" step="1"></div>
<div class="row"><label>visual offset x</label><input data-id="defOffsetX" type="number" step="1">
  <label>y</label><input data-id="defOffsetY" type="number" step="1"></div>
<div class="row"><label>footprint w</label><input data-id="fpW" type="number" step="1" min="1">
  <label>h</label><input data-id="fpH" type="number" step="1" min="1"></div>
<div class="row"><label>ground anchor x</label><input data-id="gaX" type="number" step="0.05">
  <label>y</label><input data-id="gaY" type="number" step="0.05"></div>
<div class="row"><label>collision mask (click a tile; red = solid; cols run right, rows down)</label></div>
<div class="mask" data-id="mask"></div>
<div class="row"><label>depth box x</label><input data-id="dbX" type="number" step="0.05">
  <label>y</label><input data-id="dbY" type="number" step="0.05"></div>
<div class="row"><label>w</label><input data-id="dbW" type="number" step="0.05">
  <label>h</label><input data-id="dbH" type="number" step="0.05">
  <button data-id="dbAuto" title="Sort by the solid tiles again">auto</button></div>
<div class="row"><label>depth bias</label><input data-id="bias" type="number" step="1">
  <label><input data-id="fade" type="checkbox"> fades</label></div>
</div>

<h3>Overlays</h3>
<div class="row"><label><input data-id="showFootprint" type="checkbox" checked> footprint</label>
  <label><input data-id="showCollision" type="checkbox" checked> collision</label>
  <label><input data-id="showDepth" type="checkbox"> depth box</label>
  <label><input data-id="showAnchor" type="checkbox" checked> anchor</label></div>

<h3>Depth sorting preview</h3>
<div class="note" data-id="depthInfo">-</div>

<h3>Map data</h3>
<div class="row"><button data-id="copyMap">Copy map JSON</button><button data-id="saveMap">Download</button>
  <button data-id="copyAsset">Copy asset JSON</button></div>
<div class="row"><label>Load map JSON</label><input data-id="loadMap" type="file" accept="application/json,.json" style="width:150px"></div>
<textarea data-id="out" readonly placeholder="Copied JSON also appears here"></textarea>
<div class="status" data-id="status"></div>
`;

/**
 * Developer tool (dev builds, or production with ?debug): places, mirrors and removes map objects on the running map
 * and tunes an environment asset's definition, with a live preview that depth-sorts against the player exactly like a
 * placed object. Opened with F4 or ?mapeditor. Nothing here runs for a normal player, and nothing is saved by itself:
 * "Download" writes the map's objects as a map objects document (MapObjectData), "Copy asset JSON" the definition for
 * environmentAssets.json.
 */
export class MapObjectEditor {
  private readonly panel: HTMLDivElement;
  private readonly style: HTMLStyleElement;
  private readonly overlay: Phaser.GameObjects.Graphics;
  private readonly history: History[] = [];
  private brush: EditorBrush;
  private placeMode = true;
  private ghost: { obstacle: PlacedObstacle; problem: string | null } | null = null;
  private ghostKey = '';
  /** Grows with every definition edit, so the preview is rebuilt. */
  private definitionRevision = 0;
  private lastScroll = '';
  private overlayDirty = true;
  private readonly onContextMenu = (e: Event): void => {
    if (this.placeMode) e.preventDefault();
  };

  constructor(private readonly host: ObjectEditorHost) {
    this.installFixtures();
    this.brush = { type: EDITOR_FIXTURES[0].id, ...DEFAULT_BRUSH };

    this.style = document.createElement('style');
    this.style.textContent = STYLE;
    document.head.appendChild(this.style);
    this.panel = document.createElement('div');
    this.panel.className = 'xb-editor';
    this.panel.innerHTML = HTML;
    document.body.appendChild(this.panel);
    // typing in the panel must never reach the game's hotkeys
    for (const type of ['keydown', 'keyup', 'keypress']) this.panel.addEventListener(type, (e) => e.stopPropagation());

    this.overlay = host.scene.add.graphics().setDepth(OVERLAY_DEPTH);
    host.scene.game.canvas.addEventListener('contextmenu', this.onContextMenu);

    this.el('map').textContent = host.mapId;
    this.fillAssetList();
    this.fill('category', ENVIRONMENT_CATEGORIES);
    this.wire();
    this.syncPanel();
    this.say(`Place mode: left click places, right click removes.\nMirror with the Orientation buttons.`);
  }

  /** While true, clicks on the world belong to the editor (GameScene skips its own click handling). */
  get capturesPointer(): boolean {
    return this.placeMode;
  }

  /** A click on the world. Returns true when the editor used it. */
  handlePointerDown(pointer: Phaser.Input.Pointer): boolean {
    if (!this.placeMode) return false;
    const tile = this.pointerTile(pointer);
    if (pointer.rightButtonDown()) this.removeAt(tile.x, tile.y);
    else if (pointer.leftButtonDown()) this.placeAt(tile.x, tile.y);
    return true;
  }

  /** Every frame: the preview follows the pointer, the overlays follow the camera. */
  update(): void {
    this.updateGhost();
    const cam = this.host.scene.cameras.main;
    const scroll = `${Math.round(cam.scrollX)},${Math.round(cam.scrollY)}`;
    if (scroll !== this.lastScroll || this.overlayDirty) {
      this.lastScroll = scroll;
      this.overlayDirty = false;
      this.drawOverlay();
    }
    this.updateDepthInfo();
  }

  destroy(): void {
    this.clearGhost();
    this.overlay.destroy();
    this.host.scene.game.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.panel.remove();
    this.style.remove();
  }

  // -------------------------------------------------------------------------------------------
  // Placement
  // -------------------------------------------------------------------------------------------

  private pointerTile(pointer: Phaser.Input.Pointer): { x: number; y: number } {
    const world = pointer.positionToCamera(this.host.scene.cameras.main) as Phaser.Math.Vector2;
    return this.host.map.worldToTile(world.x, world.y);
  }

  /** The brush's placement with its ground anchor under a tile-space point (snapped to whole tiles). */
  private placementAt(x: number, y: number): MapObjectPlacement | null {
    const resolved = resolveObject(this.brush);
    if ('error' in resolved) return null;
    const anchor = anchorOf(resolved.spec);
    return brushPlacement(this.brush, Math.round(x - anchor.x), Math.round(y - anchor.y));
  }

  private placeAt(x: number, y: number): void {
    const placement = this.placementAt(x, y);
    if (!placement) return this.say(`Cannot place ${this.brush.type}.`, true);
    this.clearGhost(); // the preview's sprites must not sit under the real ones
    try {
      const obstacle = this.host.map.addObject(placement);
      this.history.push({ kind: 'add', obstacle });
      this.say(`Placed ${JSON.stringify(placement)}`);
    } catch (e) {
      this.say((e as Error).message, true);
    }
    this.changed();
  }

  private removeAt(x: number, y: number): void {
    // the topmost map-level object whose footprint holds the point (a building's interior props stay)
    const hit = [...this.host.map.obstacles].reverse().find((o) => o.instance.structure === -1 && x >= o.instance.box.minX && x < o.instance.box.maxX && y >= o.instance.box.minY && y < o.instance.box.maxY);
    if (!hit) return this.say('Nothing to remove here (interior props of a building cannot be removed).', true);
    const placement = hit.instance.placement;
    this.host.map.removeObject(hit);
    this.history.push({ kind: 'remove', placement });
    this.say(`Removed ${JSON.stringify(placement)}`);
    this.changed();
  }

  private undo(): void {
    const last = this.history.pop();
    if (!last) return this.say('Nothing to undo.');
    this.clearGhost();
    try {
      if (last.kind === 'add') this.host.map.removeObject(last.obstacle);
      else this.host.map.addObject(last.placement);
      this.say(`Undid ${last.kind}.`);
    } catch (e) {
      this.say((e as Error).message, true);
    }
    this.changed();
  }

  private changed(): void {
    this.ghostKey = '';
    this.overlayDirty = true;
  }

  // -------------------------------------------------------------------------------------------
  // Live preview
  // -------------------------------------------------------------------------------------------

  private updateGhost(): void {
    const input = this.host.scene.input;
    if (!this.placeMode || !input.manager.isOver) return this.clearGhost();
    const tile = this.pointerTile(input.activePointer);
    const placement = this.placementAt(tile.x, tile.y);
    if (!placement) return this.clearGhost();
    const key = `${JSON.stringify(placement)}#${this.definitionRevision}`;
    if (key === this.ghostKey) return;
    this.clearGhost();
    this.ghostKey = key;
    const preview = this.host.map.previewObject(placement);
    if ('error' in preview) return this.say(preview.error, true);
    this.ghost = preview;
    for (const image of preview.obstacle.images) image.setAlpha(0.72).setTint(preview.problem ? COLORS.bad : 0xc8ffd0);
    this.overlayDirty = true;
  }

  private clearGhost(): void {
    if (!this.ghost) {
      this.ghostKey = '';
      return;
    }
    this.host.map.removePreview(this.ghost.obstacle);
    this.ghost = null;
    this.ghostKey = '';
    this.overlayDirty = true;
  }

  private updateDepthInfo(): void {
    const info = this.el('depthInfo');
    const g = this.ghost;
    if (!g) {
      info.textContent = this.placeMode ? 'Move the pointer over the map.' : 'Walk mode: walk around the placed objects.';
      return;
    }
    const image = g.obstacle.images.find((i) => i.depth < DEPTH.Overhead && i.depth > DEPTH.GroundFx) ?? g.obstacle.images[0];
    const player = this.host.playerDepth();
    const relation = depthRelation(g.obstacle.box, this.host.playerFootprint());
    const where = relation === 'behind' ? 'object BEHIND the player' : relation === 'front' ? 'object IN FRONT of the player' : 'player inside the depth box (sorted by ground line)';
    const drawn = player > image.depth ? 'player drawn over it' : 'player drawn under it';
    info.textContent = `(${g.obstacle.col}, ${g.obstacle.row}) depth ${image.depth.toFixed(1)} | player ${player.toFixed(1)}\n${where}: ${drawn}${g.problem ? `\nNOT PLACEABLE: ${g.problem}` : ''}`;
    info.style.whiteSpace = 'pre-wrap';
  }

  // -------------------------------------------------------------------------------------------
  // Debug overlays: footprints, collision, depth boxes, ground anchors
  // -------------------------------------------------------------------------------------------

  private drawOverlay(): void {
    const g = this.overlay.clear();
    const map = this.host.map;
    const cam = this.host.scene.cameras.main;
    const view = new Phaser.Geom.Rectangle(cam.scrollX - 200, cam.scrollY - 200, cam.width + 400, cam.height + 400);
    const show = { footprint: this.checked('showFootprint'), collision: this.checked('showCollision'), depth: this.checked('showDepth'), anchor: this.checked('showAnchor') };
    const corners = (b: TileBox): Phaser.Math.Vector2[] =>
      [
        [b.minX, b.minY],
        [b.maxX, b.minY],
        [b.maxX, b.maxY],
        [b.minX, b.maxY],
      ].map(([x, y]) => {
        const p = map.tileToWorld(x, y);
        return new Phaser.Math.Vector2(p.x, p.y);
      });
    const outline = (b: TileBox, color: number, width = 1, alpha = 0.9): void => {
      g.lineStyle(width, color, alpha).strokePoints(corners(b), true);
    };
    const fill = (b: TileBox, color: number, alpha: number): void => {
      g.fillStyle(color, alpha).fillPoints(corners(b), true);
    };
    const cross = (x: number, y: number, color: number): void => {
      g.lineStyle(1, color, 1).lineBetween(x - 5, y, x + 5, y).lineBetween(x, y - 5, x, y + 5);
    };

    if (show.collision) {
      // every blocked tile in view - what movement and the pathfinder really test - plus the fractional solid boxes
      const t = [
        map.worldToTile(view.x, view.y),
        map.worldToTile(view.right, view.y),
        map.worldToTile(view.x, view.bottom),
        map.worldToTile(view.right, view.bottom),
      ];
      const c0 = Math.max(0, Math.floor(Math.min(...t.map((p) => p.x))));
      const c1 = Math.min(map.cols - 1, Math.ceil(Math.max(...t.map((p) => p.x))));
      const r0 = Math.max(0, Math.floor(Math.min(...t.map((p) => p.y))));
      const r1 = Math.min(map.rows - 1, Math.ceil(Math.max(...t.map((p) => p.y))));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          if (!map.isTileBlocked(c, r)) continue;
          const p = map.tileToWorld(c + 0.5, r + 0.5);
          if (view.contains(p.x, p.y)) fill({ minX: c, minY: r, maxX: c + 1, maxY: r + 1 }, COLORS.blocked, 0.3);
        }
      }
      for (const piece of map.layout.pieces) {
        if (!piece.solid) continue;
        const p = map.tileToWorld(piece.box.minX, piece.box.minY);
        if (view.contains(p.x, p.y)) fill(piece.box, COLORS.solid, 0.5);
      }
    }
    for (const o of map.obstacles) {
      if (!view.contains(o.world.x, o.world.y)) continue;
      if (show.collision) for (const s of o.instance.solids) fill(s.box, COLORS.solid, 0.5);
      if (show.footprint) outline(o.instance.box, COLORS.footprint, 1, 0.55);
      if (show.depth) outline(o.box, COLORS.depth);
      if (show.anchor) cross(o.world.x, o.world.y, COLORS.anchor);
    }

    const ghost = this.ghost;
    if (ghost) {
      const o = ghost.obstacle;
      const cols = map.cols;
      for (const key of o.instance.blockedTiles) {
        const c = key % cols;
        const r = Math.floor(key / cols);
        fill({ minX: c, minY: r, maxX: c + 1, maxY: r + 1 }, COLORS.blocked, 0.45);
      }
      for (const s of o.instance.solids) fill(s.box, COLORS.solid, 0.6);
      outline(o.instance.box, ghost.problem ? COLORS.bad : COLORS.ok, 2, 1);
      outline(o.box, COLORS.depth, 1, 1);
      for (const layer of o.visual.layers) {
        if (layer.box) outline({ minX: o.col + layer.box.x, minY: o.row + layer.box.y, maxX: o.col + layer.box.x + layer.box.w, maxY: o.row + layer.box.y + layer.box.h }, COLORS.depth, 1, 0.7);
      }
      cross(o.world.x, o.world.y, COLORS.anchor);
    }
    if (show.depth || ghost) outline(this.host.playerFootprint(), COLORS.player, 1, 1);
  }

  // -------------------------------------------------------------------------------------------
  // Assets: placeholders, loaded PNGs, definition edits
  // -------------------------------------------------------------------------------------------

  /** Registers the placeholder assets and paints their textures (once per page; nothing is loaded or shipped). */
  private installFixtures(): void {
    const textures = this.host.scene.textures;
    for (const def of EDITOR_FIXTURES) {
      if (!environmentAsset(def.id)) registerEnvironmentAsset(def);
      for (const paintKey of fixturePaintKeys(def)) {
        const variant = paintKey.includes('@') ? paintKey.split('@')[1] : undefined;
        const key = environmentTextureKey(def.id, variant);
        if (textures.exists(key)) continue;
        const size = (variant ? def.variants![variant] : def).texture;
        const canvas = textures.createCanvas(key, size.width, size.height);
        if (!canvas) continue;
        const image = canvas.getContext().createImageData(size.width, size.height);
        paintFixture(paintKey, def, image.data);
        canvas.getContext().putImageData(image, 0, 0);
        canvas.refresh();
        canvas.setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
    }
  }

  private fillAssetList(): void {
    const select = this.el<HTMLSelectElement>('asset');
    const fixtures = new Set(EDITOR_FIXTURES.map((f) => f.id));
    const textures = this.host.scene.textures;
    const group = (label: string, ids: string[]): string => (ids.length ? `<optgroup label="${label}">${ids.map((id) => `<option value="${id}">${id}</option>`).join('')}</optgroup>` : '');
    select.innerHTML =
      group('Placeholders (dev only)', [...fixtures]) +
      group('Environment assets', environmentAssetIds().filter((id) => !fixtures.has(id))) +
      // built-in props whose art is loaded on this map
      group('Built-in objects', Object.keys(MAP_OBJECTS).filter((id) => textures.exists(OBSTACLES[id as keyof typeof OBSTACLES].textureKey)));
    select.value = this.brush.type;
  }

  /** The selected asset's definition when it is a data-driven one (built-in props are defined in code). */
  private definition(): EnvironmentAssetDef | undefined {
    return isBuiltInObject(this.brush.type) ? undefined : environmentAsset(this.brush.type);
  }

  /** Registers an edited definition (refused, with the reasons, when it is invalid) and re-places its instances. */
  private applyDefinition(next: EnvironmentAssetDef): void {
    const problems = environmentAssetProblems(next);
    if (problems.length) return this.say(problems.join('\n'), true);
    registerEnvironmentAsset(next);
    this.definitionRevision++;
    this.clearGhost();
    // instances already on the map take the new definition: off and on again (dropped when they no longer fit)
    let dropped = 0;
    for (const o of this.host.map.obstacles.filter((x) => x.instance.type === next.id && x.instance.structure === -1)) {
      const placement = o.instance.placement;
      this.host.map.removeObject(o);
      try {
        const again = this.host.map.addObject(placement);
        for (const h of this.history) if (h.kind === 'add' && h.obstacle === o) h.obstacle = again;
      } catch {
        dropped++;
      }
    }
    this.say(`Definition updated${dropped ? ` (${dropped} placed instance(s) no longer fit and were removed)` : ''}.`);
    this.changed();
    this.syncPanel();
  }

  private loadPng(file: File): void {
    const scene = this.host.scene;
    let id = assetIdFromFileName(file.name);
    if (isBuiltInObject(id)) id = `env_${id}`;
    const key = environmentTextureKey(id);
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onerror = () => this.say(`Could not read ${file.name}.`, true);
    image.onload = () => {
      const { minSize, maxSize } = ENVIRONMENT_ASSET_LIMITS;
      const { width, height } = image;
      if (width < minSize || height < minSize || width > maxSize || height > maxSize) {
        URL.revokeObjectURL(url);
        return this.say(`${file.name} is ${width} x ${height}: outside ${minSize} x ${minSize} .. ${maxSize} x ${maxSize}.`, true);
      }
      // instances drawn with the old texture go first
      for (const o of this.host.map.obstacles.filter((x) => x.instance.type === id)) this.host.map.removeObject(o);
      this.clearGhost();
      if (scene.textures.exists(key)) scene.textures.remove(key);
      scene.textures.addImage(key, image)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
      const def = environmentAsset(id) ?? draftFromImage(id, `assets/environment/forge/${file.name}`, width, height);
      registerEnvironmentAsset({ ...def, texture: { ...def.texture, width, height } });
      this.brush = { type: id, ...DEFAULT_BRUSH };
      this.definitionRevision++;
      this.fillAssetList();
      this.syncPanel();
      this.say(`Loaded ${file.name} (${width} x ${height}) as "${id}". Tune it, then "Copy asset JSON".`);
    };
    image.src = url;
  }

  // -------------------------------------------------------------------------------------------
  // Map data
  // -------------------------------------------------------------------------------------------

  /** The map's own objects (interior props of buildings belong to their blueprint, not to the map data). */
  private mapDocument(): string {
    const placements = this.host.map.obstacles.filter((o) => o.instance.structure === -1).map((o) => o.instance.placement);
    return JSON.stringify(serializeMapObjects(this.host.mapId, placements), null, 1);
  }

  private output(text: string, what: string): void {
    this.el<HTMLTextAreaElement>('out').value = text;
    const fixtures = EDITOR_FIXTURES.filter((f) => text.includes(`"${f.id}"`)).map((f) => f.id);
    const note = fixtures.length ? `\nNote: it uses dev placeholders (${fixtures.join(', ')}) - not loadable by the game.` : '';
    void navigator.clipboard?.writeText(text).then(
      () => this.say(`${what} copied to the clipboard.${note}`),
      () => this.say(`${what} is in the box below (clipboard unavailable).${note}`),
    );
  }

  private loadMapFile(file: File): void {
    void file.text().then((text) => {
      try {
        const doc = parseMapObjects(JSON.parse(text));
        this.clearGhost();
        const map = this.host.map;
        for (const o of map.obstacles.filter((x) => x.instance.structure === -1)) map.removeObject(o);
        const failed: string[] = [];
        for (const p of doc.objects) {
          try {
            map.addObject(p);
          } catch (e) {
            failed.push((e as Error).message);
          }
        }
        this.history.length = 0;
        this.say(`Loaded ${doc.objects.length - failed.length} / ${doc.objects.length} objects (document v${doc.version}${doc.mapId && doc.mapId !== this.host.mapId ? `, written for map "${doc.mapId}"` : ''}).${failed.length ? `\n${failed.slice(0, 4).join('\n')}` : ''}`, failed.length > 0);
      } catch (e) {
        this.say((e as Error).message, true);
      }
      this.changed();
    });
  }

  // -------------------------------------------------------------------------------------------
  // Panel
  // -------------------------------------------------------------------------------------------

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return this.panel.querySelector(`[data-id="${id}"]`) as T;
  }

  private num(id: string, fallback = 0): number {
    const v = parseFloat(this.el<HTMLInputElement>(id).value);
    return Number.isFinite(v) ? v : fallback;
  }

  private checked(id: string): boolean {
    return this.el<HTMLInputElement>(id).checked;
  }

  private fill(id: string, values: readonly string[]): void {
    this.el<HTMLSelectElement>(id).innerHTML = values.map((v) => `<option value="${v}">${v}</option>`).join('');
  }

  private say(text: string, bad = false): void {
    const status = this.el('status');
    status.textContent = text;
    status.classList.toggle('bad', bad);
  }

  private wire(): void {
    const on = (id: string, type: string, fn: (e: Event) => void): void => this.el(id).addEventListener(type, fn);
    on('close', 'click', () => this.host.scene.events.emit('object-editor-close'));
    on('modePlace', 'click', () => this.setMode(true));
    on('modeWalk', 'click', () => this.setMode(false));
    on('undo', 'click', () => this.undo());
    on('asset', 'change', (e) => {
      this.brush = { type: (e.target as HTMLSelectElement).value, ...DEFAULT_BRUSH };
      this.changed();
      this.syncPanel();
    });
    on('png', 'change', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.files?.[0]) this.loadPng(input.files[0]);
      input.value = '';
    });
    on('original', 'click', () => this.setMirror(false));
    on('mirrored', 'click', () => this.setMirror(true));
    on('variant', 'change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      this.brush.variant = v === DEFAULT_VARIANT ? undefined : v;
      this.changed();
      this.syncPanel();
    });
    for (const id of ['offsetX', 'offsetY', 'scale']) {
      on(id, 'input', () => {
        this.brush.offsetX = this.num('offsetX');
        this.brush.offsetY = this.num('offsetY');
        this.brush.scale = Math.max(0.05, this.num('scale', 1));
        this.changed();
      });
    }
    // definition fields: every edit builds a new definition from the panel
    const defFields = ['category', 'mirrorMode', 'displayScale', 'anchorX', 'anchorY', 'defOffsetX', 'defOffsetY', 'fpW', 'fpH', 'gaX', 'gaY', 'dbX', 'dbY', 'dbW', 'dbH', 'bias', 'fade'];
    for (const id of defFields) on(id, 'change', () => this.readDefinition());
    on('dbAuto', 'click', () => {
      const def = this.definition();
      if (def) this.applyDefinition(withDepthBox(def, null));
    });
    for (const id of ['showFootprint', 'showCollision', 'showDepth', 'showAnchor']) on(id, 'change', () => (this.overlayDirty = true));
    on('copyMap', 'click', () => this.output(this.mapDocument(), 'Map objects'));
    on('saveMap', 'click', () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([this.mapDocument()], { type: 'application/json' }));
      link.download = `${this.host.mapId}.objects.json`;
      link.click();
      URL.revokeObjectURL(link.href);
      this.say(`Saved ${link.download}.`);
    });
    on('copyAsset', 'click', () => {
      const def = this.definition();
      if (def) this.output(JSON.stringify(def, null, 2), `Definition of ${def.id}`);
      else this.say('Built-in objects are defined in code (MapObjectCatalog) - there is no JSON definition to copy.', true);
    });
    on('loadMap', 'change', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.files?.[0]) this.loadMapFile(input.files[0]);
      input.value = '';
    });
  }

  private setMode(place: boolean): void {
    this.placeMode = place;
    this.el('modePlace').classList.toggle('on', place);
    this.el('modeWalk').classList.toggle('on', !place);
    if (!place) this.clearGhost();
    this.say(place ? 'Place mode: left click places, right click removes.' : 'Walk mode: clicks move the player (overlays stay on).');
  }

  private setMirror(mirror: boolean): void {
    if (mirror && !canMirror(this.brush.type)) return this.say(`${this.brush.type} cannot be mirrored (mirror mode "none").`, true);
    this.brush.mirror = mirror;
    this.changed();
    this.syncPanel();
  }

  /** Builds the edited definition from the panel's fields and applies it. */
  private readDefinition(): void {
    const def = this.definition();
    if (!def) return;
    let next: EnvironmentAssetDef = { ...def, category: this.el<HTMLSelectElement>('category').value as EnvironmentCategory };
    const mode = this.el<HTMLSelectElement>('mirrorMode').value as MirrorMode;
    if (mode === 'flip') delete next.mirror;
    else next.mirror = mode;
    next = withDisplayScale(next, this.num('displayScale', 1));
    next.anchor = { x: this.num('anchorX'), y: this.num('anchorY') };
    const offset = { x: this.num('defOffsetX'), y: this.num('defOffsetY') };
    if (offset.x || offset.y) next.offset = offset;
    else delete next.offset;
    const w = this.num('fpW', def.footprint.w);
    const h = this.num('fpH', def.footprint.h);
    const resized = w !== def.footprint.w || h !== def.footprint.h;
    if (resized) {
      next = resizeFootprint(next, w, h);
      // an anchor / depth box written for the old footprint goes back to its default
      delete next.groundAnchor;
      next = withDepthBox(next, null);
    } else {
      const ga = { x: this.num('gaX', w / 2), y: this.num('gaY', h / 2) };
      if (ga.x === w / 2 && ga.y === h / 2) delete next.groundAnchor;
      else next.groundAnchor = ga;
      const box: LocalBox = { x: this.num('dbX'), y: this.num('dbY'), w: this.num('dbW'), h: this.num('dbH') };
      const auto = this.autoDepthBox(withDepthBox(next, null));
      const same = auto.x === box.x && auto.y === box.y && auto.w === box.w && auto.h === box.h;
      next = withDepthBox(next, same || !(box.w > 0 && box.h > 0) ? null : box);
    }
    const bias = this.num('bias');
    const depth = { ...next.depth };
    if (bias) depth.bias = bias;
    else delete depth.bias;
    depth.fade = this.checked('fade');
    next.depth = depth;
    this.applyDefinition(next);
  }

  /** The depth box an asset sorts by when it names none (in its original orientation). */
  private autoDepthBox(def: EnvironmentAssetDef): LocalBox {
    return depthBoxOf(environmentSpec(withDepthBox(def, null)));
  }

  /** Shows the brush and the selected asset's definition in the panel. */
  private syncPanel(): void {
    const set = (id: string, value: number | string): void => {
      this.el<HTMLInputElement>(id).value = String(value);
    };
    const def = this.definition();
    this.el<HTMLSelectElement>('asset').value = this.brush.type;
    this.el('original').classList.toggle('on', !this.brush.mirror);
    this.el('mirrored').classList.toggle('on', this.brush.mirror);
    (this.el('mirrored') as HTMLButtonElement).disabled = !canMirror(this.brush.type);
    this.fill('variant', def ? environmentVariantIds(def) : [DEFAULT_VARIANT]);
    this.el<HTMLSelectElement>('variant').value = this.brush.variant ?? DEFAULT_VARIANT;
    this.el<HTMLSelectElement>('variant').disabled = !def?.variants;
    set('offsetX', this.brush.offsetX);
    set('offsetY', this.brush.offsetY);
    set('scale', this.brush.scale);

    const resolved = resolveObject(this.brush);
    const spec = 'error' in resolved ? null : resolved.spec;
    this.el('assetInfo').textContent = spec
      ? `${def ? `source ${def.texture.width} x ${def.texture.height} px` : 'built-in'} | placed footprint ${spec.w} x ${spec.h}${'error' in resolved || !resolved.flip ? '' : ' | Flip X'}${'error' in resolved || !resolved.variant || resolved.variant === DEFAULT_VARIANT ? '' : ` | draws "${resolved.variant}"`}`
      : 'error' in resolved
        ? resolved.error
        : '';

    const fields = this.el('def');
    for (const input of fields.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('input, select, button')) input.disabled = !def;
    this.el('defNote').textContent = def ? '' : 'Built-in object: defined in code (MapObjectCatalog). Orientation, offset and scale still apply per placement.';
    const mask = this.el('mask');
    mask.innerHTML = '';
    if (!def) return;
    set('category', def.category);
    set('mirrorMode', def.mirror ?? 'flip');
    set('displayScale', +displayScale(def).toFixed(3));
    const shown = def.display ?? { width: def.texture.width, height: def.texture.height };
    this.el('displayInfo').textContent = `= ${shown.width} x ${shown.height} px`;
    set('anchorX', def.anchor.x);
    set('anchorY', def.anchor.y);
    set('defOffsetX', def.offset?.x ?? 0);
    set('defOffsetY', def.offset?.y ?? 0);
    set('fpW', def.footprint.w);
    set('fpH', def.footprint.h);
    set('gaX', def.groundAnchor?.x ?? def.footprint.w / 2);
    set('gaY', def.groundAnchor?.y ?? def.footprint.h / 2);
    const box = def.depth?.box ?? this.autoDepthBox(def);
    set('dbX', box.x);
    set('dbY', box.y);
    set('dbW', box.w);
    set('dbH', box.h);
    set('bias', def.depth?.bias ?? 0);
    this.el<HTMLInputElement>('fade').checked = def.depth?.fade ?? shown.height > 96;

    const rows = collisionMask(def);
    mask.style.gridTemplateColumns = `repeat(${def.footprint.w}, 16px)`;
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        const cell = document.createElement('button');
        cell.className = ch === MASK_SOLID ? 'solid' : '';
        cell.title = `tile (${x}, ${y})`;
        cell.addEventListener('click', () => {
          const current = this.definition();
          if (current) this.applyDefinition(toggleMaskTile(current, x, y));
        });
        mask.appendChild(cell);
      }),
    );
  }
}
