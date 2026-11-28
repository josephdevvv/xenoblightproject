// Downloads finished PixelLab images listed in jobs.tsv into raw/<name>.png (skips files already there).
// node fetch.mjs [name ...]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const rows = fs.readFileSync(new URL('./jobs.tsv', import.meta.url), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t'));
const want = process.argv.slice(2);
for (const [name, job] of rows) {
  if (want.length && !want.includes(name)) continue;
  const out = new URL(`./raw/${name}.png`, import.meta.url);
  if (fs.existsSync(out)) continue;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      execFileSync('curl', ['-fsSL', '-o', fs.realpathSync(new URL('./raw/', import.meta.url)) + `/${name}.png`, `https://api.pixellab.ai/mcp/images/${job}/download`], { stdio: 'pipe' });
      console.log(`fetched ${name}`);
      break;
    } catch (e) {
      if (attempt === 3) console.log(`not ready / failed: ${name} (${String(e.stderr ?? e.message).trim().slice(0, 80)})`);
    }
  }
}
