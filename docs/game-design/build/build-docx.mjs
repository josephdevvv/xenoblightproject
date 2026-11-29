// Builds the Game Design Book DOCX from its Markdown master (docs/game-design/Xenoblight_Game_Design_Book_v<version>.md).
// The Markdown is the editable source: real text and tables, images referenced from ../assets (replace a file there and
// rebuild). Pixel art is enlarged by whole factors with nearest-neighbour before embedding so Word never blurs it;
// map / UI screenshots are embedded as JPEG to keep the file small.
//
// Usage (from docs/game-design/build, after `npm install`):
//   node build-docx.mjs [path/to/book.md]          -> ../Xenoblight_Game_Design_Book_v<version>.docx
// Then run export-pdf.ps1 (updates the table of contents in Word and saves the PDF).
//
// Markdown supported: front matter (title / version / date), # ## ### headings (`{#id .front}` attributes: .front = not a
// numbered chapter), paragraphs with **bold**, `- ` bullets, `> ` notes, pipe tables, images `![caption](path){scale=3}`
// / `{width=80%}` / `{height=4cm}` (several images on one line = a row), `{swatch=#rrggbb}` (a colour cell in a table),
// status tags [Implemented] [Proposed] [Planned] [ยังไม่ได้กำหนด], and `<!-- pagebreak -->`.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, ImageRun, LevelFormat, Packer, PageBreak, PageNumber,
  Paragraph, PositionalTab, PositionalTabAlignment, PositionalTabLeader, PositionalTabRelativeTo, ShadingType, Table, TableCell,
  TableLayoutType, TableOfContents, TableRow, TextRun, VerticalAlign, WidthType,
} from 'docx';
import { pngSize, readPng, scale, writePng } from './lib/png.mjs';

const here = import.meta.dirname;
const bookDir = path.resolve(here, '..');
const mdFile = path.resolve(process.argv[2] ?? newestBook());
const cacheDir = path.join(here, '.cache');
fs.mkdirSync(cacheDir, { recursive: true });

function newestBook() {
  const books = fs.readdirSync(bookDir).filter((f) => /^Xenoblight_Game_Design_Book_v[\d.]+\.md$/.test(f));
  books.sort((a, b) => versionOf(a).localeCompare(versionOf(b), undefined, { numeric: true }));
  if (!books.length) throw new Error('no book Markdown in docs/game-design');
  return path.join(bookDir, books.at(-1));
}
function versionOf(f) {
  return f.match(/_v([\d.]+)\.md$/)[1];
}

// ------------------------------------------------------------------ theme
const FONT = 'Leelawadee UI';
const C = { ink: '231F20', crimson: '7A1E1E', mute: '6B6264', rule: 'BFB6AE', head: '2E2A2E', band: 'F4F1EE', note: 'F7F2EC' };
const BADGE = {
  Implemented: { fill: 'DDEFD9', color: '1E5A2A' },
  Proposed: { fill: 'FCEBC8', color: '7A4A00' },
  Planned: { fill: 'DCE8F5', color: '1F4A7A' },
  'ยังไม่ได้กำหนด': { fill: 'E8E4E4', color: '5A5555' },
};
const PAGE = { w: 11906, h: 16838, margin: 1134 }; // A4, 2 cm margins (DXA)
const CONTENT_DXA = PAGE.w - 2 * PAGE.margin; // 9638
const PX = 15; // DXA per CSS pixel (96 dpi)
const CONTENT_PX = Math.floor(CONTENT_DXA / PX);
const EMBED_DPI = 300;

// ------------------------------------------------------------------ markdown
const src = fs.readFileSync(mdFile, 'utf8').replace(/\r\n/g, '\n');
const fm = {};
let body = src;
const fmMatch = src.match(/^---\n([\s\S]*?)\n---\n/);
if (fmMatch) {
  for (const line of fmMatch[1].split('\n')) {
    const m = line.match(/^(\w+):\s*(.*)$/);
    if (m) fm[m[1]] = m[2].trim();
  }
  body = src.slice(fmMatch[0].length);
}
const VERSION = fm.version ?? versionOf(path.basename(mdFile));
const DATE = fm.date ?? '';
const TITLE = fm.title ?? 'Xenoblight Game Design Book';

