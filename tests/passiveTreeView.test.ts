import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { DRIFTER_TREE } from '../src/passives/PassiveTree';
import { VANGUARD_TREE } from '../src/passives/VanguardTree';
import { connectorRects, gridCenter, nodePlacement, TREE_GRID, TREE_UI, zoomButtonRects } from '../src/ui/passiveTree/PassiveTreeLayout';
import { boundsOf, centreOn, clampView, drawnBox, fullyInside, isDrag, lineWidthAt, MAX_ZOOM, MIN_ZOOM, panBy, reveal, showsRanksAt, snapZoom, stepZoom, TREE_ZOOM, treePointAt, windowPointOf, zoomAt, type Box, type TreeView } from '../src/ui/passiveTree/PassiveTreeView';

const read = (file: string): string => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const [PX, PY, PW, PH] = TREE_UI.treePanel;
const VIEWPORT: Box = { x: PX + 1, y: PY + 1, width: PW - 2, height: PH - 2 };
const PLACED = VANGUARD_TREE.nodes.map((n) => ({ id: n.id, def: n, ...nodePlacement(n) }));
const BOUNDS = boundsOf(PLACED);
const frame = (n: { x: number; y: number; size: number }): Box => ({ x: n.x - (n.size - 1) / 2, y: n.y - (n.size - 1) / 2, width: n.size, height: n.size });
const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('Vanguard tree layout: roomy - clear space between every pair of nodes, branch rows far apart, larger than the panel', () => {
  assert.equal(PLACED.length, 64);
  assert.deepEqual([TREE_GRID.pitchX, TREE_GRID.pitchY, TREE_GRID.size], [60, 54, 33]);
  // before: 34 px from node to node (1 px between frames). Now at least 21 px clear in every direction
  for (let i = 0; i < PLACED.length; i++) {
    for (let j = i + 1; j < PLACED.length; j++) {
      const a = PLACED[i]!;
      const b = PLACED[j]!;
      const gapX = Math.abs(a.x - b.x) - TREE_GRID.size;
      const gapY = Math.abs(a.y - b.y) - TREE_GRID.size;
      assert.ok(Math.max(gapX, gapY) >= 21, `${a.id} / ${b.id}: ${gapX}, ${gapY}`);
    }
  }
  // each skill branch runs along its own row; two branches of one side are 108 px apart (75 px of free space)
  const rowsOf = (weapon: string): number[] => [...new Set(PLACED.filter((n) => n.def.weapon === weapon && n.def.group !== 'base' && n.id !== 'cataclysm').map((n) => n.y))].sort((a, b) => a - b);
  for (const weapon of ['greatsword', 'sword_shield']) {
    const rows = rowsOf(weapon);
    for (let i = 1; i < rows.length; i++) assert.equal(rows[i]! - rows[i - 1]!, 2 * TREE_GRID.pitchY, `${weapon} branch rows`);
  }
  // not squeezed into the panel: the tree is wider and taller than it at 1x
  assert.deepEqual([BOUNDS.width, BOUNDS.height], [18 * 60 + 33, 6 * 54 + 33]);
  assert.ok(BOUNDS.width > PW && BOUNDS.height > PH, 'extends beyond the visible viewport');
  // the root is drawn on the panel's middle at the neutral view
  const root = PLACED.find((n) => n.id === VANGUARD_TREE.centerId)!;
  assert.deepEqual([root.x, root.y], [PX + Math.floor(PW / 2), PY + Math.floor(PH / 2)]);
  assert.deepEqual(gridCenter({ col: 9, row: 3 }), { x: root.x, y: root.y });
});

