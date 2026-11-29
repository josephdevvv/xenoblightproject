import Phaser from 'phaser';
import './editorRuntime'; // first: the game boots without its gameplay interface
import '../../main';
import { SCENES } from '../../config/constants';
import type { TileBox } from '../structures/StructureGeometry';
import type { IsometricMap } from '../IsometricMap';
import { DEFAULT_MAP_ID, MAP_REGISTRY } from '../loading/MapRegistry';
import type { NpcEntity } from '../../npcs/NpcEntity';
import { setSavedEntities } from '../maps/EntityPlacements';
import { savedMapObjects, savedObjectsProblem, setSavedMapObjects } from '../maps/SavedMapObjects';
import type { PortalEntity } from '../PortalEntity';
import { MapObjectEditor, type EditorEntity, type EditorProject } from './MapObjectEditor';

/**
 * Entry of the standalone Map Object Editor page (/map-editor/, served by the dev server only and only to a logged-in
 * session - see tools/map-editor/auth.mjs). It boots the game exactly as the game page does (`../../main`), opens a
 * map directly and attaches the editor to the running game scene FROM OUTSIDE: the game itself holds no editor code,
 * shortcut or entry point.
 *
 * The page is the editor only. The game runs here without its gameplay interface (./editorRuntime), and no key
 * pressed on this page reaches the game: the keyboard belongs to the editor and to the fields being typed in.
 */

/** What the editor needs from the game scene (GameScene keeps these private: it does not know about the editor). */
interface GameSceneAccess {
  ready: boolean;
  map: IsometricMap;
  mapId: string;
  player: { getFootprint(): TileBox; view: { sprite: { depth: number } } };
  /** The NPCs and the portal standing on the map (the editor moves and mirrors them; it never makes or removes one). */
  npcs: NpcEntity[];
  portals: PortalEntity[];
  onPointerDown(pointer: Phaser.Input.Pointer): void;
}
type EditableScene = Phaser.Scene & GameSceneAccess;

const API = '/map-editor/api/';
/** Where "Save to project" writes (the dev server's side: tools/map-editor/savedMaps.mjs; the game reads it). */
const SAVED_MAPS_FILE = 'src/world/maps/data/savedMapObjects.json';
const mapIds = Object.keys(MAP_REGISTRY);

/** The map to open: ?map=<id> in the address, else the first map. */
function requestedMap(): string {
  const id = new URLSearchParams(location.search).get('map');
  return id && MAP_REGISTRY[id] ? id : DEFAULT_MAP_ID;
}

