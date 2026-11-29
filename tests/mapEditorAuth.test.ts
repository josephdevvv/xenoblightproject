import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
// @ts-expect-error - plain JS module shared with the dev server (vite.config.ts)
import { createEditorAuth, createEditorMiddleware, isEditorPath, readCookie, requestPath, SESSION_COOKIE } from '../tools/map-editor/auth.mjs';

// A password made up for these tests - the real one exists only in .env.local, which is never in Git.
const SECRET = 'test-only-passphrase-91';
const LOGIN_HTML = fs.readFileSync('tools/map-editor/login.html', 'utf8');

interface Reply {
  status: number;
  headers: Record<string, string>;
  body: string;
  passed: boolean;
}

/** One request through the gate: what it answered, or that it let the request through to the next handler. */
async function request(gate: (req: unknown, res: unknown, next: () => void) => Promise<void>, method: string, url: string, options: { cookie?: string; body?: unknown } = {}): Promise<Reply> {
  const req = Object.assign(Readable.from(options.body === undefined ? [] : [Buffer.from(typeof options.body === 'string' ? options.body : JSON.stringify(options.body))]), {
    method,
    url,
    headers: options.cookie ? { cookie: options.cookie } : {},
    socket: { remoteAddress: '127.0.0.1' },
  });
  const reply: Reply = { status: 200, headers: {}, body: '', passed: false };
  await new Promise<void>((resolve) => {
    const res = {
      set statusCode(v: number) {
        reply.status = v;
      },
      setHeader(name: string, value: string) {
        reply.headers[name.toLowerCase()] = String(value);
      },
      end(body?: string) {
        reply.body = body ?? '';
        resolve();
      },
    };
    void gate(req, res, () => {
      reply.passed = true;
      resolve();
    });
  });
  return reply;
}

const gateFor = (password: string | undefined) => {
  const auth = createEditorAuth({ password });
  return { auth, gate: createEditorMiddleware({ auth, loginHtml: LOGIN_HTML, disabledHtml: '<p>closed</p>' }) };
};

test('editor password: checked on the server only - right, wrong, lock-out after repeated failures, expiry, logout', () => {
  let clock = 1_000_000;
  const auth = createEditorAuth({ password: SECRET, now: () => clock, sessionMs: 60_000, maxFailures: 3, lockMs: 30_000 });
  assert.equal(auth.configured, true);
  assert.deepEqual(auth.login('nope'), { ok: false, reason: 'wrong' });
  assert.deepEqual(auth.login(''), { ok: false, reason: 'wrong' });
  assert.deepEqual(auth.login(undefined), { ok: false, reason: 'locked', retryAfterMs: 30_000 }, 'the third wrong try locks this client out');
  // locked: even the right password is refused, for this client only
  assert.equal(auth.login(SECRET).reason, 'locked');
  assert.equal(auth.login(SECRET, 'another-client').ok, true);
  clock += 30_001;
  const session = auth.login(SECRET);
  assert.equal(session.ok, true);
  assert.match(session.token, /^[0-9a-f]{64}$/, 'a random 256-bit token');
  assert.notEqual(session.token, auth.login(SECRET).token, 'every login gets its own token');
  assert.ok(auth.isValid(session.token));
  assert.ok(!auth.isValid('0'.repeat(64)) && !auth.isValid(undefined) && !auth.isValid(SECRET), 'a made-up token is nothing');
  // near misses are wrong: prefix, different case, trailing space
  for (const guess of [SECRET.slice(0, -1), SECRET.toUpperCase(), `${SECRET} `, `${SECRET}${SECRET}`]) assert.equal(auth.login(guess, guess).ok, false, guess.length + ' chars');
  auth.logout(session.token);
  assert.ok(!auth.isValid(session.token), 'logged out');
  const short = auth.login(SECRET).token;
  clock += 60_001;
  assert.ok(!auth.isValid(short), 'expired');

  // no password on the server: the editor is closed to everyone, whatever is typed
  for (const none of [undefined, '']) {
    const closed = createEditorAuth({ password: none });
    assert.equal(closed.configured, false);
    assert.deepEqual(closed.login(''), { ok: false, reason: 'not_configured' });
    assert.deepEqual(closed.login('undefined'), { ok: false, reason: 'not_configured' });
  }
});

