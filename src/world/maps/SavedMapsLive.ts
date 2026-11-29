import { replaceSavedEntities } from './EntityPlacements';
import { replaceSavedMapObjects } from './SavedMapObjects';

/**
 * Dev server only: a "Save to project" from the map editor reaches every open page at once.
 *
 * The editor's own save does not reload the open pages (the editor would lose its undo history - vite.config.ts).
 * Before this, that also meant an open game page kept the map data it had started with: re-entering a map, dying,
 * Load Game or New Game still built the old layout until the browser page itself was reloaded. Now the dev server
 * sends the saved-maps file as it is after each verified write, and this page takes it up: every map built from then
 * on (a portal, a respawn, Load Game, New Game, the editor's map switch) has the saved objects and the saved NPC /
 * portal placements. A map already on screen keeps what it shows until it is built again.
 *
 * Production builds have no dev server: `import.meta.hot` is undefined there and nothing is listened to.
 */
export const SAVED_MAPS_EVENT = 'xenoblight:saved-maps';

/** Takes up the saved-maps file as the server sent it. False = it could not be read (the data in use is kept). */
export function applySavedMaps(raw: unknown): boolean {
  const objects = replaceSavedMapObjects(raw);
  const entities = objects && replaceSavedEntities(raw);
  return objects && entities;
}

if (import.meta.hot) {
  import.meta.hot.on(SAVED_MAPS_EVENT, (data: unknown) => {
    if (applySavedMaps(data)) console.info('[maps] saved map data updated from the map editor: maps built from now on use it.');
  });
}
