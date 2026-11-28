// Imports an environment image (a building, tree, rock, prop ... 32 x 32 up to 512 x 512 px, any aspect ratio) into
// the game's data-driven environment asset catalog - no engine change per asset:
//
//   public/<texture path>                          the PNG, byte-for-byte copy (no pixel changes, never resized)
//   src/world/objects/environmentAssets.json       its definition (EnvironmentAssetDef), added or replaced
//
// Usage:
//   node tools/import-environment-asset.mjs <image.png> [options]
//   node tools/import-environment-asset.mjs --check          validate the whole catalog against the files on disk
//
// Options:
//   --id <lower_snake_case>        default: the file name
//   --category <building|landmark|wall|tree|rock|prop|decoration>
//   --footprint <W>x<H>            tiles (default: a square as wide as the art's base)
//   --anchor <x>,<y>               ground anchor in SOURCE pixels (default: the footprint centre under the art)
//   --display <W>x<H>              size drawn at, world px (default: the source size - 1:1)
//   --mirror <flip|variant|none>   mirror compatibility (default flip)
//   --collision <footprint|none|mask:ROW/ROW/...>   e.g. mask:####/##..   ('#' solid, '.' open)
//   --variant <id>=<image.png>     a dedicated directional texture (described in the sidecar's `variants.<id>`)
//   --dir <folder under public/>   default assets/environment/forge
//   --sidecar <file.json>          any part of a definition (default: <image>.json next to the PNG, when present)
//   --dry-run                      print the definition, write nothing
//   --root <folder>                project root to write into (default: this repository; used by the tests)
//
// A sidecar is the hand-over format for generated art (PixelLab / Environment Forge exports): what it states wins over
// the measured defaults; the source dimensions always come from the PNG itself. See docs/environment-assets.md.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const REPO = path.resolve(import.meta.dirname, '..');
const CATALOG = 'src/world/objects/environmentAssets.json';

function fail(message) {
  console.error(`import-environment-asset: ${message}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------------------------

const args = process.argv.slice(2);
const flags = {};
const variants = [];
const files = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--dry-run' || a === '--check') flags[a.slice(2)] = true;
  else if (a === '--variant') variants.push(args[++i]);
  else if (a.startsWith('--')) flags[a.slice(2)] = args[++i];
  else files.push(a);
}
const root = path.resolve(flags.root ?? REPO);

/** The game's own definition code (validation, defaults), bundled on the fly - one source of truth with the engine. */
async function loadImporter() {
  const outDir = path.join(REPO, 'node_modules', '.cache', 'xenoblight-tools');
  fs.mkdirSync(outDir, { recursive: true });
  const outfile = path.join(outDir, `environment-import.${process.pid}.mjs`);
  await build({
    entryPoints: [path.join(REPO, 'src/world/objects/EnvironmentImport.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    external: ['phaser'],
    define: { 'import.meta.env.DEV': 'false' },
    logLevel: 'warning',
  });
  try {
    return await import(pathToFileURL(outfile).href);
  } finally {
    fs.rmSync(outfile, { force: true });
  }
}

// ---------------------------------------------------------------------------------------------
// PNG: size from the header; opaque bounds for 8-bit RGBA, non-interlaced files
// ---------------------------------------------------------------------------------------------

function readImage(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 24 || buf.toString('latin1', 1, 4) !== 'PNG') fail(`${file} is not a PNG`);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      bitDepth = body[8];
      colorType = body[9];
      interlace = body[12];
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const image = { fileName: path.basename(file), width, height };
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) return image; // measured from the header only
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const prev = new Uint8Array(stride);
  const line = new Uint8Array(stride);
  let left = width;
  let right = 0;
  let top = height;
  let bottom = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? line[i - 4] : 0;
      const b = prev[i];
      const c = i >= 4 ? prev[i - 4] : 0;
      let v = src[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = v & 0xff;
    }
    for (let x = 0; x < width; x++) {
      if (line[x * 4 + 3] === 0) continue;
      if (x < left) left = x;
      if (x + 1 > right) right = x + 1;
      if (y < top) top = y;
      bottom = y + 1;
    }
    prev.set(line);
  }
  if (right > left) image.opaque = { left, top, right, bottom };
  return image;
}

// ---------------------------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------------------------

function readCatalog() {
  const file = path.join(root, CATALOG);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { version: 1, assets: [] };
}

function writeCatalog(catalog) {
  const file = path.join(root, CATALOG);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(catalog, null, 2)}\n`);
}