test('guarded paths: the editor page, its API and every address of its modules - nothing of the game', () => {
  for (const p of ['/map-editor', '/map-editor/', '/map-editor/index.html', '/map-editor/api/anything', '/MAP-EDITOR/', '/src/world/editor/MapObjectEditor.ts', '/src/world/editor/standalone.ts?t=123', '/@fs/C:/Users/x/Xenoblight%20Project/src/world/editor/EditorFixtures.ts', '/SRC/World/Editor/ObjectEditorModel.ts', '/%73rc/world/editor/standalone.ts', '/src/world/editor/']) {
    assert.equal(isEditorPath(requestPath(p)), true, p);
  }
  for (const p of ['/', '/index.html', '/src/main.ts', '/src/scenes/GameScene.ts', '/src/world/MapLayout.ts', '/src/world/objects/EnvironmentAssets.ts', '/assets/environment/dawnkeep_v2/dk2_keep.png', '/icons/XENOBLIGHT_512x512.png', '/@vite/client', '/map-editorial', '/src/world/editor.ts']) {
    assert.equal(isEditorPath(requestPath(p)), false, p);
  }
  assert.equal(requestPath('/%E0%A4%A'), null, 'an undecodable path is refused');
  assert.equal(readCookie(`a=1; ${SESSION_COOKIE}=abc; b=2`, SESSION_COOKIE), 'abc');
  assert.equal(readCookie(undefined, SESSION_COOKIE), undefined);
});

test('the gate: without a session the editor page is the login screen and its modules / API answer 401; the game passes untouched', async () => {
  const { gate } = gateFor(SECRET);
  // the game and its files are never touched by the gate
  for (const url of ['/', '/index.html', '/src/main.ts', '/src/scenes/GameScene.ts', '/assets/environment/dawnkeep_v2/dk2_keep.png', '/?mobile=1']) {
    assert.equal((await request(gate, 'GET', url)).passed, true, url);
  }
  // the editor page: the login screen, nothing of the editor
  for (const url of ['/map-editor/', '/map-editor', '/map-editor/index.html', '/map-editor/?map=dawnkeep']) {
    const page = await request(gate, 'GET', url);
    assert.deepEqual([page.passed, page.status], [false, 401], url);
    assert.match(page.headers['content-type'], /text\/html/);
    assert.equal(page.body, LOGIN_HTML);
    assert.equal(page.headers['cache-control'], 'no-store');
  }
  // editor modules and API: refused
  for (const url of ['/src/world/editor/MapObjectEditor.ts', '/src/world/editor/standalone.ts', '/src/world/editor/EditorFixtures.ts?import', '/@fs/C:/repo/src/world/editor/ObjectEditorModel.ts', '/map-editor/anything.js', '/map-editor/api/save', '/map-editor/api/logout']) {
    const r = await request(gate, 'GET', url);
    assert.deepEqual([r.passed, r.status], [false, 401], url);
    assert.ok(!r.body.includes('MapObjectEditor'), url);
  }
  // a forged or stale cookie is no session
  for (const cookie of [`${SESSION_COOKIE}=${'a'.repeat(64)}`, `${SESSION_COOKIE}=`, `${SESSION_COOKIE}=true`, 'other=1']) {
    assert.equal((await request(gate, 'GET', '/src/world/editor/MapObjectEditor.ts', { cookie })).status, 401, cookie);
  }
  assert.deepEqual(JSON.parse((await request(gate, 'GET', '/map-editor/api/session')).body), { authenticated: false, configured: true });
});