/** Markdown -> blocks. */
function parse(text) {
  const lines = text.split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.trim() === '<!-- pagebreak -->') { blocks.push({ type: 'pagebreak' }); i++; continue; }
    const h = line.match(/^(#{1,3})\s+(.*?)\s*(\{([^}]*)\})?\s*$/);
    if (h) {
      const attrs = h[4] ?? '';
      blocks.push({ type: 'heading', level: h[1].length, text: h[2], front: /\.front\b/.test(attrs) });
      i++;
      continue;
    }
    if (line.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      const cells = rows.map((r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      blocks.push({ type: 'table', header: cells[0], rows: cells.slice(2) });
      continue;
    }
    if (line.startsWith('- ')) {
      const items = [];
      while (i < lines.length && lines[i].startsWith('- ')) items.push(lines[i++].slice(2));
      blocks.push({ type: 'list', items });
      continue;
    }
    if (line.startsWith('> ')) {
      const parts = [];
      while (i < lines.length && lines[i].startsWith('> ')) parts.push(lines[i++].slice(2));
      blocks.push({ type: 'note', text: parts.join(' ') });
      continue;
    }
    const parts = [];
    while (i < lines.length && lines[i].trim() && !/^(#|\||- |> |<!--)/.test(lines[i])) parts.push(lines[i++]);
    const textLine = parts.join(' ');
    if (/^(\s*!\[[^\]]*\]\([^)]+\)(\{[^}]*\})?\s*)+$/.test(textLine)) blocks.push({ type: 'images', images: imagesIn(textLine) });
    else blocks.push({ type: 'para', text: textLine });
  }
  return blocks;
}
const IMG_RE = /!\[([^\]]*)\]\(([^)]+)\)(\{([^}]*)\})?/g;
function imagesIn(text) {
  return [...text.matchAll(IMG_RE)].map((m) => ({ alt: m[1], file: m[2], attrs: attrsOf(m[4] ?? '') }));
}
function attrsOf(s) {
  const a = {};
  for (const part of s.split(/\s+/)) {
    const m = part.match(/^(\w+)=(.+)$/);
    if (m) a[m[1]] = m[2];
  }
  return a;
}

// ------------------------------------------------------------------ images
const isScreenshot = (file) => /(^|\/)assets\/(maps|screens)\//.test(file.replace(/\\/g, '/'));
function cached(key, ext, make) {
  const file = path.join(cacheDir, crypto.createHash('sha1').update(key).digest('hex').slice(0, 16) + ext);
  if (!fs.existsSync(file)) make(file);
  return fs.readFileSync(file);
}
/** An image run fitted to `maxPx` (display width, CSS px). */
function imageRun(img, maxPx = CONTENT_PX) {
  const abs = path.resolve(bookDir, img.file);
  if (!fs.existsSync(abs)) throw new Error(`missing image ${img.file}`);
  const stat = fs.statSync(abs);
  const nat = pngSize(abs);
  const a = img.attrs;
  let w;
  let h;
  if (a.scale) {
    w = nat.width * Number(a.scale);
    h = nat.height * Number(a.scale);
  } else if (a.width?.endsWith('%')) {
    w = (maxPx * parseFloat(a.width)) / 100;
    h = (w * nat.height) / nat.width;
  } else if (a.height?.endsWith('cm')) {
    h = (parseFloat(a.height) / 2.54) * 96;
    w = (h * nat.width) / nat.height;
  } else {
    w = nat.width;
    h = nat.height;
  }
  if (w > maxPx) {
    h = (h * maxPx) / w;
    w = maxPx;
  }
  let data;
  let type;
  if (isScreenshot(img.file)) {
    type = 'jpg';
    data = cached(`${abs}|${stat.mtimeMs}|jpg`, '.jpg', (out) => {
      const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'lib', 'to-jpeg.ps1'), abs, out], { encoding: 'utf8' });
      if (r.status !== 0 || !fs.existsSync(out)) throw new Error(`JPEG conversion failed for ${img.file}: ${r.stderr}`);
    });
  } else {
    // pixel art: a whole-number nearest-neighbour enlargement that gives >= EMBED_DPI at the printed size
    const wanted = (w / nat.width) * (EMBED_DPI / 96);
    const k = Math.max(1, Math.min(16, Math.ceil(wanted), Math.floor(3000 / nat.width)));
    type = 'png';
    data = cached(`${abs}|${stat.mtimeMs}|x${k}`, '.png', (out) => writePng(out, scale(readPng(abs), k)));
  }
  return new ImageRun({ type, data, transformation: { width: Math.round(w), height: Math.round(h) }, altText: { name: path.basename(img.file), description: img.alt || path.basename(img.file), title: img.alt || '' } });
}