const pair = (text, separator, what) => {
  const parts = String(text).split(separator).map(Number);
  if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n))) fail(`${what} must look like 3${separator}2`);
  return parts;
};

const importer = await loadImporter();

if (flags.check) {
  const catalog = readCatalog();
  let bad = 0;
  for (const def of catalog.assets) {
    const problems = importer.environmentAssetProblems(def);
    for (const t of importer.definitionTextures(def)) {
      const file = path.join(root, 'public', t.path);
      if (!fs.existsSync(file)) problems.push(`${t.variant}: public/${t.path} is missing`);
      else {
        const img = readImage(file);
        if (img.width !== t.width || img.height !== t.height) problems.push(`${t.variant}: public/${t.path} is ${img.width} x ${img.height}, the definition says ${t.width} x ${t.height}`);
      }
    }
    if (problems.length) bad++;
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${def.id}${problems.length ? `\n     ${problems.join('\n     ')}` : ''}`);
  }
  console.log(`${catalog.assets.length} environment asset(s), ${bad} with problems.`);
  process.exit(bad ? 1 : 0);
}

if (files.length !== 1) fail('give exactly one image (see the usage notes at the top of this file)');
const source = path.resolve(files[0]);
if (!fs.existsSync(source)) fail(`${source} does not exist`);
const image = readImage(source);

const sidecarFile = flags.sidecar ? path.resolve(flags.sidecar) : source.replace(/\.png$/i, '.json');
const sidecar = fs.existsSync(sidecarFile) ? JSON.parse(fs.readFileSync(sidecarFile, 'utf8')) : undefined;
if (flags.sidecar && !sidecar) fail(`${sidecarFile} does not exist`);

const options = { id: flags.id, category: flags.category, mirror: flags.mirror, directory: flags.dir, sidecar };
if (flags.footprint) {
  const [w, h] = pair(flags.footprint, 'x', '--footprint');
  options.footprint = { w, h };
}
if (flags.anchor) {
  const [x, y] = pair(flags.anchor, ',', '--anchor');
  options.anchor = { x, y };
}
if (flags.display) {
  const [width, height] = pair(flags.display, 'x', '--display');
  options.display = { width, height };
}
if (flags.collision) options.collision = flags.collision.startsWith('mask:') ? { mask: flags.collision.slice(5).split('/') } : flags.collision;

// dedicated directional textures: the sidecar describes each (`variants.<id>`), the file gives its real size
const variantSources = [];
for (const entry of variants) {
  const [id, file] = String(entry).split('=');
  if (!id || !file || !fs.existsSync(path.resolve(file))) fail(`--variant must be <id>=<existing image.png> (got ${entry})`);
  const img = readImage(path.resolve(file));
  const described = sidecar?.variants?.[id];
  if (!described?.anchor) fail(`variant "${id}" needs an entry with an anchor under "variants" in the sidecar`);
  const directory = (flags.dir ?? importer.DEFAULT_IMPORT_DIRECTORY).replace(/^\/+|\/+$/g, '');
  described.texture = { path: described.texture?.path ?? `${directory}/${img.fileName}`, width: img.width, height: img.height };
  variantSources.push({ id, source: path.resolve(file), path: described.texture.path });
}

const { def, problems, notes } = importer.importDefinition(image, options);
for (const note of notes) console.log(`note: ${note}`);
if (problems.length) fail(`"${def.id}" cannot be imported:\n  - ${problems.join('\n  - ')}`);

if (flags['dry-run']) {
  console.log(JSON.stringify(def, null, 2));
  process.exit(0);
}

for (const copy of [{ source, path: def.texture.path }, ...variantSources]) {
  const target = path.join(root, 'public', copy.path);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(copy.source, target); // byte for byte: pixels and alpha exactly as delivered
  console.log(`copied  public/${copy.path}`);
}
writeCatalog(importer.upsertCatalog(readCatalog(), def));
console.log(`catalog ${CATALOG}: "${def.id}" (${def.category}, ${image.width} x ${image.height} px, footprint ${def.footprint.w} x ${def.footprint.h})`);
console.log('Place it with the map object editor (F4 in a dev build) or as { type: "' + def.id + '", col, row } in a map\'s objects.');