test('login, session and logout through the gate: an HttpOnly cookie opens the page, its modules and nothing else changes for the game', async () => {
  const { gate, auth } = gateFor(SECRET);
  const wrong = await request(gate, 'POST', '/map-editor/api/login', { body: { password: 'guess' } });
  assert.deepEqual([wrong.status, JSON.parse(wrong.body)], [401, { error: 'wrong_password' }]);
  assert.equal(wrong.headers['set-cookie'], undefined);
  assert.equal((await request(gate, 'POST', '/map-editor/api/login', { body: 'not json' })).status, 400);
  assert.equal((await request(gate, 'POST', '/map-editor/api/login', { body: {} })).status, 401);
  assert.equal((await request(gate, 'GET', '/map-editor/api/login')).status, 401, 'login is a POST');

  const ok = await request(gate, 'POST', '/map-editor/api/login', { body: { password: SECRET } });
  assert.deepEqual([ok.status, JSON.parse(ok.body)], [200, { authenticated: true }]);
  const setCookie = ok.headers['set-cookie'];
  assert.match(setCookie, new RegExp(`^${SESSION_COOKIE}=[0-9a-f]{64}; Path=/; HttpOnly; SameSite=Strict$`), 'script cannot read it; never sent cross-site');
  const cookie = setCookie.split(';')[0];
  assert.equal(auth.sessionCount, 1);

  // with the session: the page and the editor's modules are handed on to the dev server
  for (const url of ['/map-editor/', '/map-editor/index.html', '/src/world/editor/standalone.ts', '/src/world/editor/MapObjectEditor.ts']) {
    assert.equal((await request(gate, 'GET', url, { cookie })).passed, true, url);
  }
  const redirect = await request(gate, 'GET', '/map-editor', { cookie });
  assert.deepEqual([redirect.status, redirect.headers.location], [302, '/map-editor/']);
  assert.deepEqual(JSON.parse((await request(gate, 'GET', '/map-editor/api/session', { cookie })).body), { authenticated: true, configured: true });
  assert.equal((await request(gate, 'GET', '/map-editor/api/unknown', { cookie })).status, 404);
  assert.equal((await request(gate, 'GET', '/', { cookie })).passed, true, 'the game is the same with or without a session');

  // logout: the cookie is cleared and the server forgets the session - the old cookie opens nothing
  const out = await request(gate, 'POST', '/map-editor/api/logout', { cookie });
  assert.equal(out.status, 200);
  assert.match(out.headers['set-cookie'], new RegExp(`^${SESSION_COOKIE}=; .*Max-Age=0`));
  assert.equal(auth.sessionCount, 0);
  assert.equal((await request(gate, 'GET', '/map-editor/', { cookie })).status, 401);
  assert.equal((await request(gate, 'GET', '/src/world/editor/MapObjectEditor.ts', { cookie })).status, 401);

  // repeated wrong passwords lock the client out (429 + Retry-After)
  const locked = gateFor(SECRET).gate;
  let last: Reply | undefined;
  for (let i = 0; i < 5; i++) last = await request(locked, 'POST', '/map-editor/api/login', { body: { password: `guess ${i}` } });
  assert.deepEqual([last!.status, last!.headers['retry-after']], [429, '30']);
  assert.equal((await request(locked, 'POST', '/map-editor/api/login', { body: { password: SECRET } })).status, 429);

  // no password configured on the server: closed
  const closed = gateFor(undefined).gate;
  assert.deepEqual([(await request(closed, 'GET', '/map-editor/')).status, (await request(closed, 'GET', '/map-editor/')).body], [503, '<p>closed</p>']);
  assert.equal((await request(closed, 'POST', '/map-editor/api/login', { body: { password: '' } })).status, 503);
  assert.equal((await request(closed, 'GET', '/src/world/editor/MapObjectEditor.ts')).status, 401);
});

