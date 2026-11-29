// Server-side gate of the Map Object Editor (/map-editor/), used by the Vite dev server (vite.config.ts) only: the
// editor is never part of the public game build.
//
//   password   read by the server from the MAP_EDITOR_PASSWORD environment variable (.env.local, never committed) and
//              kept as a digest; the browser never receives it and no frontend file contains it
//   login      POST /map-editor/api/login { password } - compared in constant time; a few wrong tries lock that client
//              out for a short while
//   session    a random token in an HttpOnly, SameSite=Strict cookie, remembered by the server until logout, expiry or
//              a server restart
//   guarded    the editor page, every editor module the dev server would serve (src/world/editor/**) and the editor
//              API - all refused with 401 without a valid session
//   project    POST /map-editor/api/save-map (a map objects document) and POST /map-editor/api/discard-map
//              { mapId } write the project's saved-maps file (savedMaps.mjs) - for a session only
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const EDITOR_ROUTE = '/map-editor/';
export const EDITOR_API = '/map-editor/api/';
export const SESSION_COOKIE = 'xb_map_editor';
/** Source folders that hold editor code: the dev server serves modules by path, so they are gated too. */
export const EDITOR_SOURCE_DIRS = ['/src/world/editor/'];

const digest = (text) => createHash('sha256').update(String(text), 'utf8').digest();

/**
 * Sessions and password checks. `password` empty / undefined = the editor is not configured: nobody can log in.
 * `now` is injectable for tests.
 */
export function createEditorAuth({ password, now = () => Date.now(), sessionMs = 8 * 60 * 60 * 1000, maxFailures = 5, lockMs = 30_000 } = {}) {
  const configured = typeof password === 'string' && password.length > 0;
  const expected = configured ? digest(password) : null;
  const sessions = new Map(); // token -> expiry
  const failures = new Map(); // client -> { count, lockedUntil }

  return {
    configured,
    /** { ok: true, token } or { ok: false, reason: 'not_configured' | 'locked' | 'wrong', retryAfterMs? }. */
    login(candidate, client = 'local') {
      if (!expected) return { ok: false, reason: 'not_configured' };
      const state = failures.get(client) ?? { count: 0, lockedUntil: 0 };
      if (state.lockedUntil > now()) return { ok: false, reason: 'locked', retryAfterMs: state.lockedUntil - now() };
      const right = typeof candidate === 'string' && timingSafeEqual(digest(candidate), expected);
      if (!right) {
        state.count += 1;
        if (state.count >= maxFailures) {
          state.count = 0;
          state.lockedUntil = now() + lockMs;
        }
        failures.set(client, state);
        return state.lockedUntil > now() ? { ok: false, reason: 'locked', retryAfterMs: lockMs } : { ok: false, reason: 'wrong' };
      }
      failures.delete(client);
      const token = randomBytes(32).toString('hex');
      sessions.set(token, now() + sessionMs);
      return { ok: true, token };
    },
    isValid(token) {
      const expiry = typeof token === 'string' ? sessions.get(token) : undefined;
      if (expiry === undefined) return false;
      if (expiry <= now()) {
        sessions.delete(token);
        return false;
      }
      return true;
    },
    logout(token) {
      sessions.delete(token);
    },
    get sessionCount() {
      return sessions.size;
    },
  };
}

/** The request path, decoded, without query - or null when it cannot be decoded (refused). */
export function requestPath(url) {
  try {
    return decodeURIComponent(new URL(url ?? '/', 'http://localhost').pathname).replace(/\\/g, '/');
  } catch {
    return null;
  }
}

/** Is this path part of the editor (page, assets under /map-editor/, API, or editor source modules however addressed)? */
export function isEditorPath(pathname) {
  const p = pathname.toLowerCase();
  if (p === '/map-editor' || p.startsWith(EDITOR_ROUTE)) return true;
  // modules: /src/world/editor/x.ts, /@fs/C:/.../src/world/editor/x.ts, /@id/... - any address that names the folder
  return EDITOR_SOURCE_DIRS.some((dir) => p.includes(dir));
}

export function readCookie(header, name) {
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

const sessionCookie = (token) => `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict`;
const clearedCookie = `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;

function send(res, status, body, type = 'application/json; charset=utf-8', headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy?.();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * Connect-style middleware: everything that is not the editor passes straight through; the editor is served by the
 * next handler (Vite) only to a request carrying a valid session.
 */
export function createEditorMiddleware({ auth, loginHtml, disabledHtml, savedMaps = null, saveBodyLimit = 4 * 1024 * 1024 }) {
  return async function mapEditorGate(req, res, next) {
    const path = requestPath(req.url);
    if (path === null) return send(res, 400, { error: 'bad request' });
    if (!isEditorPath(path)) return next();

    const token = readCookie(req.headers?.cookie, SESSION_COOKIE);
    const authed = auth.isValid(token);
    const method = (req.method ?? 'GET').toUpperCase();

    if (path.toLowerCase().startsWith(EDITOR_API)) {
      const action = path.slice(EDITOR_API.length);
      if (action === 'session' && method === 'GET') return send(res, 200, { authenticated: authed, configured: auth.configured });
      if (action === 'login' && method === 'POST') {
        let candidate;
        try {
          candidate = JSON.parse(await readBody(req))?.password;
        } catch {
          return send(res, 400, { error: 'bad request' });
        }
        const result = auth.login(candidate, req.socket?.remoteAddress ?? 'local');
        if (result.ok) return send(res, 200, { authenticated: true }, undefined, { 'Set-Cookie': sessionCookie(result.token) });
        if (result.reason === 'not_configured') return send(res, 503, { error: 'not_configured' });
        if (result.reason === 'locked') return send(res, 429, { error: 'locked', retryAfterSeconds: Math.ceil(result.retryAfterMs / 1000) }, undefined, { 'Retry-After': String(Math.ceil(result.retryAfterMs / 1000)) });
        return send(res, 401, { error: 'wrong_password' });
      }
      if (action === 'logout' && method === 'POST') {
        auth.logout(token);
        return send(res, 200, { authenticated: false }, undefined, { 'Set-Cookie': clearedCookie });
      }
      // the project's saved maps: written for a session only (without one these fall through to the 401 below)
      if (authed && savedMaps && method === 'POST' && (action === 'save-map' || action === 'discard-map')) {
        let body;
        try {
          body = JSON.parse(await readBody(req, saveBodyLimit));
        } catch {
          return send(res, 400, { error: 'bad request' });
        }
        const result = action === 'save-map' ? savedMaps.save(body) : savedMaps.discard(body?.mapId);
        return send(res, result.ok ? 200 : 400, result);
      }
      // any other editor API: only for a session, and there is none to serve
      return send(res, authed ? 404 : 401, { error: authed ? 'not_found' : 'unauthorized' });
    }

    if (authed) {
      if (path.toLowerCase() === '/map-editor') {
        res.statusCode = 302;
        res.setHeader('Location', EDITOR_ROUTE);
        return res.end();
      }
      res.setHeader('Cache-Control', 'no-store');
      return next();
    }

    // no session: the page route answers with the login screen (nothing of the editor), everything else with 401
    const lower = path.toLowerCase();
    const isPage = lower === '/map-editor' || lower === EDITOR_ROUTE || lower === `${EDITOR_ROUTE}index.html`;
    if (isPage && (method === 'GET' || method === 'HEAD')) return send(res, auth.configured ? 401 : 503, auth.configured ? loginHtml : disabledHtml, 'text/html; charset=utf-8');
    return send(res, 401, { error: 'unauthorized' });
  };
}
