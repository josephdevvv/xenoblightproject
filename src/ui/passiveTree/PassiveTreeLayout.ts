import art from './passiveTreeArt.generated.json';
import type { PassiveBranch, PassiveIconId, PassiveNodeDefinition, PassiveNodeIcon } from '../../passives/PassiveTree';
import { VANGUARD_ICON_SHEET } from '../../passives/VanguardTree';

/**
 * Passive Tree window layout. Chrome art: art-source/ui/passive_tree_minimal (1780x883 reference),
 * halved by tools/import-passive-tree.mjs, so every coordinate here is in the HALVED canvas (890x441)
 * - measured from the imported layers. Only the window chrome comes from the pack; the tree itself
 * (10 nodes + lines) is drawn from data, the pack's placeholder nodes / connectors are not used.
 */

export interface TreeArtLayer {
  id: string;
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const PASSIVE_TREE_LAYERS: readonly TreeArtLayer[] = art.layers;
export const PASSIVE_ICON_SHEET = art.icons;

export function passiveTreeTextureKey(layerId: string): string {
  return `passiveTree.${layerId}`;
}
export const PASSIVE_ICON_TEXTURE = 'passiveTree.icons';

export function passiveIconFrame(icon: PassiveIconId): number {
  const f = art.icons.frames.find((fr) => fr.id === icon);
  if (!f) throw new Error(`passive icon ${icon} missing from the icon sheet`);
  return f.frame;
}

/** The Vanguard's 64-icon atlas (32 px frames), loaded with the Drifter sheet. */
export const VANGUARD_ICON_TEXTURE = 'passiveTree.icons.vanguard';
export const PASSIVE_VANGUARD_ICON_SHEET = VANGUARD_ICON_SHEET;

/**
 * The Vanguard's 8 active-skill icons (32 x 32, one row, the Skill window's order), made from the supplied 64 px icons
 * by tools/make-vanguard-skill-icons.mjs. Loaded with the passive icon sheets.
 */
export const VANGUARD_SKILL_ICON_TEXTURE = 'skills.icons.vanguard';
export const VANGUARD_SKILL_ICON_SHEET = { url: 'assets/ui/skills/vanguard_active_skills_32.png', frameSize: 32 } as const;

/** Texture and frame of a node / skill icon, whichever sheet it is on. */
export function passiveNodeIcon(icon: PassiveNodeIcon): { texture: string; frame: number } {
  if (typeof icon === 'string') return { texture: PASSIVE_ICON_TEXTURE, frame: passiveIconFrame(icon) };
  return { texture: icon.sheet === 'vanguard_skills' ? VANGUARD_SKILL_ICON_TEXTURE : VANGUARD_ICON_TEXTURE, frame: icon.frame };
}

export type Rect = readonly [x: number, y: number, w: number, h: number];

export const TREE_UI = {
  /** Outer window frame (01_window_and_panels). */
  window: [98, 27, 692, 400] as Rect,
  header: {
    /** Left of the title box: class caption + class name. */
    classX: 112,
    textY: 38,
    /** Title box (02_header) with its two red marks. */
    title: [346, 34, 198, 27] as Rect,
    /** Right box: available points. */
    points: [645, 35, 124, 23] as Rect,
  },
  /** Tree panel (lines at y 64 / 334, x 103 / 784). */
  treePanel: [103, 64, 682, 271] as Rect,
  /** Hint / message line inside the top of the tree panel, and the key help at its bottom. */
  hint: { cx: 444, y: 68 },
  keys: { x: 110, y: 318 },
  detail: {
    /** Baked octagon icon slot (127..159 x 348..380). */
    icon: { cx: 143, cy: 364 },
    /** Text column between the separators at x 175 / 411 / 614. */
    info: { x: 182, right: 405 },
    effect: { x: 418, right: 608 },
    rows: [341, 355, 369] as const,
    /** Unlock / upgrade button (635..759 x 352..377). */
    unlock: [635, 352, 125, 26] as Rect,
  },
  footer: {
    reset: [334, 399, 99, 20] as Rect,
    close: [458, 399, 98, 20] as Rect,
  },
} as const;

/** Node frame sizes (odd, so the icon centres on a whole pixel) and octagon corner cuts. */
export const NODE_FRAME = {
  center: { size: 45, cut: 13 },
  branch: { size: 33, cut: 9 },
} as const;

/**
 * Node centres: the mandatory center, 3 nodes to the left, 3 to the right, 3 downward. No upper
 * branch. Steps are 90 px apart sideways and 58 px downward.
 */
const CENTER = { x: 444, y: 110 };
const SIDE_STEP = 90;
const DOWN_FIRST = 72;
const DOWN_STEP = 58;

export function nodeCenter(branch: PassiveBranch, step: number): { x: number; y: number } {
  switch (branch) {
    case 'center':
      return { ...CENTER };
    case 'left':
      return { x: CENTER.x - SIDE_STEP * step, y: CENTER.y };
    case 'right':
      return { x: CENTER.x + SIDE_STEP * step, y: CENTER.y };
    case 'down':
      return { x: CENTER.x, y: CENTER.y + DOWN_FIRST + DOWN_STEP * (step - 1) };
    case 'grid':
      return { ...CENTER };
  }
}

/**
 * Grid trees (the Vanguard's 64 nodes on 19 x 7 cells): every node 33 px (a 32 px icon), the root included, with
 * room between them - 60 px from node to node sideways (27 px clear), 54 px between rows (21 px clear), so the
 * branch rows, which use every other row, stand 108 px apart. The tree is NOT squeezed into the tree panel: at 1x
 * it is about 1113 x 357 px in a 682 x 271 panel and is moved / scaled by the window's view (PassiveTreeView).
 * The root's cell is drawn on the panel's middle at the neutral view; cell (0, 0) is top-left.
 */
export const TREE_GRID = { pitchX: 60, pitchY: 54, size: 33, cut: 9, rootCol: 9, rootRow: 3, rootX: 444, rootY: 199 } as const;

export function gridCenter(cell: { col: number; row: number }): { x: number; y: number } {
  return { x: TREE_GRID.rootX + (cell.col - TREE_GRID.rootCol) * TREE_GRID.pitchX, y: TREE_GRID.rootY + (cell.row - TREE_GRID.rootRow) * TREE_GRID.pitchY };
}

/** The zoom buttons (+ / -): fixed in the tree panel's top-left corner, never moved by the view. */
export const TREE_ZOOM_BUTTONS = { size: 19, gap: 5, inset: 7 } as const;

export function zoomButtonRects(): { zoomIn: Rect; zoomOut: Rect } {
  const [px, py] = TREE_UI.treePanel;
  const { size, gap, inset } = TREE_ZOOM_BUTTONS;
  return { zoomIn: [px + inset, py + inset, size, size], zoomOut: [px + inset + size + gap, py + inset, size, size] };
}

/** Where a node sits and how large its frame is - by its grid cell when it has one, else along its branch. */
export function nodePlacement(def: Pick<PassiveNodeDefinition, 'branch' | 'step' | 'grid'>): { x: number; y: number; size: number; cut: number } {
  if (def.grid) return { ...gridCenter(def.grid), size: TREE_GRID.size, cut: TREE_GRID.cut };
  const frame = def.branch === 'center' ? NODE_FRAME.center : NODE_FRAME.branch;
  return { ...nodeCenter(def.branch, def.step), size: frame.size, cut: frame.cut };
}

/**
 * The 1-px connector from a parent node to a child, as rectangles [x, y, w, h]: straight when they share a row or a
 * column; otherwise down / up the parent's column first, then along the child's row (so several branches leave one
 * trunk). Ends stop at the node frames.
 */
export function connectorRects(parent: { x: number; y: number; size: number }, child: { x: number; y: number; size: number }): Array<[number, number, number, number]> {
  const ph = (parent.size - 1) / 2;
  const ch = (child.size - 1) / 2;
  const horizontal = (y: number, from: number, to: number): [number, number, number, number] => [Math.min(from, to), y, Math.abs(to - from) + 1, 1];
  const vertical = (x: number, from: number, to: number): [number, number, number, number] => [x, Math.min(from, to), 1, Math.abs(to - from) + 1];
  if (parent.y === child.y) {
    return parent.x < child.x ? [horizontal(child.y, parent.x + ph + 1, child.x - ch - 1)] : [horizontal(child.y, child.x + ch + 1, parent.x - ph - 1)];
  }
  if (parent.x === child.x) {
    return parent.y < child.y ? [vertical(child.x, parent.y + ph + 1, child.y - ch - 1)] : [vertical(child.x, child.y + ch + 1, parent.y - ph - 1)];
  }
  const trunkFrom = parent.y < child.y ? parent.y + ph + 1 : parent.y - ph - 1;
  const rowTo = parent.x < child.x ? child.x - ch - 1 : child.x + ch + 1;
  return [vertical(parent.x, trunkFrom, child.y), horizontal(child.y, parent.x, rowTo)];
}

/**
 * Pixel spans of an octagon outline (1-px line) for a size x size frame with corner `cut`: one span
 * per row [left, right] of the shape; outline = first / last row full, else the two edge pixels.
 */
export function octagonRows(size: number, cut: number): Array<[number, number]> {
  const rows: Array<[number, number]> = [];
  for (let y = 0; y < size; y++) {
    const inset = Math.max(0, cut - y, cut - (size - 1 - y));
    rows.push([inset, size - 1 - inset]);
  }
  return rows;
}