test('no secret in the frontend or in Git: the password is a server-side environment variable', () => {
  const read = (file: string): string => fs.readFileSync(file, 'utf8');
  const config = read('vite.config.ts');
  assert.match(config, /loadEnv\(mode, process\.cwd\(\), ''\)\.MAP_EDITOR_PASSWORD/, 'read from the environment by the server');
  assert.ok(!/VITE_[A-Z_]*PASSWORD/.test(config), 'never a VITE_ variable (those are sent to the browser)');
  assert.match(config, /apply: 'serve'/, 'the gate and the editor exist on the dev server only');
  assert.match(read('.gitignore'), /^\.env\.local$/m);
  assert.match(read('.env.example'), /^MAP_EDITOR_PASSWORD=$/m, 'the example holds no value');
  assert.notEqual(spawnSync('git', ['ls-files', '--error-unmatch', '.env.local'], { stdio: 'ignore' }).status, 0, '.env.local is not tracked');
  // the login screen is plain HTML: no editor code, no password, a POST to the server
  assert.ok(!/world\/editor|standalone|MapObjectEditor|<script[^>]+src=/.test(LOGIN_HTML));
  assert.match(LOGIN_HTML, /fetch\('\/map-editor\/api\/login'/);
  assert.match(LOGIN_HTML, /type="password"/);

  // whatever the real password is, it appears in no file that is served, built or committed
  const local = fs.existsSync('.env.local') ? /^MAP_EDITOR_PASSWORD=(.+)$/m.exec(read('.env.local'))?.[1]?.trim() : undefined;
  const secrets = [SECRET, ...(local ? [local] : [])];
  const scan = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? scan(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const files = [...scan('src'), ...scan('tools'), ...scan('map-editor'), ...scan('docs'), ...scan('tests'), 'vite.config.ts', 'index.html', 'package.json', '.env.example', 'PROJECT_STATUS.md', 'README.md'].filter((f) => /\.(ts|mjs|js|json|html|md|example)$/.test(f));
  for (const file of files) {
    const text = read(file);
    for (const secret of secrets) {
      if (secret === SECRET && file.endsWith('mapEditorAuth.test.ts')) continue; // this file's own made-up one
      assert.ok(!text.includes(secret), `${file} holds a password`);
    }
  }
});

test('the game holds no editor: no shortcut, no URL flag, no import - the editor attaches from its own page', () => {
  const read = (file: string): string => fs.readFileSync(file, 'utf8');
  const scene = read('src/scenes/GameScene.ts');
  assert.ok(!/objectEditor|MapObjectEditor|map-?editor|KeyCodes\.F4|object-editor/i.test(scene), 'GameScene knows nothing of the editor');
  // nothing outside the editor folder imports it (so the production build, whose only input is index.html, has none of it)
  const scan = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? scan(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const file of scan('src').filter((f) => f.endsWith('.ts') && !f.replace(/\\/g, '/').includes('/world/editor/'))) {
    assert.ok(!/world\/editor|\.\/editor\/|MapObjectEditor|EditorFixtures|ObjectEditorModel/.test(read(file)), `${file} references the editor`);
  }
  assert.ok(!/map-editor|world\/editor/.test(read('index.html')), 'the game page does not link the editor');
  assert.ok(!/input:|map-editor\/index\.html/.test(read('vite.config.ts').split('build:')[1]), 'the build has no second page');
  // the editor's own page: the game's entry + the editor, attached to the running scene from outside
  assert.match(read('map-editor/index.html'), /<script type="module" src="\/src\/world\/editor\/standalone\.ts"><\/script>/);
  const standalone = read('src/world/editor/standalone.ts');
  assert.match(standalone, /import '\.\.\/\.\.\/main';/, 'the same game boot as the game page');
  assert.match(standalone, /scene\.input\.off\(Phaser\.Input\.Events\.POINTER_DOWN, scene\.onPointerDown, scene\);/);
  assert.match(standalone, /fetch\(`\$\{API\}logout`, \{ method: 'POST'/, 'a Logout button');
  // ... which relies on these members of the game scene staying as they are
  assert.match(scene, /this\.input\.on\(Phaser\.Input\.Events\.POINTER_DOWN, this\.onPointerDown, this\);/);
  assert.match(scene, /private onPointerDown\(pointer: Phaser\.Input\.Pointer\): void \{/);
  for (const member of [/^  private ready = /m, /^  map!: IsometricMap;/m, /^  private mapId = /m, /^  player!: PlayerController;/m]) assert.match(scene, member);
});