// ------------------------------------------------------------------ inline text
const TOKEN_RE = /(\*\*.+?\*\*|\[(?:Implemented|Proposed|Planned|ยังไม่ได้กำหนด)\])/g;
function runs(text, base = {}) {
  const out = [];
  for (const part of text.split(TOKEN_RE)) {
    if (!part) continue;
    const badge = part.match(/^\[(Implemented|Proposed|Planned|ยังไม่ได้กำหนด)\]$/);
    if (badge) {
      const b = BADGE[badge[1]];
      out.push(new TextRun({ text: ` ${badge[1]} `, bold: true, size: 15, color: b.color, shading: { type: ShadingType.CLEAR, fill: b.fill, color: 'auto' } }));
    } else if (part.startsWith('**') && part.endsWith('**')) out.push(new TextRun({ ...base, text: part.slice(2, -2), bold: true }));
    else out.push(new TextRun({ ...base, text: part }));
  }
  return out;
}

// ------------------------------------------------------------------ tables
const border = { style: BorderStyle.SINGLE, size: 4, color: C.rule };
const borders = { top: border, bottom: border, left: border, right: border };
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
const THAI_MARKS = /[ัิ-ฺ็-๎]/g;
const BADGE_RE = /\[(Implemented|Proposed|Planned|ยังไม่ได้กำหนด)\]/g;
const plain = (t) => t.replace(IMG_RE, '').replace(/\*\*|\{swatch=[^}]*\}/g, '');
const textPx = (t) => plain(t).replace(BADGE_RE, 'XXXXXXXXXXXXX').replace(THAI_MARKS, '').length * 6.2;
/** Width of the longest piece that must not break: Latin words and status badges (Word breaks Thai by itself). */
const minWordPx = (t) =>
  Math.max(0, ...(t.match(BADGE_RE) ?? []).map(() => 84), ...plain(t).replace(BADGE_RE, '').split(/\s+/).map((w) => (/[฀-๿]/.test(w) ? Math.min(70, w.replace(THAI_MARKS, '').length * 6.2) : w.length * 6.4)));
