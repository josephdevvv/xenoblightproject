import type { Rect } from '../passiveTree/PassiveTreeLayout';

/**
 * Shop window layout - pure, unit-tested. The Inventory / Skill window style: title bar (with the Gold balance), the
 * Buy / Sell tabs, a list in two columns (the goods; on Sell the bag's items, page by page), the selected item's details
 * with BUY - or, on Sell, the quantity row (-, amount, +, MAX, total) and SELL - and a footer (hint, bag room, CLOSE). All coordinates except `window` are relative to the window's top-left corner.
 */
export interface ShopWindowLayout {
  /** On the screen. */
  window: Rect;
  title: Rect;
  tabs: { buy: Rect; sell: Rect };
  panels: { list: Rect; detail: Rect };
  /** Each panel's caption, and the rule under it, from the panel's top-left corner. */
  caption: { x: number; y: number; rule: number };
  rows: readonly Rect[];
  /** Sell list pages: previous / next buttons and the page number, on the list's caption row. */
  pager: { prev: Rect; next: Rect; textX: number; textY: number };
  /** Inside a row: the icon well, the name line and the price line. */
  row: { icon: Rect; textX: number; nameY: number; priceY: number };
  detail: {
    icon: Rect;
    textX: number;
    nameY: number;
    typeY: number;
    descriptionY: number;
    /** Price, then what is already in the bag; the reason a purchase is not possible under it. */
    priceY: number;
    /** Sell: the quantity row. */
    qtyY: number;
    qty: { minus: Rect; value: Rect; plus: Rect; max: Rect; totalX: number };
    problemY: number;
    textWidth: number;
    button: Rect;
  };
  footer: Rect;
  hint: { x: number; y: number };
  /** Right edge of the "Bag n/100" text, centred on the footer. */
  bag: { right: number; y: number };
  close: Rect;
}

export const SHOP_WINDOW_WIDTH = 440;
const FRAME = 4;
const GAP = 4;
const HEADER = 36;
const TAB = { height: 26, width: 120, gap: 6 } as const;
const FOOTER = 32;
const CAPTION = 26;
const PAD = 12;
export const SHOP_ROW_HEIGHT = 40;
const ROW_GAP = 4;
const COLUMN_GAP = 6;
const ICON = 40;
export const SHOP_LINE_HEIGHT = 14;
const DESCRIPTION_LINES = 2;
const BUTTON = { width: 110, height: 24 } as const;
const CLOSE = { width: 96, height: 22 } as const;
const QTY = { button: 22, value: 44, max: 56, gap: 4 } as const;
const PAGER = 22;
/** Goods are listed in two columns. */
export const SHOP_COLUMNS = 2;

export function shopWindowLayout(screenWidth: number, screenHeight: number, itemCount: number): ShopWindowLayout {
  const w = SHOP_WINDOW_WIDTH;
  const inner = w - FRAME * 2;
  const title: Rect = [FRAME, FRAME, inner, HEADER];
  const tabY = FRAME + HEADER + GAP;
  const buy: Rect = [FRAME + PAD - 2, tabY, TAB.width, TAB.height];
  const sell: Rect = [buy[0] + TAB.width + TAB.gap, tabY, TAB.width, TAB.height];

  const listY = tabY + TAB.height + GAP;
  const n = Math.max(1, Math.ceil(itemCount / SHOP_COLUMNS));
  const listH = CAPTION + n * SHOP_ROW_HEIGHT + (n - 1) * ROW_GAP + 10;
  const list: Rect = [FRAME, listY, inner, listH];
  const listInner = inner - (PAD - 2) * 2;
  const columnWidth = Math.floor((listInner - (SHOP_COLUMNS - 1) * COLUMN_GAP) / SHOP_COLUMNS);
  // filled column by column (the Skill window's order: the first half on the left)
  const rows = Array.from({ length: itemCount }, (_, i): Rect => [
    FRAME + PAD - 2 + Math.floor(i / n) * (columnWidth + COLUMN_GAP),
    listY + CAPTION + (i % n) * (SHOP_ROW_HEIGHT + ROW_GAP),
    columnWidth,
    SHOP_ROW_HEIGHT,
  ]);

  const detailY = listY + listH + GAP;
  const icon: Rect = [FRAME + PAD, detailY + CAPTION, ICON, ICON];
  const descriptionY = icon[1] + ICON + 8;
  const priceY = descriptionY + DESCRIPTION_LINES * SHOP_LINE_HEIGHT + 8;
  const qtyY = priceY + SHOP_LINE_HEIGHT + 6;
  const qx = FRAME + PAD;
  const minus: Rect = [qx, qtyY, QTY.button, QTY.button];
  const value: Rect = [qx + QTY.button + QTY.gap, qtyY, QTY.value, QTY.button];
  const plus: Rect = [value[0] + QTY.value + QTY.gap, qtyY, QTY.button, QTY.button];
  const max: Rect = [plus[0] + QTY.button + QTY.gap, qtyY, QTY.max, QTY.button];
  const problemY = qtyY + QTY.button + 4;
  const detailH = problemY + SHOP_LINE_HEIGHT + 10 - detailY;
  const detail: Rect = [FRAME, detailY, inner, detailH];
  const button: Rect = [w - FRAME - PAD - BUTTON.width, detailY + detailH - 10 - BUTTON.height, BUTTON.width, BUTTON.height];

  const footerY = detailY + detailH + GAP;
  const footer: Rect = [FRAME, footerY, inner, FOOTER];
  const close: Rect = [w - FRAME - 6 - CLOSE.width, footerY + Math.floor((FOOTER - CLOSE.height) / 2), CLOSE.width, CLOSE.height];
  const h = footerY + FOOTER + FRAME;
  const x = Math.max(0, Math.floor((screenWidth - w) / 2));
  const y = Math.max(0, Math.floor((screenHeight - h) / 2));
  return {
    window: [x, y, w, h],
    title,
    tabs: { buy, sell },
    panels: { list, detail },
    caption: { x: PAD, y: 8, rule: CAPTION - 6 },
    rows,
    pager: {
      prev: [w - FRAME - PAD - PAGER * 2 - 40, listY + 4, PAGER, 18],
      next: [w - FRAME - PAD - PAGER, listY + 4, PAGER, 18],
      textX: w - FRAME - PAD - PAGER - 20,
      textY: listY + 13,
    },
    row: { icon: [2, 2, SHOP_ROW_HEIGHT - 4, SHOP_ROW_HEIGHT - 4], textX: SHOP_ROW_HEIGHT + 8, nameY: 5, priceY: 22 },
    detail: {
      icon,
      textX: icon[0] + ICON + 10,
      nameY: icon[1] + 4,
      typeY: icon[1] + 23,
      descriptionY,
      priceY,
      qtyY,
      qty: { minus, value, plus, max, totalX: max[0] + QTY.max + 14 },
      problemY,
      textWidth: inner - PAD * 2,
      button,
    },
    footer,
    hint: { x: FRAME + PAD, y: footerY + Math.floor(FOOTER / 2) },
    bag: { right: close[0] - 12, y: footerY + Math.floor(FOOTER / 2) },
    close,
  };
}
