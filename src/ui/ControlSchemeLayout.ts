import { CONTROL_SCHEMES } from '../settings/ControlScheme';

/**
 * The first-time control selection window - pure layout (UI pixels), unit-tested: two option cards, one above the
 * other, and a note below them. Fits the room every window has (UiScale WINDOW_SPACE).
 */
export const CONTROL_WINDOW = {
  width: 500,
  pad: 20,
  cardsTop: 50,
  cardHeight: 74,
  cardGap: 10,
  noteGap: 12,
  noteHeight: 12,
} as const;

export type CardRect = [x: number, y: number, width: number, height: number];

/** The card of each scheme inside the window, in CONTROL_SCHEMES order. */
export function controlCardRects(): CardRect[] {
  const { width, pad, cardsTop, cardHeight, cardGap } = CONTROL_WINDOW;
  return CONTROL_SCHEMES.map((_, i) => [pad, cardsTop + i * (cardHeight + cardGap), width - pad * 2, cardHeight]);
}

/** Height of the whole window. */
export function controlWindowHeight(): number {
  const { cardsTop, cardHeight, cardGap, noteGap, noteHeight, pad } = CONTROL_WINDOW;
  return cardsTop + CONTROL_SCHEMES.length * (cardHeight + cardGap) - cardGap + noteGap + noteHeight + pad;
}