/** The game instance the game's own entry creates (it exposes it in development builds - the only kind this page runs in). */
async function gameInstance(): Promise<Phaser.Game> {
  for (;;) {
    const game = (window as unknown as { __XENOBLIGHT__?: Phaser.Game }).__XENOBLIGHT__;
    if (game) return game;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Opens a map straight away - no main menu, no character creation (the game scene makes a default character). */
function openMap(game: Phaser.Game, mapId: string): void {
  for (const key of [SCENES.GameUI, SCENES.Game, SCENES.CharacterCreation, SCENES.MainMenu]) {
    if (game.scene.isActive(key) || game.scene.isPaused(key)) game.scene.stop(key);
  }
  game.scene.start(SCENES.Game, { mapId });
}

/** The editor on the running game scene (none while a map is loading). */
let current: MapObjectEditor | null = null;

const isField = (target: EventTarget | null): boolean => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable);

/**
 * The page's keyboard. Every key event stops here, before the game's own keyboard handling (listeners on the window)
 * can see it: nothing typed on this page is a gameplay shortcut. Typing in a field still works (that is the browser's
 * default action, not a listener). The editor's own keys: Escape deselects (also from a field: the edit being typed
 * is dropped), Delete removes the selected object (not while typing - there it deletes text).
 */
function captureKeyboard(): void {
  for (const type of ['keydown', 'keyup', 'keypress'] as const) {
    window.addEventListener(
      type,
      (event) => {
        event.stopImmediatePropagation();
        if (type !== 'keydown' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key !== 'Escape' && isField(event.target)) return;
        if (current?.handleKeyDown(event)) event.preventDefault();
      },
      true,
    );
  }
}

/** One call of the editor's project API (a session's only). Returns the reason when it did not succeed. */
async function projectCall(action: 'save-map' | 'discard-map', body: unknown): Promise<string | null> {
  try {
    const response = await fetch(`${API}${action}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const reply = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (response.ok && reply.ok) return null;
    return response.status === 401 ? 'the session has ended - reload the page and log in again' : (reply.error ?? `the server answered ${response.status}`);
  } catch (e) {
    return `the dev server did not answer (${(e as Error).message})`;
  }
}

/**
 * "Save to project" for the map a scene shows: the map's objects go into the project's saved-maps file through the
 * authenticated API, and this page is told what the file now holds - so a map opened again here (Reload, a map
 * change) is the saved one without reloading the page. Objects the game could not play are refused before anything
 * is written.
 */
function projectAccess(scene: EditableScene): EditorProject {
  const mapId = scene.mapId;
  return {
    saved: () => savedMapObjects(mapId)?.length ?? null,
    save: async (document) => {
      const problem = savedObjectsProblem(scene.map.definition, document.objects);
      if (problem) return { ok: false, error: `the game could not load this map (${problem})` };
      const error = await projectCall('save-map', document);
      if (error) return { ok: false, error };
      setSavedMapObjects(mapId, document.objects);
      setSavedEntities(mapId, { npcs: document.npcs, portals: document.portals });
      return { ok: true, file: SAVED_MAPS_FILE };
    },
    discard: async () => {
      const error = await projectCall('discard-map', { mapId });
      if (error) return { ok: false, error };
      setSavedMapObjects(mapId, null);
      setSavedEntities(mapId, null);
      return { ok: true };
    },
  };
}

/**
 * The NPCs and the portal of the map a scene shows, as the editor places them: through the entities' own `place`, so
 * the figure, its name and marker, its depth, the point a talk walks to and the portal's step-on trigger all follow
 * at once. A portal that is still locked in the game is hidden there; here it is shown (dimmed) so it can be placed.
 */
function entitiesOf(scene: EditableScene): EditorEntity[] {
  const npcs = scene.npcs.map(
    (npc): EditorEntity => ({
      kind: 'npc',
      id: npc.definition.id,
      name: npc.definition.name,
      sprite: npc.sprite,
      placement: () => ({ col: npc.definition.tile.col, row: npc.definition.tile.row, ...(npc.definition.mirror ? { mirror: true } : {}) }),
      place: (p) => npc.place({ col: p.col, row: p.row }, p.mirror === true),
    }),
  );
  // (a map may have several portals: each is placed on its own)
  const portals = scene.portals.map((portal): EditorEntity => {
    if (!portal.visible) portal.image.setVisible(true).setAlpha(0.6);
    return {
      kind: 'portal',
      id: portal.definition.id,
      name: portal.definition.id,
      sprite: portal.image,
      placement: () => ({ col: portal.definition.tile.col, row: portal.definition.tile.row, ...(portal.definition.mirror ? { mirror: true } : {}) }),
      place: (p) => portal.place({ col: p.col, row: p.row }, p.mirror === true),
    };
  });
  return [...npcs, ...portals];
}

/** The editor on one run of the game scene: it gets the scene's world clicks first and is updated after every frame. */
function attach(scene: EditableScene, onDetach: () => void): void {
  const entities = entitiesOf(scene);
  const editor = new MapObjectEditor({
    scene,
    map: scene.map,
    mapId: scene.mapId,
    playerFootprint: () => scene.player.getFootprint(),
    playerDepth: () => scene.player.view.sprite.depth,
    project: projectAccess(scene),
    entities: () => entities,
  });
  current = editor;
  const update = (): void => editor.update();
  // Place / Select mode: the click is the editor's; Walk mode: it is the game's click as always
  const onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (!editor.handlePointerDown(pointer)) scene.onPointerDown(pointer);
  };
  scene.input.off(Phaser.Input.Events.POINTER_DOWN, scene.onPointerDown, scene);
  scene.input.on(Phaser.Input.Events.POINTER_DOWN, onPointerDown);
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, update);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.input.off(Phaser.Input.Events.POINTER_DOWN, onPointerDown);
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, update);
    editor.destroy();
    if (current === editor) current = null;
    onDetach();
  });
}

/** Top bar: which map is open, and the way out of the session. */
function toolbar(game: Phaser.Game): void {
  const bar = document.createElement('div');
  bar.id = 'xb-editor-bar';
  bar.innerHTML = `<label>map <select data-id="map">${mapIds.map((id) => `<option value="${id}">${MAP_REGISTRY[id].name}</option>`).join('')}</select></label>
    <button data-id="reload" title="Load the map again, as it is in the game's data">Reload</button>
    <span class="grow"></span>
    <button data-id="logout">Logout</button>`;
  document.body.appendChild(bar);
  const select = bar.querySelector<HTMLSelectElement>('[data-id="map"]')!;
  select.value = requestedMap();
  const open = (): void => {
    const url = new URL(location.href);
    url.searchParams.set('map', select.value);
    history.replaceState(null, '', url);
    openMap(game, select.value);
  };
  select.addEventListener('change', open);
  bar.querySelector('[data-id="reload"]')!.addEventListener('click', open);
  bar.querySelector('[data-id="logout"]')!.addEventListener('click', () => {
    void fetch(`${API}logout`, { method: 'POST', credentials: 'same-origin' }).finally(() => location.replace('/map-editor/'));
  });
}

async function start(): Promise<void> {
  captureKeyboard();
  const game = await gameInstance();
  toolbar(game);
  // the boot scene paints the built-in textures first; the main menu is the sign that it is done
  while (!game.scene.isActive(SCENES.MainMenu)) await new Promise((resolve) => setTimeout(resolve, 50));
  openMap(game, requestedMap());

  // attach to every run of the game scene (a map opened here, a warp to another map, a return through the menu)
  let attached = false;
  game.events.on(Phaser.Core.Events.POST_STEP, () => {
    if (attached) return;
    const scene = game.scene.getScene(SCENES.Game) as unknown as EditableScene;
    if (!scene.sys.isActive() || !scene.ready) return;
    attached = true;
    attach(scene, () => (attached = false));
  });
}

void start();
