# Xenoblight Game Design Book

The illustrated design book of the game (Thai text, English game terms), built from the game's own data and art.
Documentation only: nothing here is used by the game build.

| File / folder | What it is |
| --- | --- |
| `Xenoblight_Game_Design_Book_v1.0.md` | **The editable master** of v1.0 (text, tables, image references). |
| `Xenoblight_Game_Design_Book_v1.0.docx` | Word version built from the Markdown (real text and tables, replaceable images, TOC). |
| `Xenoblight_Game_Design_Book_v1.0.pdf` | Print version (A4 portrait), exported from the DOCX by Word. |
| `assets/` | Source images at original pixel size: `characters/`, `monsters/`, `npcs/`, `items/`, `skills/`, `passives/`, `vfx/`, `environment/`, `maps/` (map screenshots), `screens/` (UI screenshots), `ui/` (logo). Replace a file and rebuild to change a picture. |
| `data/implemented-values.json` | The values extracted from the game code (latest extraction). |
| `data/snapshots/implemented-values_v1.0.json` | Frozen copy of the values v1.0 was written from. Never edit or delete a snapshot. |
| `build/` | The build pipeline (see below). `node_modules/` and `.cache/` there are ignored by git. |

## Status labels

`[Implemented]` in the game · `[Proposed]` in the game but a provisional value · `[Planned]` intended, not in the game ·
`[ยังไม่ได้กำหนด]` no design decision yet. The builder turns them into coloured badges.

## Building

Needs Node 20+, Microsoft Word (Windows) and the Leelawadee UI font (part of Windows).

```powershell
cd docs/game-design/build
npm install                 # once: installs docx (local to this folder)
node build-docx.mjs         # newest book Markdown -> DOCX
powershell -NoProfile -ExecutionPolicy Bypass -File export-pdf.ps1   # Word: update TOC + page numbers, save DOCX, export PDF
```

Checking the print layout: `render-pages.ps1 <book.pdf> <outDir>` writes every page as PNG.

Other scripts: `extract-gamedata.mjs` (game values -> `data/implemented-values.json`), `collect-assets.mjs` (game art ->
`assets/`, 1x), `capture-server.mjs` (receives map screenshots, see below), `compare-values.mjs` (see below).

### Markdown rules the builder understands

- `#` chapter (new page, numbered "บทที่ N"; `{#id .front}` = an unnumbered front section), `##` / `###` sections.
- Pipe tables (header row + `| --- |` row). Cells may hold images and `{swatch=#rrggbb}` (colour cell).
- Images: `![caption](assets/...png){scale=3}` (pixel art: whole-number nearest-neighbour enlargement),
  `{width=75%}`, `{height=4cm}`. Several images on one line form a row with captions.
- `- ` bullets, `> ` note box, `**bold**`, `<!-- pagebreak -->`.

## Making a new version (e.g. v1.1)

1. **Never overwrite a released version.** Copy `Xenoblight_Game_Design_Book_v1.0.md` to `..._v1.1.md` and set
   `version: 1.1` and the new `date:` in its front matter. Earlier MD / DOCX / PDF files stay as they are.
2. **Start from the latest edited text.** If values or text were edited by hand in the v1.0 DOCX, carry those edits into
   the v1.1 Markdown first (or, when the DOCX is to stay the master, copy the DOCX to v1.1 and edit it in Word). Manual
   values always win over the code unless a change is explicitly requested.
3. **Find what changed in the game:** `node compare-values.mjs --out ../data/changes-since-v1.0.md`. It lists every value
   that differs between the game now and the v1.0 snapshot (added / removed / changed). It only reports - it never
   edits the book.
4. **Update only what was requested or is new**, section by section; leave unchanged sections and their layout alone.
   Mark each change with its status label. Where a manually edited value differs from the game, list it as a
   difference instead of replacing it.
5. **Add a row to the Version History table** (version, date, added, modified, removed, balance changes).
6. New art: `node collect-assets.mjs` (re-exports the game art at 1x) or add the files under `assets/` by hand.
7. Build the DOCX and PDF, check the pages, then freeze the values:
   `node extract-gamedata.mjs` and copy `data/implemented-values.json` to `data/snapshots/implemented-values_v1.1.json`.

## Map and UI screenshots

Taken from the running dev game (`npm run dev`) in a browser tab, never edited:

1. `node docs/game-design/build/capture-server.mjs` (writes PNGs posted to http://localhost:5199 into `assets/maps/`).
2. In the game tab, enter a map through the dev hook (`window.__XENOBLIGHT__`), pause `GameScene`, hide `GameUIScene`
   and the screen-space vignette, resize the canvas (e.g. 2560 x 1364), set the camera zoom (overview 0.4-0.5, areas 1.0),
   `renderer.snapshot` and POST `{ name, dataUrl }` to the receiver.
3. UI screenshots (`assets/screens/`) are taken the same way with the UI visible; tutorial overlays are hidden.
