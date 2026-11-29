import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { createEditorAuth, createEditorMiddleware } from './tools/map-editor/auth.mjs';
import { createSavedMapStore, SAVE_BODY_LIMIT, SAVED_MAPS_FORMAT, SAVED_MAPS_VERSION } from './tools/map-editor/savedMaps.mjs';

/** Map objects saved from the editor: a source file of the game (src/world/maps/SavedMapObjects.ts reads it). */
const SAVED_MAPS_FILE = 'src/world/maps/data/savedMapObjects.json';
/** Sent to every open page after a save (src/world/maps/SavedMapsLive.ts takes it up). */
const SAVED_MAPS_EVENT = 'xenoblight:saved-maps';

/**
 * Developer-only Map Object Editor at /map-editor/ (dev server only - `apply: 'serve'`; the production build has one
 * input, index.html, so the public game never contains the editor page or its code).
 *
 * Access is decided on the server: the password comes from the MAP_EDITOR_PASSWORD environment variable (.env.local,
 * not in Git - it has no VITE_ prefix, so it is never exposed to client code), the session lives in an HttpOnly
 * cookie, and the gate runs before every other handler: the editor page, its modules (src/world/editor/**) and its
 * API answer 401 without a session. See tools/map-editor/auth.mjs.
 *
 * "Save to project" in the editor writes SAVED_MAPS_FILE through that API (tools/map-editor/savedMaps.mjs). The
 * editor page already shows what it saved, so that one write does not reload the open pages (the editor would lose
 * its undo history); any other change to the file reloads them as usual. Instead, every open page is sent what the
 * file now holds (SAVED_MAPS_EVENT): an open game page plays the saved layout, NPC and portal placements the next
 * time it builds that map (a portal, a respawn, Load Game, New Game) - no browser reload needed.
 */
function mapEditorGate(password: string | undefined): Plugin {
  const page = (title: string, text: string): string =>
    `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#060608;color:#9a9aa3;font:14px/1.6 sans-serif;text-align:center"><div><b style="color:#9686b3;letter-spacing:3px">MAP OBJECT EDITOR</b><p>${text}</p></div>`;
  let ownWriteAt = 0;
  return {
    name: 'xenoblight-map-editor-gate',
    apply: 'serve',
    handleHotUpdate({ file }) {
      const ownSave = file.replace(/\\/g, '/').endsWith(SAVED_MAPS_FILE) && Date.now() - ownWriteAt < 3000;
      return ownSave ? [] : undefined;
    },
    configureServer(server) {
      const auth = createEditorAuth({ password });
      const savedMaps = createSavedMapStore({ file: fileURLToPath(new URL(`./${SAVED_MAPS_FILE}`, import.meta.url)), onWrite: (maps: Record<string, unknown>) => {
          ownWriteAt = Date.now();
          server.ws.send({ type: 'custom', event: SAVED_MAPS_EVENT, data: { format: SAVED_MAPS_FORMAT, version: SAVED_MAPS_VERSION, maps } });
        },
      });
      if (!auth.configured) server.config.logger.warn('[map-editor] MAP_EDITOR_PASSWORD is not set: /map-editor/ is closed (see .env.example).');
      server.middlewares.use(
        createEditorMiddleware({
          auth,
          savedMaps,
          saveBodyLimit: SAVE_BODY_LIMIT,
          loginHtml: readFileSync(new URL('./tools/map-editor/login.html', import.meta.url), 'utf8'),
          disabledHtml: page('Map Object Editor', 'The editor is closed: no password is set on the server.<br>Set MAP_EDITOR_PASSWORD in .env.local and restart the dev server.'),
        }),
      );
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [mapEditorGate(loadEnv(mode, process.cwd(), '').MAP_EDITOR_PASSWORD)],
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    // Phaser itself is ~1.2 MB minified; keep it in its own chunk and silence the size warning.
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          phaser: ['phaser'],
        },
      },
    },
  },
}));
