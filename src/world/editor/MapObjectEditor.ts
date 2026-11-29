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
import { compactEntityPlacement, parseEntityPlacements, sameEntityPlacement, type EntityPlacement, type EntityPlacements } from '../maps/EntityPlacements';
import { compactPlacement, normalizePlacement, parseMapObjects, serializeMapObjects, type MapObjectsDocument } from '../objects/MapObjectData';
import { anchorOf, depthBoxOf, MASK_SOLID } from '../objects/ObjectGeometry';
import { canMirror, isBuiltInObject, resolveObject } from '../objects/ObjectRegistry';
import { depthRelation, type TileBox } from '../structures/StructureGeometry';
import { EDITOR_FIXTURES, fixturePaintKeys, paintFixture } from './EditorFixtures';
import { adjustedPlacement, draggedPlacement, reorientedPlacement, replaceObject, samePlacement, undoChange, type EditableObjects, type EditorChange } from './ObjectEditing';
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
  PREVIEW_PADDING,
  previewFit,
  previewPicture,
} from './ObjectEditorModel';

/** What the editor needs from the game scene it runs in. */
/** Saving into the game project - given by a host that can write there (the standalone page: its authenticated API). */
export interface EditorProject {
  /** How many objects the project holds for this map, or null when it was never saved (the game plays its built-in layout). */
  saved(): number | null;
  /** Writes the map's objects into the project; the game then loads them for this map. */
  save(document: MapObjectsDocument): Promise<{ ok: true; file: string } | { ok: false; error: string }>;
  /** Removes this map's saved objects from the project. */
  discard(): Promise<{ ok: true } | { ok: false; error: string }>;
}

/**
 * An NPC or a portal standing on the map, as the editor may place it: moved to another tile and mirrored. Never
 * created, duplicated or deleted here - its id, dialogue, quests, animation and destination are not the editor's.
 */
export interface EditorEntity {
  kind: 'npc' | 'portal';
  id: string;
  name: string;
  sprite: Phaser.GameObjects.Sprite;
  placement(): EntityPlacement;
  /** Puts it on a tile / mirrors it, at once (figure, name, marker, depth, interaction point, trigger). */
  place(placement: EntityPlacement): void;
}

/** One step of the editor's history: an object step (ObjectEditing), or an NPC / portal put somewhere else. */
type EditorStep = EditorChange | { kind: 'entity'; entity: 'npc' | 'portal'; id: string; before: EntityPlacement; after: EntityPlacement };

export interface ObjectEditorHost {
  scene: Phaser.Scene;
  map: IsometricMap;
  mapId: string;
  /** The player's ground box and current depth (the depth sorting preview). */
  playerFootprint(): TileBox;
  playerDepth(): number;
  /** The panel's close button (hidden when the host has no way to close the editor - the standalone page). */
  onClose?(): void;
  /** "Save to project" (absent: the editor only copies / downloads the map document). */
  project?: EditorProject;
  /** The NPCs and portals standing on this map (absent: none can be placed). */
  entities?(): EditorEntity[];
}

/** Place: clicks put the brush down. Select: clicks pick an object on the map to move, edit or delete. Walk: clicks are the game's. */
type EditorMode = 'place' | 'select' | 'walk';

const OVERLAY_DEPTH = DEPTH.NamePlate - 1;
const COLORS = { footprint: 0xffffff, blocked: 0xff3030, solid: 0xff9a20, depth: 0x50a8ff, anchor: 0xffe040, ok: 0x60ff80, bad: 0xff5050, player: 0x40ffff, selected: 0xffd040 };
/** Multiplied into the selected object's sprites: it stands out without hiding its pixels. */
const SELECTED_TINT = 0xffe9a8;

const STYLE = `
.xb-editor { position: fixed; top: 8px; right: 8px; width: 276px; max-height: calc(100vh - 16px); overflow-y: auto; z-index: 1000;
  background: rgba(14, 14, 20, 0.93); color: #d8d8e0; border: 1px solid #5a5a6a; font: 11px/1.35 Consolas, monospace; padding: 6px 8px; cursor: default; user-select: none; }
.xb-editor h3 { margin: 6px 0 3px; font-size: 11px; color: #ffd870; font-weight: normal; border-bottom: 1px solid #3a3a48; }
.xb-editor .assets { height: 156px; overflow-y: auto; border: 1px solid #3a3a48; background: #0d0d14; margin: 2px 0; }
.xb-editor .assets .group { position: sticky; top: 0; padding: 2px 6px; background: #171722; color: #8f86a8; font-size: 10px; letter-spacing: 1px; text-transform: uppercase; }
.xb-editor .assets .item { padding: 1px 8px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.xb-editor .assets .item:hover { background: #23233a; }
.xb-editor .assets .item.on { background: #3b2f5c; color: #fff; }
.xb-asset-preview { position: fixed; display: none; width: 200px; height: 200px; z-index: 1001; pointer-events: none; outline: 1px solid #5a5a6a; box-shadow: 0 4px 18px rgba(0, 0, 0, 0.6);
  background-color: #1b1b20; background-image: linear-gradient(45deg, #222228 25%, transparent 25%, transparent 75%, #222228 75%), linear-gradient(45deg, #222228 25%, transparent 25%, transparent 75%, #222228 75%); background-size: 20px 20px; background-position: 0 0, 10px 10px; }
.xb-asset-preview canvas { display: block; width: 200px; height: 200px; image-rendering: pixelated; }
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
  <span style="flex:1"></span><button data-id="close" title="Close">x</button></div>
<div class="row"><button data-id="modePlace" class="on" title="Left click places, right click removes">Place</button>
  <button data-id="modeSelect" title="Click an object to select it; drag it to move it; Del deletes, Esc deselects">Select</button>
  <button data-id="modeWalk" title="Clicks go to the game: walk around what you placed">Walk</button>
  <button data-id="undo" title="Undo the last placement, move, edit or deletion">Undo</button></div>

<h3>Selection</h3>
<div class="note" data-id="selInfo">Nothing selected.</div>
<div class="row"><button data-id="delete" disabled title="Delete the selected object (Del)">Delete</button>
  <button data-id="deselect" disabled title="Deselect (Esc)">Deselect</button></div>

<h3>Asset</h3>
<div class="assets" data-id="asset"></div>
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
<div data-id="projectBox">
<div class="row"><button data-id="saveProject" title="Write this map's objects into the game project: the game then loads them for this map">Save to project</button>
  <button data-id="discardProject" title="Remove this map's saved objects from the project: the game plays its built-in layout again">Remove saved</button></div>
<div class="note" data-id="projectInfo">-</div>
</div>
<div class="row"><button data-id="copyMap">Copy map JSON</button><button data-id="saveMap">Download</button>
  <button data-id="copyAsset">Copy asset JSON</button></div>
<div class="row"><label>Load map JSON</label><input data-id="loadMap" type="file" accept="application/json,.json" style="width:150px"></div>
<textarea data-id="out" readonly placeholder="Copied JSON also appears here"></textarea>
<div class="status" data-id="status"></div>
`;