test('Vanguard tree connectors: 1-px lines that never run through a node or its rank number', () => {
  for (const n of PLACED) {
    const from = n.def.drawFrom ?? null;
    if (!from) continue;
    const parent = PLACED.find((m) => m.id === from)!;
    for (const [x, y, w, h] of connectorRects(parent, n)) {
      const line: Box = { x, y, width: w, height: h };
      for (const other of PLACED) {
        assert.ok(!overlap(line, frame(other)), `${from} -> ${n.id} crosses ${other.id}`);
        // the rank number sits beside the frame's lower right corner (PassiveTreeWindow.buildNode): up to 16 x 10 px
        const half = (other.size - 1) / 2;
        const rank: Box = { x: other.x + half + 3, y: other.y + half - 9, width: 16, height: 10 };
        assert.ok(!overlap(line, rank), `${from} -> ${n.id} crosses the rank of ${other.id}`);
      }
    }
  }
  // the rank numbers never touch a neighbouring frame either
  for (const a of PLACED) {
    const half = (a.size - 1) / 2;
    const rank: Box = { x: a.x + half + 3, y: a.y + half - 9, width: 16, height: 10 };
    for (const b of PLACED) if (b !== a) assert.ok(!overlap(rank, frame(b)), `${a.id} rank on ${b.id}`);
  }
  const window = read('src/ui/passiveTree/PassiveTreeWindow.ts');
  assert.match(window, /const rank = this\.text\(x \+ half \+ \(def\.grid \? 3 : 1\), y \+ half - 9, '', 'small', PALETTE\.silver\);/);
  assert.match(window, /n\.rank\.setText\(`\$\{rank\}\/\$\{n\.def\.maxRank\}`\)/, 'every node shows its rank and its maximum');
});

test('zoom: fixed steps between sensible limits; one step per wheel notch / button press', () => {
  assert.deepEqual(TREE_ZOOM.steps, [0.5, 1, 1.5, 2, 3]);
  assert.deepEqual([MIN_ZOOM, MAX_ZOOM, TREE_ZOOM.initial], [0.5, 3, 1]);
  assert.deepEqual([stepZoom(1, 1), stepZoom(1, -1), stepZoom(3, 1), stepZoom(0.5, -1), stepZoom(2, 1), stepZoom(0.5, 1)], [1.5, 0.5, 3, 0.5, 3, 1]);
  // crisp at every step: pixels are scaled by whole or half multiples; at the half-size overview every 1-px line
  // is drawn 2 px thick (one whole screen pixel) and the rank numbers, too small to read there, are left out
  for (const z of TREE_ZOOM.steps) {
    assert.ok(Number.isInteger(z * 2), `${z}x`);
    assert.ok(lineWidthAt(z) * z >= 1, `${z}x: a line is never thinner than a pixel`);
  }
  assert.deepEqual(TREE_ZOOM.steps.map(lineWidthAt), [2, 1, 1, 1, 1]);
  assert.deepEqual(TREE_ZOOM.steps.map(showsRanksAt), [false, true, true, true, true]);
  assert.deepEqual([snapZoom(1.1), snapZoom(0.1), snapZoom(9), snapZoom(1.8)], [1, 0.5, 3, 2]);
  // at the smallest zoom the whole tree is in view at once; at the largest a node is large and easy to hit
  const whole = clampView({ zoom: MIN_ZOOM, x: 0, y: 0 }, BOUNDS, VIEWPORT);
  for (const n of PLACED) assert.ok(fullyInside(drawnBox(whole, frame(n)), VIEWPORT), `${n.id} visible at ${MIN_ZOOM}x`);
  assert.equal(TREE_GRID.size * MAX_ZOOM, 99);
});

test('zoom keeps the point under the cursor in place (inside the pan limits)', () => {
  const start = centreOn(PLACED.find((n) => n.id === 'vanguard')!, 1, BOUNDS, VIEWPORT);
  const cursor = { x: VIEWPORT.x + 400, y: VIEWPORT.y + 150 };
  const under = treePointAt(start, cursor);
  for (const zoom of [1.5, 2, 3]) {
    const v = zoomAt(start, zoom, cursor, BOUNDS, VIEWPORT);
    assert.equal(v.zoom, zoom);
    const at = windowPointOf(v, under);
    assert.ok(Math.abs(at.x - cursor.x) <= 1 && Math.abs(at.y - cursor.y) <= 1, `${zoom}x: ${at.x}, ${at.y}`);
    assert.ok(Number.isInteger(v.x) && Number.isInteger(v.y), 'whole pixels');
  }
  // in and out again comes back to where it was
  const back = zoomAt(zoomAt(start, 2, cursor, BOUNDS, VIEWPORT), 1, cursor, BOUNDS, VIEWPORT);
  assert.ok(Math.abs(back.x - start.x) <= 1 && Math.abs(back.y - start.y) <= 1);
  // zooming out near an edge still obeys the limits (the tree is centred when it fits)
  const out = zoomAt(panBy(start, -9999, -9999, BOUNDS, VIEWPORT), 0.5, { x: VIEWPORT.x, y: VIEWPORT.y }, BOUNDS, VIEWPORT);
  assert.deepEqual(out, clampView(out, BOUNDS, VIEWPORT));
});