function cellImagePx(cell) {
  return imagesIn(cell).reduce((sum, img) => {
    const nat = pngSize(path.resolve(bookDir, img.file));
    return sum + (img.attrs.scale ? nat.width * Number(img.attrs.scale) : Math.min(nat.width, 120)) + 4;
  }, 0);
}
function columnWidths(header, rows) {
  const n = header.length;
  const minNeed = new Array(n).fill(34);
  const textNeed = new Array(n).fill(0);
  for (const r of [header, ...rows]) {
    for (let c = 0; c < n; c++) {
      const cell = r[c] ?? '';
      minNeed[c] = Math.max(minNeed[c], cellImagePx(cell) + 14, minWordPx(cell) + 16);
      textNeed[c] = Math.max(textNeed[c], Math.min(230, textPx(cell) + 14));
    }
  }
  let px = minNeed.map((v, c) => Math.max(v, textNeed[c]));
  const total = px.reduce((a, b) => a + b, 0);
  const flex = px.map((v, c) => v - minNeed[c]);
  const flexSum = flex.reduce((a, b) => a + b, 0);
  if (total > CONTENT_PX && flexSum > 0) {
    const cut = Math.min(total - CONTENT_PX, flexSum);
    px = px.map((v, c) => v - (cut * flex[c]) / flexSum);
  } else if (total < CONTENT_PX) {
    const grow = CONTENT_PX - total;
    const w = flexSum > 0 ? flex : px;
    const ws = w.reduce((a, b) => a + b, 0);
    px = px.map((v, c) => v + (grow * w[c]) / ws);
  }
  const dxa = px.map((v) => Math.floor(v * PX));
  dxa[dxa.length - 1] += CONTENT_DXA - dxa.reduce((a, b) => a + b, 0);
  return dxa;
}
function cellChildren(cell, widthDxa, header, keepNext) {
  const imgs = imagesIn(cell);
  const swatch = cell.match(/\{swatch=(#[0-9a-fA-F]{6})\}/);
  const text = cell.replace(IMG_RE, '').replace(/\{swatch=[^}]*\}/, '').trim();
  const kids = [];
  if (imgs.length) {
    const maxPx = Math.floor(widthDxa / PX) - 10;
    kids.push(new Paragraph({ keepNext, alignment: AlignmentType.CENTER, spacing: { before: 20, after: 20 }, children: imgs.map((im) => imageRun(im, maxPx / imgs.length)) }));
  }
  if (text || !imgs.length) kids.push(new Paragraph({ keepNext, spacing: { before: 30, after: 30 }, children: header ? runs(text, { bold: true, color: 'FFFFFF', size: 17 }) : runs(text, { size: 17 }) }));
  return { kids, fill: swatch ? swatch[1].slice(1) : null };
}
/** Tables up to this many rows are kept on one page (a long table may break between rows). */
const KEEP_TOGETHER_ROWS = 14;
function table(block) {
  const widths = columnWidths(block.header, block.rows);
  const together = block.rows.length <= KEEP_TOGETHER_ROWS;
  const mk = (cells, header, band, last) =>
    new TableRow({
      tableHeader: header,
      cantSplit: true,
      children: widths.map((wd, c) => {
        const { kids, fill } = cellChildren(cells[c] ?? '', wd, header, header || (together && !last));
        return new TableCell({
          width: { size: wd, type: WidthType.DXA },
          borders,
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 40, bottom: 40, left: 90, right: 90 },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: fill ?? (header ? C.head : band ? C.band : 'FFFFFF') },
          children: kids,
        });
      }),
    });
  return new Table({
    width: { size: CONTENT_DXA, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    rows: [mk(block.header, true, false, false), ...block.rows.map((r, i) => mk(r, false, i % 2 === 1, i === block.rows.length - 1))],
  });
}

/** A row of images with captions (borderless table), or one centred image with its caption. */
function imageRow(images) {
  const caption = (t, keepNext = false) => new Paragraph({ keepNext, alignment: AlignmentType.CENTER, spacing: { before: 40, after: 160 }, children: [new TextRun({ text: t, size: 16, color: C.mute })] });
  if (images.length === 1) {
    const im = images[0];
    const out = [new Paragraph({ alignment: AlignmentType.CENTER, keepNext: !!im.alt, spacing: { before: 120, after: im.alt ? 0 : 160 }, children: [imageRun(im)] })];
    if (im.alt) out.push(caption(im.alt));
    return out;
  }
  const colDxa = Math.floor(CONTENT_DXA / images.length);
  const widths = images.map((_, i) => (i === images.length - 1 ? CONTENT_DXA - colDxa * (images.length - 1) : colDxa));
  return [
    new Table({
      width: { size: CONTENT_DXA, type: WidthType.DXA },
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      borders: noBorders,
      rows: [
        new TableRow({
          cantSplit: true,
          children: images.map((im, i) =>
            new TableCell({
              width: { size: widths[i], type: WidthType.DXA },
              borders: { top: none, bottom: none, left: none, right: none },
              verticalAlign: VerticalAlign.BOTTOM,
              children: [
                new Paragraph({ keepNext: true, alignment: AlignmentType.CENTER, spacing: { before: 120, after: 0 }, children: [imageRun(im, Math.floor(widths[i] / PX) - 12)] }),
                ...(im.alt ? [caption(im.alt, true)] : []),
              ],
            }),
          ),
        }),
      ],
    }),
    // a row of images stays with what follows it (usually the table it illustrates)
    new Paragraph({ keepNext: true, spacing: { before: 0, after: 80 }, children: [] }),
  ];
}

// ------------------------------------------------------------------ document
const blocks = parse(body);
const children = [];
let chapter = 0;
let firstH1 = true;
for (const b of blocks) {
  if (b.type === 'pagebreak') children.push(new Paragraph({ children: [new PageBreak()] }));
  else if (b.type === 'heading') {
    if (b.level === 1) {
      if (!firstH1) children.push(new Paragraph({ children: [new PageBreak()] }));
      firstH1 = false;
      if (!b.front) {
        chapter++;
        children.push(new Paragraph({ keepNext: true, spacing: { before: 400, after: 0 }, children: [new TextRun({ text: `บทที่ ${chapter}`, size: 24, color: C.mute, bold: true })] }));
      }
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: runs(b.text) }));
    } else children.push(new Paragraph({ heading: b.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3, children: runs(b.text) }));
  } else if (b.type === 'para') children.push(new Paragraph({ spacing: { after: 140 }, children: runs(b.text) }));
  else if (b.type === 'list') for (const it of b.items) children.push(new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: { after: 60 }, children: runs(it) }));
  else if (b.type === 'note')
    children.push(new Paragraph({
      spacing: { before: 120, after: 160 },
      indent: { left: 200, right: 200 },
      border: { left: { style: BorderStyle.SINGLE, size: 18, color: C.crimson, space: 8 } },
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: C.note },
      children: runs(b.text, { size: 18, color: '4A4244' }),
    }));
  else if (b.type === 'table') {
    children.push(table(b));
    children.push(new Paragraph({ spacing: { before: 0, after: 120 }, children: [] }));
  } else if (b.type === 'images') children.push(...imageRow(b.images));
}