/**
 * Developer tool, served only by the password-protected /map-editor/ page of the dev server (world/editor/standalone,
 * tools/map-editor/auth.mjs) - never part of the game: places, mirrors and removes map objects on the running map
 * and tunes an environment asset's definition, with a live preview that depth-sorts against the player exactly like a
 * placed object. Nothing here runs for a normal player, and nothing is saved by itself:
 * "Save to project" writes the map's objects into the game project through the host (the game then loads them),
 * "Download" writes them as a map objects document (MapObjectData), "Copy asset JSON" the definition for
 * environmentAssets.json.
 */
export class MapObjectEditor {
  private readonly panel: HTMLDivElement;
  private readonly style: HTMLStyleElement;
  private readonly overlay: Phaser.GameObjects.Graphics;
  private readonly history: EditorStep[] = [];
  /** Select mode: the NPC or portal being placed (never together with a selected object). */
  private entity: EditorEntity | null = null;
  /** A drag of the selected NPC / portal: it follows the pointer tile by tile; `origin` is where it stood. */
  private entityDrag: { entity: EditorEntity; origin: EntityPlacement } | null = null;
  /** The square picture shown beside the asset list while the pointer is on one of its entries. */
  private readonly preview: HTMLDivElement;
  private readonly previewImages = new Map<string, HTMLImageElement>();
  private previewFor = '';
  private brush: EditorBrush;
  private mode: EditorMode = 'place';
  private ghost: { obstacle: PlacedObstacle; problem: string | null } | null = null;
  private ghostKey = '';
  /** Select mode: the object being edited, named by its placement (its sprites are rebuilt by every edit). */
  private selected: MapObjectPlacement | null = null;
  /** The sprites the selection tint is on now. */
  private tinted: Phaser.GameObjects.Image[] = [];
  /**
   * Select mode: a drag of the selected object. `grab` = where on the object the pointer took hold (tiles from its
   * minimum corner); `lifted` = it has left its tile - it is off the map and shown as the preview until it is dropped.
   */
  private drag: { origin: MapObjectPlacement; grab: { x: number; y: number }; target: MapObjectPlacement; lifted: boolean } | null = null;
  /** Grows with every definition edit, so the preview is rebuilt. */
  private definitionRevision = 0;
  /** "Remove saved" was clicked once: a second click before this time (performance.now) removes. */
  private discardArmedUntil = 0;
  private lastScroll = '';
  private overlayDirty = true;
  /** The map as the editing steps (ObjectEditing) see it: map-level objects only - a building's interior props are its blueprint's. */
  private readonly objects: EditableObjects<PlacedObstacle> = {
    add: (placement) => this.host.map.addObject(placement),
    remove: (object) => this.host.map.removeObject(object),
    find: (placement) => this.host.map.obstacles.find((o) => o.instance.structure === -1 && samePlacement(o.instance.placement, placement)),
  };
  private readonly onContextMenu = (e: Event): void => {
    if (this.mode !== 'walk') e.preventDefault();
  };
  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => this.dragTo(pointer);
  private readonly onPointerUp = (): void => this.drop();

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
    // the picture of the asset list's hovered entry: beside the panel, never on it (and it never takes the pointer)
    this.preview = document.createElement('div');
    this.preview.className = 'xb-asset-preview';
    this.preview.innerHTML = '<canvas width="200" height="200"></canvas>';
    document.body.appendChild(this.preview);
    // typing in the panel must never reach the game's hotkeys
    for (const type of ['keydown', 'keyup', 'keypress']) this.panel.addEventListener(type, (e) => e.stopPropagation());

