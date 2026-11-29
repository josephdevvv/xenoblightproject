// Usage: node docs/game-design/build/extract-gamedata.mjs [out.json]
// Bundles extract-gamedata.ts with the game's own esbuild and writes the implemented values (default:
// docs/game-design/data/implemented-values.json). Reads the game only; changes nothing in it.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const out = path.resolve(process.argv[2] ?? path.join(here, '..', 'data', 'implemented-values.json'));
const bundle = path.join(os.tmpdir(), `xb-extract-${process.pid}.cjs`);
await build({
  entryPoints: [path.join(here, 'extract-gamedata.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: bundle,
  define: { 'import.meta.env': '{"DEV":false,"PROD":true,"BASE_URL":"/"}' },
  loader: { '.png': 'empty' },
  logLevel: 'error',
});
fs.mkdirSync(path.dirname(out), { recursive: true });
execFileSync(process.execPath, [bundle, out], { stdio: 'inherit' });
fs.rmSync(bundle, { force: true });
console.log(`implemented values -> ${path.relative(process.cwd(), out)}`);