test('pan: stops at the tree\'s edges with a margin, so every node can be reached and the tree can never be lost', () => {
  for (const zoom of TREE_ZOOM.steps) {
    const corners: TreeView[] = [
      panBy({ zoom, x: 0, y: 0 }, 99999, 99999, BOUNDS, VIEWPORT),
      panBy({ zoom, x: 0, y: 0 }, -99999, -99999, BOUNDS, VIEWPORT),
      panBy({ zoom, x: 0, y: 0 }, 99999, -99999, BOUNDS, VIEWPORT),
      panBy({ zoom, x: 0, y: 0 }, -99999, 99999, BOUNDS, VIEWPORT),
    ];
    // some part of the tree is always in the panel
    for (const v of corners) assert.ok(overlap(drawnBox(v, BOUNDS), VIEWPORT), `${zoom}x: the tree stays in view`);
    // every node can be brought wholly into view from anywhere
    for (const n of PLACED) {
      for (const from of corners) {
        const v = reveal(from, frame(n), BOUNDS, VIEWPORT);
        assert.ok(fullyInside(drawnBox(v, frame(n)), VIEWPORT), `${zoom}x: ${n.id} reachable`);
        assert.deepEqual(v, clampView(v, BOUNDS, VIEWPORT), 'inside the limits');
      }
    }
    // at the limit the tree's edge stands `margin` inside the panel's edge (when it does not fit)
    if (BOUNDS.width * zoom + 2 * TREE_ZOOM.margin > VIEWPORT.width) {
      assert.equal(drawnBox(corners[0]!, BOUNDS).x, VIEWPORT.x + TREE_ZOOM.margin);
      const end = drawnBox(corners[1]!, BOUNDS);
      assert.ok(Math.abs(end.x + end.width - (VIEWPORT.x + VIEWPORT.width - TREE_ZOOM.margin)) <= 1);
    }
  }
  // a pan follows the drag exactly while inside the limits
  const start = centreOn(PLACED.find((n) => n.id === 'vanguard')!, 2, BOUNDS, VIEWPORT);
  assert.deepEqual(panBy(start, -40, 25, BOUNDS, VIEWPORT), { zoom: 2, x: start.x - 40, y: start.y + 25 });
  // a press is a click until it moves more than 6 px
  assert.equal(TREE_ZOOM.dragThreshold, 6);
  assert.deepEqual([isDrag(0, 0), isDrag(4, 4), isDrag(6, 0), isDrag(5, 5), isDrag(-7, 0)], [false, false, false, true, true]);
});

test('first open: the class root in the middle of the panel at 1x', () => {
  const root = PLACED.find((n) => n.id === VANGUARD_TREE.centerId)!;
  const v = centreOn(root, TREE_ZOOM.initial, BOUNDS, VIEWPORT);
  assert.equal(v.zoom, 1);
  const at = windowPointOf(v, root);
  assert.ok(Math.abs(at.x - (VIEWPORT.x + VIEWPORT.width / 2)) <= 1 && Math.abs(at.y - (VIEWPORT.y + VIEWPORT.height / 2)) <= 1);
  // the root and the two masteries beside it are in view at once
  for (const id of ['vanguard', 'greatsword_mastery', 'sword_shield_mastery']) assert.ok(fullyInside(drawnBox(v, frame(PLACED.find((n) => n.id === id)!)), VIEWPORT), id);
});

test('zoom buttons: two compact buttons fixed in the tree panel\'s top-left corner', () => {
  const { zoomIn, zoomOut } = zoomButtonRects();
  for (const [x, y, w, h] of [zoomIn, zoomOut]) {
    assert.ok(w === h && w >= 18 && w <= 22, 'compact');
    assert.ok(x >= PX + 4 && y >= PY + 4 && x + w < PX + 70 && y + h < PY + 40, 'top-left corner of the panel');
  }
  assert.ok(zoomOut[0] >= zoomIn[0] + zoomIn[2] + 3, 'side by side, + first');
  // clear of the hint line in the middle of the panel's top
  assert.ok(zoomOut[0] + zoomOut[2] < TREE_UI.hint.cx - 150);
});