    this.overlay = host.scene.add.graphics().setDepth(OVERLAY_DEPTH);
    host.scene.game.canvas.addEventListener('contextmenu', this.onContextMenu);
    // Select mode's drag: the pointer may be let go anywhere, also outside the game
    host.scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);
    host.scene.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp);
    host.scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onPointerUp);

    this.el('map').textContent = host.mapId;
    this.fillAssetList();
    this.fill('category', ENVIRONMENT_CATEGORIES);
    this.wire();
    this.syncPanel();
    this.say(`Place mode: left click places, right click removes.\nMirror with the Orientation buttons.`);
  }

  /** While true, clicks on the world belong to the editor (the game's own click handling is skipped). */
  get capturesPointer(): boolean {
    return this.mode !== 'walk';
  }

  /** A click on the world. Returns true when the editor used it. */
  handlePointerDown(pointer: Phaser.Input.Pointer): boolean {
    // a click on the map takes the keyboard from the panel (the game canvas never takes focus by itself): the field
    // being typed in is committed, and Delete / Escape are the editor's keys again
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && this.panel.contains(focused)) focused.blur();
    if (this.mode === 'walk') return false;
    const tile = this.pointerTile(pointer);
    if (this.mode === 'select') {
      if (pointer.leftButtonDown()) this.selectAt(pointer, tile);
      return true;
    }
    if (pointer.rightButtonDown()) this.removeAt(tile.x, tile.y);
    else if (pointer.leftButtonDown()) this.placeAt(tile.x, tile.y);
    return true;
  }

  /**
   * A key pressed on the page (not while typing in a field): Delete removes the selected object, Escape lets a
   * dragged object fall back and deselects. Returns true when the editor used the key.
   */
  handleKeyDown(event: KeyboardEvent): boolean {
    if (event.key === 'Delete') {
      if (this.entity) this.say('NPCs and portals are only moved and mirrored here - they are never deleted.', true);
      else this.deleteSelected();
      return true;
    }
    if (event.key === 'Escape') {
      this.cancelDrag();
      this.select(null);
      return true;
    }
    return false;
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
    this.cancelDrag(); // an object lifted for a move goes back on its tile
    this.clearGhost();
    this.overlay.destroy();
    this.host.scene.input.off(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);
    this.host.scene.input.off(Phaser.Input.Events.POINTER_UP, this.onPointerUp);
    this.host.scene.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onPointerUp);
    this.host.scene.game.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.panel.remove();
    this.preview.remove();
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
      this.objects.add(placement);
      this.history.push({ kind: 'add', placement });
      this.say(`Placed ${JSON.stringify(placement)}`);
    } catch (e) {
      this.say((e as Error).message, true);
    }
    this.changed();
  }

  /** The topmost map-level object whose footprint holds a tile-space point (a building's interior props stay). */
  private objectOnTile(x: number, y: number): PlacedObstacle | undefined {
    return [...this.host.map.obstacles].reverse().find((o) => o.instance.structure === -1 && x >= o.instance.box.minX && x < o.instance.box.maxX && y >= o.instance.box.minY && y < o.instance.box.maxY);
  }

  private removeAt(x: number, y: number): void {
    const hit = this.objectOnTile(x, y);
    if (!hit) return this.say('Nothing to remove here (interior props of a building cannot be removed).', true);
    this.remove(hit.instance.placement);
  }

  private remove(placement: MapObjectPlacement): void {
    const object = this.objects.find(placement);
    if (!object) return;
    if (this.selected && samePlacement(this.selected, placement)) this.select(null);
    this.objects.remove(object);
    this.history.push({ kind: 'remove', placement });
    this.say(`Removed ${JSON.stringify(placement)}`);
    this.changed();
  }

  private undo(): void {
    this.cancelDrag();
    const last = this.history.pop();
    if (!last) return this.say('Nothing to undo.');
    if (last.kind === 'entity') {
      // an NPC / portal goes back to where it stood (and faced)
      const entity = this.host.entities?.().find((e) => e.kind === last.entity && e.id === last.id);
      if (!entity) return this.say(`Cannot undo: ${last.id} is not on this map.`, true);
      entity.place(last.before);
      this.select(null);
      this.selectEntity(entity);
      return this.say(`Undid the move of ${entity.name}.`);
    }
    this.clearGhost();
    const problem = undoChange(this.objects, last);
    if (problem) {
      this.history.push(last); // nothing was undone: the step stays
      this.say(`Cannot undo: ${problem}`, true);
    } else {
      // the selection follows its object back (a deleted one is selected again), or ends with it
      let next = this.selected;
      if (next && last.kind === 'change' && samePlacement(next, last.after)) next = last.before;
      else if (last.kind === 'remove' && this.mode === 'select') next = last.placement;
      if (next && !this.objects.find(next)) next = null;
      this.select(next);
      this.say(last.kind === 'add' ? 'Undid the placement.' : last.kind === 'remove' ? 'Undid the deletion.' : 'Undid the change.');
    }
    this.changed();
  }

  private changed(): void {
    this.ghostKey = '';
    this.overlayDirty = true;
  }

  // -------------------------------------------------------------------------------------------
  // Select mode: pick an object on the map, move it, change its orientation / scale / offset, delete it
  // -------------------------------------------------------------------------------------------

  /**
   * The object under the pointer: the front-most one with an opaque pixel there (what the eye picks), else the one
   * whose footprint the pointer's tile is on.
   */
  private pick(pointer: Phaser.Input.Pointer, tile: { x: number; y: number }): PlacedObstacle | undefined {
    const world = pointer.positionToCamera(this.host.scene.cameras.main) as Phaser.Math.Vector2;
    const textures = this.host.scene.textures;
    // a building the game has faded (the player stands behind it) is seen through: what shows behind it is picked first
    let best: { object: PlacedObstacle; depth: number; solid: boolean } | null = null;
    for (const o of this.host.map.obstacles) {
      if (o.instance.structure !== -1) continue;
      for (const image of o.images) {
        if (!image.visible) continue;
        const b = image.getBounds();
        if (!b.contains(world.x, world.y)) continue;
        // the pixel of the sprite's own frame under the pointer (a flipped sprite is read mirrored)
        let px = Math.floor((world.x - b.x) / image.scaleX);
        const py = Math.floor((world.y - b.y) / image.scaleY);
        if (image.flipX) px = image.frame.width - 1 - px;
        const alpha = textures.getPixelAlpha(px, py, image.texture.key, image.frame.name);
        if (!((alpha ?? 0) > 0)) continue;
        const solid = image.alpha >= 0.99;
        if (!best || (solid && !best.solid) || (solid === best.solid && image.depth > best.depth)) best = { object: o, depth: image.depth, solid };
      }
    }
    return best?.object ?? this.objectOnTile(tile.x, tile.y);
  }

  private selectAt(pointer: Phaser.Input.Pointer, tile: { x: number; y: number }): void {
    // an NPC or a portal under the pointer comes first: it stands in front of what it is placed among
    const entity = this.pickEntity(pointer);
    if (entity) {
      this.select(null);
      this.selectEntity(entity);
      this.entityDrag = { entity, origin: entity.placement() };
      return;
    }
    const hit = this.pick(pointer, tile);
    if (!hit) return this.select(null);
    const placement = hit.instance.placement;
    this.select(placement);
    // holding the button on it starts a move: the object follows the pointer from where it was grabbed
    this.drag = { origin: placement, grab: { x: tile.x - placement.col, y: tile.y - placement.row }, target: placement, lifted: false };
  }

  /** Makes an object on the map the selection (null: none). The panel's orientation / instance fields then edit it. */
  private select(placement: MapObjectPlacement | null): void {
    const had = this.selected !== null || this.entity !== null;
    this.selected = placement;
    this.clearEntity(); // one thing is selected at a time
    if (placement) {
      const n = normalizePlacement(placement);
      this.brush = { type: n.type, mirror: n.mirror, variant: n.variant, offsetX: n.offsetX, offsetY: n.offsetY, scale: n.scale };
      this.say(`Selected ${n.type} at (${n.col}, ${n.row}). Drag to move; Del deletes; Esc deselects.`);
    } else if (had) this.say('Deselected.');
    this.syncSelection();
    this.syncPanel();
    this.changed();
  }

  /** Selection tint and the Selection rows of the panel, after anything that may have rebuilt the object's sprites. */
  private syncSelection(): void {
    for (const image of this.tinted) if (image.active) image.clearTint();
    const object = this.selected ? this.objects.find(this.selected) : undefined;
    if (this.selected && !object && !this.drag?.lifted) this.selected = null;
    this.tinted = object ? [...object.images] : [];
    for (const image of this.tinted) image.setTint(SELECTED_TINT);
    const info = this.el('selInfo');
    const s = this.selected;
    if (this.entity) {
      // an NPC / portal: where it stands and how it faces; it is moved and mirrored, never deleted
      const at = this.entity.placement();
      info.textContent = `${this.entity.kind === 'npc' ? 'NPC' : 'Portal'} ${this.entity.name} (${this.entity.id}) at (${at.col}, ${at.row})${at.mirror ? ' | mirrored' : ''}`;
      if (this.entity.sprite.active && !this.entity.sprite.isTinted) this.entity.sprite.setTint(SELECTED_TINT);
      (this.el('delete') as HTMLButtonElement).disabled = true;
      (this.el('deselect') as HTMLButtonElement).disabled = false;
      this.overlayDirty = true;
      return;
    }
    if (!s) info.textContent = this.mode === 'select' ? 'Nothing selected. Click an object, an NPC or a portal on the map.' : 'Nothing selected (Select mode picks an object, an NPC or a portal).';
    else {
      const spec = object?.instance.spec;
      info.textContent = `${s.type} at (${s.col}, ${s.row})${spec ? ` | footprint ${spec.w} x ${spec.h}` : ''}${s.mirror ? ' | mirrored' : ''}${s.variant ? ` | variant ${s.variant}` : ''}${s.scale !== undefined ? ` | scale ${s.scale}` : ''}${s.offsetX || s.offsetY ? ` | offset ${s.offsetX ?? 0}, ${s.offsetY ?? 0}` : ''}`;
    }
    (this.el('delete') as HTMLButtonElement).disabled = !s;
    (this.el('deselect') as HTMLButtonElement).disabled = !s;
    this.overlayDirty = true;
  }

  /** Applies a changed placement to the selected object (one undo step); an edit that does not fit changes nothing. */
  private editSelected(after: MapObjectPlacement | { error: string }, what: string): boolean {
    const before = this.selected;
    if (!before) return false;
    if ('error' in after) {
      this.say(after.error, true);
      return false;
    }
    if (JSON.stringify(after) === JSON.stringify(compactPlacement(before))) return true;
    this.clearGhost();
    const result = replaceObject(this.objects, before, after);
    if ('error' in result) {
      this.select(before); // the panel goes back to what the object really is
      this.say(`Not ${what}: ${result.error}`, true);
      return false;
    }
    this.history.push({ kind: 'change', before, after });
    this.select(after);
    this.say(`${what[0].toUpperCase()}${what.slice(1)}: ${JSON.stringify(after)}`);
    return true;
  }

  // -------------------------------------------------------------------------------------------
  // NPCs and portals: selected like an object, moved tile by tile, mirrored - never created or deleted
  // -------------------------------------------------------------------------------------------

  /** The NPC / portal whose figure (an opaque pixel of it) is under the pointer. */
  private pickEntity(pointer: Phaser.Input.Pointer): EditorEntity | undefined {
    const world = pointer.positionToCamera(this.host.scene.cameras.main) as Phaser.Math.Vector2;
    const textures = this.host.scene.textures;
    let best: EditorEntity | undefined;
    for (const entity of this.host.entities?.() ?? []) {
      const sprite = entity.sprite;
      if (!sprite.visible) continue;
      const b = sprite.getBounds();
      if (!b.contains(world.x, world.y)) continue;
      let px = Math.floor((world.x - b.x) / sprite.scaleX);
      const py = Math.floor((world.y - b.y) / sprite.scaleY);
      if (sprite.flipX) px = sprite.frame.width - 1 - px;
      const alpha = textures.getPixelAlpha(px, py, sprite.texture.key, sprite.frame.name);
      if ((alpha ?? 0) > 0 && (!best || sprite.depth > best.sprite.depth)) best = entity;
    }
    return best;
  }

  private selectEntity(entity: EditorEntity): void {
    this.entity = entity;
    entity.sprite.setTint(SELECTED_TINT);
    this.say(`Selected ${entity.kind === 'npc' ? 'NPC' : 'portal'} ${entity.name}. Drag to move it tile by tile; Original / Mirrored flips it; Esc deselects.`);
    this.syncSelection();
    this.syncPanel();
    this.changed();
  }

  private clearEntity(): void {
    if (this.entity?.sprite.active) this.entity.sprite.clearTint();
    this.entity = null;
    this.entityDrag = null;
  }

  /** Why an NPC / portal cannot stand on a tile (null: it can). */
  private entityProblem(entity: EditorEntity, col: number, row: number): string | null {
    const map = this.host.map;
    if (col < 0 || row < 0 || col >= map.cols || row >= map.rows) return 'outside the map';
    const r = 0.3;
    if (!map.layout.isAreaFree({ minX: col + 0.5 - r, minY: row + 0.5 - r, maxX: col + 0.5 + r, maxY: row + 0.5 + r })) return 'that tile is blocked';
    const other = (this.host.entities?.() ?? []).find((e) => e !== entity && e.placement().col === col && e.placement().row === row);
    return other ? `${other.name} stands there` : null;
  }

  /** Puts the selected NPC / portal somewhere else as one undo step (a change that is none adds no step). */
  private placeEntity(entity: EditorEntity, before: EntityPlacement, after: EntityPlacement): void {
    entity.place(after);
    if (!sameEntityPlacement(before, after)) this.history.push({ kind: 'entity', entity: entity.kind, id: entity.id, before: compactEntityPlacement(before), after: compactEntityPlacement(after) });
    this.syncSelection();
    this.syncPanel();
    this.changed();
  }

  private deleteSelected(): void {
    if (this.entity) return this.say('NPCs and portals are only moved and mirrored here - they are never deleted.', true);
    if (this.drag) this.cancelDrag();
    if (!this.selected) return this.say('Nothing is selected.');
    this.remove(this.selected);
  }

  /** The pointer moved with the button held on the selected object: it follows, snapped to the tile grid. */
  private dragTo(pointer: Phaser.Input.Pointer): void {
    if (this.entityDrag && pointer.leftButtonDown()) {
      // an NPC / portal steps onto the tile under the pointer as soon as it may stand there
      const { entity } = this.entityDrag;
      const tile = this.pointerTile(pointer);
      const col = Math.floor(tile.x);
      const row = Math.floor(tile.y);
      const now = entity.placement();
      if (col === now.col && row === now.row) return;
      const problem = this.entityProblem(entity, col, row);
      if (problem) return this.say(`${entity.name} cannot stand on (${col}, ${row}): ${problem}.`, true);
      entity.place({ ...now, col, row });
      this.say(`${entity.name} -> (${col}, ${row})`);
      this.syncSelection();
      this.changed();
      return;
    }
    const drag = this.drag;
    if (!drag || !pointer.leftButtonDown()) return;
    const target = draggedPlacement(drag.origin, drag.grab, this.pointerTile(pointer));
    if (samePlacement(target, drag.target)) return;
    if (!drag.lifted) {
      // it leaves its tile: off the map (so its own lot does not stand in its way), shown as the preview until dropped
      const object = this.objects.find(drag.origin);
      if (!object) return void (this.drag = null);
      this.tinted = [];
      this.objects.remove(object);
      drag.lifted = true;
    }
    drag.target = target;
    this.changed();
  }

  /** The button was let go: the dragged object lands on its new tiles - or back where it was when it does not fit there. */
  private drop(): void {
    if (this.entityDrag) {
      const { entity, origin } = this.entityDrag;
      this.entityDrag = null;
      const landed = entity.placement();
      if (!sameEntityPlacement(origin, landed)) {
        this.placeEntity(entity, origin, landed);
        this.say(`Moved ${entity.name} to (${landed.col}, ${landed.row}).`);
      }
      return;
    }
    const drag = this.drag;
    this.drag = null;
    if (!drag?.lifted) return;
    this.clearGhost();
    let landed = drag.origin;
    try {
      this.objects.add(drag.target);
      landed = drag.target;
    } catch (e) {
      this.objects.add(drag.origin);
      this.say(`Not moved: ${(e as Error).message}`, true);
    }
    if (landed !== drag.origin) {
      this.history.push({ kind: 'change', before: drag.origin, after: landed });
      this.select(landed);
      this.say(`Moved to (${landed.col}, ${landed.row}).`);
    } else {
      this.selected = drag.origin;
      this.syncSelection();
    }
    this.changed();
  }

  /** Ends a drag without moving anything (Escape, the editor closing): a lifted object goes back on its tiles. */
  private cancelDrag(): void {
    if (this.entityDrag) {
      // an NPC / portal goes back to where the drag took it from
      this.entityDrag.entity.place(this.entityDrag.origin);
      this.entityDrag = null;
      this.syncSelection();
      this.changed();
    }
    const drag = this.drag;
    this.drag = null;
    if (!drag?.lifted) return;
    this.clearGhost();
    this.objects.add(drag.origin);
    this.syncSelection();
    this.changed();
  }

  // -------------------------------------------------------------------------------------------
  // Live preview
  // -------------------------------------------------------------------------------------------

  private updateGhost(): void {
    const input = this.host.scene.input;
    // Place: the brush under the pointer. Select: the object being dragged, where it would land.
    let placement: MapObjectPlacement | null = null;
    if (this.drag?.lifted) placement = this.drag.target;
    else if (this.mode === 'place' && input.manager.isOver) {
      const tile = this.pointerTile(input.activePointer);
      placement = this.placementAt(tile.x, tile.y);
    }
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
      const picked = this.selected ? this.objects.find(this.selected) : undefined;
      if (picked) {
        // the selected object against the player, as it is sorted now
        const image = picked.images.find((i) => i.depth < DEPTH.Overhead && i.depth > DEPTH.GroundFx) ?? picked.images[0];
        const relation = depthRelation(picked.box, this.host.playerFootprint());
        info.textContent = `selected (${picked.col}, ${picked.row}) depth ${image.depth.toFixed(1)} | player ${this.host.playerDepth().toFixed(1)}\n${relation === 'behind' ? 'object BEHIND the player' : relation === 'front' ? 'object IN FRONT of the player' : 'player inside the depth box'}`;
        info.style.whiteSpace = 'pre-wrap';
      } else info.textContent = this.mode === 'place' ? 'Move the pointer over the map.' : this.mode === 'select' ? 'Select mode: click an object.' : 'Walk mode: walk around the placed objects.';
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
    // the selected NPC / portal: the tile it stands on
    if (this.entity) {
      const at = this.entity.placement();
      outline({ minX: at.col, minY: at.row, maxX: at.col + 1, maxY: at.row + 1 }, COLORS.selected, 3, 1);
    }
    // the selected object: its footprint, what it blocks, its depth box and ground point, whatever the overlay boxes say
    const picked = this.selected ? this.objects.find(this.selected) : undefined;
    if (picked) {
      for (const key of picked.instance.blockedTiles) {
        const c = key % map.cols;
        const r = Math.floor(key / map.cols);
        fill({ minX: c, minY: r, maxX: c + 1, maxY: r + 1 }, COLORS.selected, 0.22);
      }
      for (const s of picked.instance.solids) fill(s.box, COLORS.selected, 0.3);
      outline(picked.box, COLORS.depth, 1, 1);
      outline(picked.instance.box, COLORS.selected, 3, 1);
      cross(picked.world.x, picked.world.y, COLORS.selected);
    }
    if (show.depth || ghost || picked) outline(this.host.playerFootprint(), COLORS.player, 1, 1);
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
    const list = this.el('asset');
    const fixtures = new Set(EDITOR_FIXTURES.map((f) => f.id));
    const textures = this.host.scene.textures;
    const group = (label: string, ids: string[]): string => (ids.length ? `<div class="group">${label}</div>${ids.map((id) => `<div class="item" data-asset="${id}" title="${id}">${id}</div>`).join('')}` : '');
    list.innerHTML =
      group('Placeholders (dev only)', [...fixtures]) +
      group('Environment assets', environmentAssetIds().filter((id) => !fixtures.has(id))) +
      // built-in props whose art is loaded on this map
      group('Built-in objects', Object.keys(MAP_OBJECTS).filter((id) => textures.exists(OBSTACLES[id as keyof typeof OBSTACLES].textureKey)));
    this.markAsset();
  }

  /** Marks the brush's asset in the list (and brings it into view when it is scrolled out of it). */
  private markAsset(): void {
    const list = this.el('asset');
    for (const item of list.querySelectorAll<HTMLElement>('.item')) item.classList.toggle('on', item.dataset.asset === this.brush.type);
    const on = list.querySelector<HTMLElement>('.item.on');
    if (on && (on.offsetTop < list.scrollTop || on.offsetTop + on.offsetHeight > list.scrollTop + list.clientHeight)) list.scrollTop = Math.max(0, on.offsetTop - list.clientHeight / 2);
  }

  // -------------------------------------------------------------------------------------------
  // Asset preview: the hovered entry's picture, whole, in a 200 x 200 square beside the panel
  // -------------------------------------------------------------------------------------------

  /** Shows the picture of an asset beside the list (the whole sprite, fitted and centred, nearest neighbour). */
  private showPreview(id: string): void {
    this.previewFor = id;
    const canvas = this.preview.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // beside the panel, level with the list, inside the window
    const panel = this.panel.getBoundingClientRect();
    const list = this.el('asset').getBoundingClientRect();
    this.preview.style.left = `${Math.max(4, panel.left - 200 - 12)}px`;
    this.preview.style.top = `${Math.max(4, Math.min(window.innerHeight - 206, list.top))}px`;
    this.preview.style.display = 'block';
    const draw = (source: CanvasImageSource, sx: number, sy: number, sw: number, sh: number): void => {
      if (this.previewFor !== id) return; // the pointer is on another entry by now
      const fit = previewFit(sw, sh, canvas.width, PREVIEW_PADDING);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, sx, sy, sw, sh, fit.x, fit.y, fit.width, fit.height);
    };
    const textures = this.host.scene.textures;
    const builtIn = isBuiltInObject(id);
    const def = builtIn ? undefined : environmentAsset(id);
    const key = builtIn ? OBSTACLES[id as keyof typeof OBSTACLES].textureKey : environmentTextureKey(id);
    // the object's own picture: for a sheet (a picture + pieces of it kept beside it) only the picture
    const picture = def ? previewPicture(def) : null;
    if (textures.exists(key)) {
      const frame = textures.getFrame(key);
      const image = frame.source.image as CanvasImageSource;
      return picture ? draw(image, frame.cutX + picture.x, frame.cutY + picture.y, picture.w, picture.h) : draw(image, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight);
    }
    if (!def) return;
    // an asset this map has not loaded: straight from its file
    const url = def.texture.path;
    let image = this.previewImages.get(url);
    if (!image) {
      image = new Image();
      image.src = url;
      this.previewImages.set(url, image);
    }
    const show = (): void => (picture ? draw(image, picture.x, picture.y, picture.w, picture.h) : draw(image, 0, 0, image.naturalWidth, image.naturalHeight));
    if (image.complete && image.naturalWidth > 0) show();
    else image.addEventListener('load', show, { once: true });
  }

  private hidePreview(): void {
    this.previewFor = '';
    this.preview.style.display = 'none';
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
        this.host.map.addObject(placement);
      } catch {
        dropped++;
      }
    }
    this.say(`Definition updated${dropped ? ` (${dropped} placed instance(s) no longer fit and were removed)` : ''}.`);
    this.changed();
    this.syncSelection(); // the selected object's sprites were rebuilt (or it was one of the dropped ones)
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
      this.cancelDrag();
      for (const o of this.host.map.obstacles.filter((x) => x.instance.type === id)) this.host.map.removeObject(o);
      this.syncSelection(); // a selected instance of it is gone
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
  private mapObjects(): MapObjectsDocument {
    const placements = this.host.map.obstacles.filter((o) => o.instance.structure === -1).map((o) => o.instance.placement);
    const document = serializeMapObjects(this.host.mapId, placements);
    // where this map's NPCs and portals stand (tile + mirror only: everything else is their definition's)
    const table = (kind: 'npc' | 'portal'): EntityPlacements | undefined => {
      const of = (this.host.entities?.() ?? []).filter((e) => e.kind === kind);
      return of.length ? Object.fromEntries(of.map((e) => [e.id, compactEntityPlacement(e.placement())])) : undefined;
    };
    const npcs = table('npc');
    const portals = table('portal');
    if (npcs) document.npcs = npcs;
    if (portals) document.portals = portals;
    return document;
  }

  /** Puts the NPCs / portals of a loaded document where it says (ids not on this map, or tiles they cannot stand on, are skipped). */
  private loadEntities(raw: unknown): string {
    const data = (typeof raw === 'object' && raw !== null ? raw : {}) as { npcs?: unknown; portals?: unknown };
    const tables = { npc: parseEntityPlacements(data.npcs, 'npcs'), portal: parseEntityPlacements(data.portals, 'portals') };
    let moved = 0;
    const skipped: string[] = [];
    for (const entity of this.host.entities?.() ?? []) {
      const to = tables[entity.kind][entity.id];
      if (!to || sameEntityPlacement(to, entity.placement())) continue;
      const problem = this.entityProblem(entity, to.col, to.row);
      if (problem && !(to.col === entity.placement().col && to.row === entity.placement().row)) skipped.push(`${entity.name}: ${problem}`);
      else {
        entity.place(to);
        moved++;
      }
    }
    return moved || skipped.length ? ` ${moved} NPC / portal placement(s) applied${skipped.length ? `, skipped: ${skipped.join('; ')}` : ''}.` : '';
  }

  private mapDocument(): string {
    return JSON.stringify(this.mapObjects(), null, 1);
  }

  /** The project rows of the panel: whether the game loads saved objects for this map. */
  private syncProject(): void {
    const project = this.host.project;
    if (!project) return;
    const saved = project.saved();
    this.el('projectInfo').textContent = saved === null ? 'project: nothing saved for this map - the game plays its built-in layout' : `project: ${saved} objects saved - the game loads them for this map`;
    (this.el('discardProject') as HTMLButtonElement).disabled = saved === null;
  }

  private setProjectBusy(busy: boolean): void {
    (this.el('saveProject') as HTMLButtonElement).disabled = busy;
    if (busy) (this.el('discardProject') as HTMLButtonElement).disabled = true;
    else this.syncProject();
  }

  /** Writes the map's objects into the game project: the game then loads them for this map. */
  private saveToProject(): void {
    const project = this.host.project;
    if (!project) return;
    this.cancelDrag(); // an object lifted for a move is part of the map
    const doc = this.mapObjects();
    const fixtures = EDITOR_FIXTURES.map((f) => f.id).filter((id) => doc.objects.some((o) => o.type === id));
    if (fixtures.length) return this.say(`Not saved: the map uses dev placeholders (${fixtures.join(', ')}) - the game cannot load them. Remove them first.`, true);
    this.setProjectBusy(true);
    this.say('Saving to the project ...');
    void project.save(doc).then((result) => {
      this.setProjectBusy(false);
      // (the server answers ok only after the file on disk was read back and holds exactly this map)
      if (result.ok) {
        const placed = Object.keys(doc.npcs ?? {}).length + Object.keys(doc.portals ?? {}).length;
        this.say(`Saved to the project: ${doc.objects.length} objects${placed ? ` and ${placed} NPC / portal placement(s)` : ''} of "${doc.mapId}" in ${result.file}.\nOpen game pages build this map with it from their next map load.`);
      }
      else this.say(`Not saved: ${result.error}`, true);
    });
  }

  /** Removes this map's saved objects from the project (asked twice: the saved layout is gone afterwards). */
  private discardSaved(): void {
    const project = this.host.project;
    if (!project) return;
    if (project.saved() === null) return this.say('Nothing is saved for this map: the game plays its built-in layout.');
    if (performance.now() > this.discardArmedUntil) {
      this.discardArmedUntil = performance.now() + 5000;
      return this.say('Remove the saved objects of this map from the project? The game will play its built-in layout again.\nClick "Remove saved" again within 5 s to confirm.', true);
    }
    this.discardArmedUntil = 0;
    this.setProjectBusy(true);
    void project.discard().then((result) => {
      this.setProjectBusy(false);
      if (result.ok) this.say('Removed from the project: the game plays the built-in layout of this map again.\nThe map here is unchanged - "Reload" (top bar) shows the built-in layout.');
      else this.say(`Not removed: ${result.error}`, true);
    });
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
        const raw: unknown = JSON.parse(text);
        const doc = parseMapObjects(raw);
        this.cancelDrag();
        this.select(null); // the loaded document replaces every object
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
        // (a document written for another map places no NPCs or portals here)
        const entities = doc.mapId === null || doc.mapId === this.host.mapId ? this.loadEntities(raw) : '';
        this.history.length = 0;
        this.say(`Loaded ${doc.objects.length - failed.length} / ${doc.objects.length} objects (document v${doc.version}${doc.mapId && doc.mapId !== this.host.mapId ? `, written for map "${doc.mapId}"` : ''}).${entities}${failed.length ? `\n${failed.slice(0, 4).join('\n')}` : ''}`, failed.length > 0);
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
    if (this.host.onClose) on('close', 'click', () => this.host.onClose?.());
    else this.el('close').style.display = 'none';
    on('modePlace', 'click', () => this.setMode('place'));
    on('modeSelect', 'click', () => this.setMode('select'));
    on('modeWalk', 'click', () => this.setMode('walk'));
    on('undo', 'click', () => this.undo());
    on('delete', 'click', () => this.deleteSelected());
    on('deselect', 'click', () => this.select(null));
    const assetOf = (e: Event): string | undefined => (e.target as HTMLElement).closest<HTMLElement>('.item')?.dataset.asset;
    on('asset', 'click', (e) => {
      const id = assetOf(e);
      if (!id) return;
      if (this.selected || this.entity) this.select(null); // another asset is a new brush, not an edit of what is selected
      this.brush = { type: id, ...DEFAULT_BRUSH };
      this.changed();
      this.syncPanel();
    });
    // the hovered entry's picture beside the list; gone when the pointer leaves the list
    on('asset', 'mouseover', (e) => {
      const id = assetOf(e);
      if (id && id !== this.previewFor) this.showPreview(id);
    });
    on('asset', 'mouseleave', () => this.hidePreview());
    on('png', 'change', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.files?.[0]) this.loadPng(input.files[0]);
      input.value = '';
    });
    on('original', 'click', () => this.setMirror(false));
    on('mirrored', 'click', () => this.setMirror(true));
    on('variant', 'change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      const variant = v === DEFAULT_VARIANT ? undefined : v;
      if (this.selected) return void this.editSelected(reorientedPlacement(this.selected, { variant }), 'changed');
      this.brush.variant = variant;
      this.changed();
      this.syncPanel();
    });
    for (const id of ['offsetX', 'offsetY', 'scale']) {
      // the brush follows every keystroke; a selected object is changed once, when the field is committed (one undo step)
      on(id, 'input', () => {
        if (this.selected) return;
        this.brush.offsetX = this.num('offsetX');
        this.brush.offsetY = this.num('offsetY');
        this.brush.scale = Math.max(0.05, this.num('scale', 1));
        this.changed();
      });
      on(id, 'change', () => {
        if (this.selected) this.editSelected(adjustedPlacement(this.selected, { offsetX: this.num('offsetX'), offsetY: this.num('offsetY'), scale: this.num('scale', 1) }), 'adjusted');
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
    if (this.host.project) {
      on('saveProject', 'click', () => this.saveToProject());
      on('discardProject', 'click', () => this.discardSaved());
      this.syncProject();
    } else this.el('projectBox').style.display = 'none';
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

  private setMode(mode: EditorMode): void {
    if (this.drag) this.cancelDrag();
    this.mode = mode;
    this.el('modePlace').classList.toggle('on', mode === 'place');
    this.el('modeSelect').classList.toggle('on', mode === 'select');
    this.el('modeWalk').classList.toggle('on', mode === 'walk');
    if (mode !== 'place') this.clearGhost();
    // an object is selected only in Select mode: in the other modes the panel's fields are the brush again
    if (mode !== 'select' && (this.selected || this.entity)) this.select(null);
    else this.syncSelection();
    this.changed();
    this.say(
      mode === 'place'
        ? 'Place mode: left click places, right click removes.'
        : mode === 'select'
          ? 'Select mode: click an object to select it, drag it to move it.\nOrientation / offset / scale edit it; Del deletes; Esc deselects.'
          : 'Walk mode: clicks move the player (overlays stay on).',
    );
  }

  private setMirror(mirror: boolean): void {
    if (this.entity) {
      const before = this.entity.placement();
      this.placeEntity(this.entity, before, { ...before, mirror });
      return this.say(`${this.entity.name}: ${mirror ? 'mirrored (Flip X)' : 'as drawn'}.`);
    }
    if (mirror && !canMirror(this.brush.type)) return this.say(`${this.brush.type} cannot be mirrored (mirror mode "none").`, true);
    if (this.selected) return void this.editSelected(reorientedPlacement(this.selected, { mirror }), mirror ? 'mirrored' : 'un-mirrored');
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
    this.markAsset();
    // Orientation shows the selected NPC / portal when there is one, else the brush (or the selected object)
    const mirrored = this.entity ? this.entity.placement().mirror === true : this.brush.mirror;
    this.el('original').classList.toggle('on', !mirrored);
    this.el('mirrored').classList.toggle('on', mirrored);
    (this.el('mirrored') as HTMLButtonElement).disabled = !this.entity && !canMirror(this.brush.type);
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