// cover (white page, print-friendly): logo, title, a map, version and date
const cover = [
  new Paragraph({ spacing: { before: 0, after: 0 }, alignment: AlignmentType.CENTER, children: [imageRun({ file: 'assets/ui/xenoblight_logo.png', alt: '', attrs: { width: '58%' } })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 60 }, children: [new TextRun({ text: 'GAME DESIGN BOOK', bold: true, size: 52, color: C.ink, characterSpacing: 120 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 300 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: C.crimson, space: 10 } }, children: [new TextRun({ text: 'เอกสารออกแบบเกม  ·  กฎของเกม ค่าการออกแบบ สมดุล และภาพอ้างอิง', size: 22, color: C.mute })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 300 }, children: [imageRun({ file: 'assets/maps/dawnkeep_overview.png', alt: '', attrs: { width: '92%' } })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new TextRun({ text: `Version ${VERSION}`, bold: true, size: 30, color: C.crimson })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `อัปเดต ${DATE}`, size: 22, color: C.mute })] }),
];

const header = new Header({
  children: [new Paragraph({
    border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: C.rule, space: 4 } },
    children: [
      new TextRun({ text: 'XENOBLIGHT', bold: true, size: 16, color: C.crimson, characterSpacing: 60 }),
      new TextRun({ text: '  Game Design Book', size: 16, color: C.mute }),
      new TextRun({ children: [new PositionalTab({ alignment: PositionalTabAlignment.RIGHT, relativeTo: PositionalTabRelativeTo.MARGIN, leader: PositionalTabLeader.NONE }), `v${VERSION}`], size: 16, color: C.mute }),
    ],
  })],
});
const footer = new Footer({
  children: [new Paragraph({
    children: [
      new TextRun({ text: `อัปเดต ${DATE}`, size: 16, color: C.mute }),
      new TextRun({ children: [new PositionalTab({ alignment: PositionalTabAlignment.RIGHT, relativeTo: PositionalTabRelativeTo.MARGIN, leader: PositionalTabLeader.NONE }), 'หน้า ', PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES_IN_SECTION], size: 16, color: C.mute }),
    ],
  })],
});

const headingStyle = (size, color, before, after, extra = {}) => ({ run: { font: FONT, size, bold: true, color }, paragraph: { spacing: { before, after }, keepNext: true, keepLines: true, ...extra } });
const doc = new Document({
  creator: 'Xenoblight Project',
  title: `${TITLE} v${VERSION}`,
  subject: 'Game Design Book',
  description: `Version ${VERSION}, ${DATE}`,
  styles: {
    default: {
      document: { run: { font: FONT, size: 20, color: C.ink, language: { value: 'en-US', bidirectional: 'th-TH' } }, paragraph: { spacing: { line: 300 } } },
      heading1: headingStyle(40, C.crimson, 60, 320, { border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: C.crimson, space: 6 } } }),
      heading2: headingStyle(28, C.ink, 320, 120),
      heading3: headingStyle(23, C.crimson, 240, 100),
    },
    // Word's own table-of-contents entry styles, kept compact so the contents fit on two pages
    paragraphStyles: [
      { id: 'TOC1', name: 'toc 1', basedOn: 'Normal', next: 'Normal', run: { bold: true, size: 19 }, paragraph: { spacing: { before: 70, after: 0, line: 252 } } },
      { id: 'TOC2', name: 'toc 2', basedOn: 'Normal', next: 'Normal', run: { size: 18, color: '4A4244' }, paragraph: { indent: { left: 280 }, spacing: { before: 0, after: 0, line: 264 } } },
    ],
  },
  numbering: { config: [{ reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 260 } } } }] }] },
  sections: [
    { properties: { page: { size: { width: PAGE.w, height: PAGE.h }, margin: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin } } }, children: cover },
    {
      properties: { page: { size: { width: PAGE.w, height: PAGE.h }, margin: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin, header: 600, footer: 600 }, pageNumbers: { start: 1 } } },
      headers: { default: header },
      footers: { default: footer },
      children: [
        // not a heading style, so the table of contents does not list itself
        new Paragraph({ spacing: { before: 60, after: 320 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: C.crimson, space: 6 } }, children: [new TextRun({ text: 'สารบัญ', bold: true, size: 40, color: C.crimson })] }),
        new TableOfContents('สารบัญ', { hyperlink: true, headingStyleRange: '1-2' }),
        new Paragraph({ children: [new PageBreak()] }),
        ...children,
      ],
    },
  ],
});

const outFile = path.join(bookDir, path.basename(mdFile).replace(/\.md$/, '.docx'));
fs.writeFileSync(outFile, await Packer.toBuffer(doc));
console.log(`${path.relative(process.cwd(), outFile)}  (${chapter} chapters, ${(fs.statSync(outFile).size / 1048576).toFixed(1)} MB)`);