test('window wiring: only the tree canvas zooms / pans (clipped to the panel); a pan never selects; nodes outside the panel take no input', () => {
  const w = read('src/ui/passiveTree/PassiveTreeWindow.ts');
  // the canvas: its own container with the lines, the ring and the nodes; clipped to the tree panel
  assert.match(w, /this\.canvas = scene\.add\.container\(ox, oy\)\.setDepth\(depth \+ 2\);/);
  assert.match(w, /clip\.fillStyle\(0xffffff, 1\)\.fillRect\(ox \+ this\.viewport\.x, oy \+ this\.viewport\.y, this\.viewport\.width, this\.viewport\.height\);\s*this\.canvas\.setMask\(clip\.createGeometryMask\(\)\);/);
  assert.match(w, /this\.canvas\.add\(\[this\.lines, this\.selectRing\]\);/);
  assert.match(w, /this\.canvas\.add\(\[frame, icon, rank, zone\]\);/);
  // only it is moved and scaled
  assert.match(w, /this\.canvas\.setPosition\(this\.origin\.x \+ v\.x, this\.origin\.y \+ v\.y\)\.setScale\(v\.zoom\);/);
  assert.equal(w.split('.setScale(').length - 1, 1, 'nothing else is ever scaled');
  assert.doesNotMatch(w, /this\.(root|overlay)\.setPosition|this\.(root|overlay)\.setScale/);
  // the header, detail strip and footer stay in the fixed root; hint, key help, tooltip and zoom buttons in the fixed overlay
  assert.match(w, /this\.root\.add\(\[this\.classText, this\.titleText, this\.pointsText\]\);/);
  assert.match(w, /this\.unlockButton = new FrameButton\(scene, this\.root, D\.unlock/);
  assert.match(w, /this\.resetButton = new FrameButton\(scene, this\.root, TREE_UI\.footer\.reset/);
  assert.match(w, /this\.overlay\.add\(\[this\.hintText, this\.keysText\]\);/);
  assert.match(w, /this\.zoomIn = new FrameButton\(scene, this\.overlay, rects\.zoomIn, C\.lineText, \(\) => this\.zoomBy\(1\)\);/);
  assert.match(w, /this\.zoomOut = new FrameButton\(scene, this\.overlay, rects\.zoomOut, C\.lineText, \(\) => this\.zoomBy\(-1\)\);/);
  // wheel: up = in, down = out, towards the cursor, only over the tree panel
  assert.match(w, /this\.zoomBy\(dy < 0 \? 1 : -1, at\);/);
  assert.match(w, /if \(!this\.open \|\| !this\.navigable \|\| dy === 0\) return;\s*const at = inPanel\(p\);\s*if \(!at\) return;/);
  // drag: starts in the panel, becomes a pan past the threshold
  assert.match(w, /if \(!d\.moved && !isDrag\(dx, dy\)\) return;\s*d\.moved = true;\s*this\.tooltip\.setVisible\(false\);\s*this\.setView\(panBy\(d\.from, dx, dy, this\.treeBounds, this\.viewport\)\);/);
  // ...and a press that panned selects nothing
  assert.match(w, /zone\.on\('pointerup', \(\) => \{\s*if \(!this\.isPanning\) this\.select\(def\.id\);\s*\}\);/);
  // input only for nodes wholly inside the panel
  assert.match(w, /const inside = !this\.navigable \|\| fullyInside\(drawnBox\(v, \{ x: n\.x - half, y: n\.y - half, width: n\.size, height: n\.size \}\), this\.viewport\);\s*if \(n\.zone\.input\) n\.zone\.input\.enabled = this\.open && inside;/);
  // first open: centred on the class root
  assert.match(w, /if \(this\.navigable && !this\.centred\) \{\s*this\.centred = true;\s*const root = this\.nodes\.find\(\(n\) => n\.def\.id === activeTreeDefinition\(p\)\.centerId\) \?\? this\.nodes\[0\]!;\s*this\.view = centreOn\(root, TREE_ZOOM\.initial, this\.treeBounds, this\.viewport\);/);
  // the rules are untouched: selection, upgrade and reset still go through the same service calls
  assert.match(w, /const error = PassiveTreeService\.upgrade\(this\.character, id\);/);
  assert.match(w, /const refunded = PassiveTreeService\.resetOptional\(this\.character\);/);
});

test('the Drifter tree is not moved: it fits the panel and keeps its placement', () => {
  const placed = DRIFTER_TREE.nodes.map((n) => nodePlacement(n));
  assert.ok(DRIFTER_TREE.nodes.every((n) => !n.grid), 'not a grid tree: not navigable');
  for (const p of placed) assert.ok(fullyInside(frame(p), { x: PX, y: PY, width: PW, height: PH }));
  assert.deepEqual(placed[0], { x: 444, y: 110, size: 45, cut: 13 });
});
