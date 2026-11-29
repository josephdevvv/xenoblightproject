// Compares the game's CURRENT implemented values with the snapshot a book version was written from, and prints
// every difference (path, value in the book's snapshot, value in the game now). It only reports: it never edits the
// book, so values edited by hand in the Markdown / DOCX are never overwritten.
//
// Usage: node compare-values.mjs [snapshot.json] [--out report.md]
//   default snapshot: the newest data/snapshots/implemented-values_v<version>.json
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const snapDir = path.resolve(here, '..', 'data', 'snapshots');
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outFile = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : null;
const positional = args.filter((a, i) => !a.startsWith('--') && (outIdx < 0 || i !== outIdx + 1));
const versionOf = (f) => f.match(/_v([\d.]+)\.json$/)?.[1] ?? '0';
const snapFile = positional[0]
  ? path.resolve(positional[0])
  : path.join(snapDir, fs.readdirSync(snapDir).filter((f) => /^implemented-values_v[\d.]+\.json$/.test(f)).sort((a, b) => versionOf(a).localeCompare(versionOf(b), undefined, { numeric: true })).at(-1));

const nowFile = path.join(os.tmpdir(), `xb-values-now-${process.pid}.json`);
execFileSync(process.execPath, [path.join(here, 'extract-gamedata.mjs'), nowFile], { stdio: 'ignore' });
const before = JSON.parse(fs.readFileSync(snapFile, 'utf8'));
const now = JSON.parse(fs.readFileSync(nowFile, 'utf8'));
fs.rmSync(nowFile, { force: true });

// Only player-facing names from the dictionaries matter to the book (dialogue wording and tutorial texts do not).
const I18N_KEEP = ['skills', 'items', 'classes', 'appearance'];
// Left out (not design values): map object counts, which follow every Map Editor save, and `art` (sprite sheet
// layout, anchors, crops) - a new or replaced picture is reviewed through assets/ instead.
const trim = (v) => {
  if (v?.maps) v = { ...v, maps: v.maps.map(({ objects, structures, objectTypes, ...m }) => m) };
  if (v?.art) v = (({ art, ...rest }) => rest)(v);
  if (!v?.i18n) return v;
  const pick = (dict) => Object.fromEntries([...I18N_KEEP.map((k) => [k, dict[k]]), ['passiveNodes', dict.passive?.nodes]]);
  return { ...v, i18n: { th: pick(v.i18n.th), en: pick(v.i18n.en) } };
};

const changes = [];
const show = (v) => (v === undefined ? '(none)' : typeof v === 'object' ? JSON.stringify(v).slice(0, 160) : String(v));
function diff(a, b, p) {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  const objA = a && typeof a === 'object';
  const objB = b && typeof b === 'object';
  if (objA && objB && Array.isArray(a) === Array.isArray(b)) {
    // arrays of records with an id are matched by id, so a new item / node shows as one addition
    const byId = (arr) => (Array.isArray(arr) && arr.every((x) => x && typeof x === 'object' && 'id' in x) ? new Map(arr.map((x) => [x.id, x])) : null);
    const ma = byId(a);
    const mb = byId(b);
    if (ma && mb) {
      for (const id of new Set([...ma.keys(), ...mb.keys()])) diff(ma.get(id), mb.get(id), `${p}[${id}]`);
      return;
    }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], p ? `${p}.${k}` : k);
    return;
  }
  changes.push({ path: p, kind: a === undefined ? 'added' : b === undefined ? 'removed' : 'changed', before: show(a), now: show(b) });
}
diff(trim(before), trim(now), '');

const lines = [
  `# Implemented values: changes since ${path.basename(snapFile)}`,
  '',
  `Compared on ${new Date().toISOString().slice(0, 10)}. ${changes.length} difference(s). Review each one before it goes into the book;`,
  'values that were edited by hand in the book stay as they are unless the change is requested.',
  '',
];
if (changes.length) {
  lines.push('| Path | Change | In the book snapshot | In the game now |', '| --- | --- | --- | --- |');
  for (const c of changes) lines.push(`| ${c.path} | ${c.kind} | ${c.before.replace(/\|/g, '\\|')} | ${c.now.replace(/\|/g, '\\|')} |`);
}
const report = lines.join('\n') + '\n';
if (outFile) fs.writeFileSync(outFile, report);
process.stdout.write(report);
