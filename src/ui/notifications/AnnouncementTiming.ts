/**
 * The centre-screen announcement (pure, unit-tested): how long it stays and how it fades. 5 s on screen in all - a
 * smooth fade in, fully visible, a smooth fade out - on the scene clock, so it always ends.
 */
export const ANNOUNCEMENT_TIMING = { totalMs: 5000, fadeInMs: 400, fadeOutMs: 600 } as const;

/** Smooth step 0..1 (ease in and out). */
const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Opacity at `ageMs` since it appeared: 0 -> 1 over the fade in, 1 while shown, 1 -> 0 over the fade out, 0 afterwards. */
export function announcementAlpha(ageMs: number, timing: { totalMs: number; fadeInMs: number; fadeOutMs: number } = ANNOUNCEMENT_TIMING): number {
  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs >= timing.totalMs) return 0;
  if (ageMs < timing.fadeInMs) return smooth(ageMs / timing.fadeInMs);
  const left = timing.totalMs - ageMs;
  if (left < timing.fadeOutMs) return smooth(left / timing.fadeOutMs);
  return 1;
}

/** Over: it can be removed. */
export function announcementDone(ageMs: number, timing: { totalMs: number } = ANNOUNCEMENT_TIMING): boolean {
  return !Number.isFinite(ageMs) || ageMs >= timing.totalMs;
}

export interface AnnouncementLayout {
  /** Panel rectangle (whole pixels), centred horizontally, its middle a little above the screen centre. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Width the text may wrap to. */
  textWidth: number;
}

export const ANNOUNCEMENT_BOX = { maxWidth: 460, margin: 16, padX: 18, padY: 12, centreY: 0.4 } as const;

/** Text wrap width for a view: the box never leaves the screen (narrow mobile views included). */
export function announcementTextWidth(viewWidth: number): number {
  return Math.max(120, Math.min(ANNOUNCEMENT_BOX.maxWidth, viewWidth - ANNOUNCEMENT_BOX.margin * 2) - ANNOUNCEMENT_BOX.padX * 2);
}

/** The panel around a text block of the given size. */
export function announcementLayout(viewWidth: number, viewHeight: number, textWidth: number, textHeight: number): AnnouncementLayout {
  const width = Math.ceil(textWidth) + ANNOUNCEMENT_BOX.padX * 2;
  const height = Math.ceil(textHeight) + ANNOUNCEMENT_BOX.padY * 2;
  const x = Math.round((viewWidth - width) / 2);
  const y = Math.max(ANNOUNCEMENT_BOX.margin, Math.round(viewHeight * ANNOUNCEMENT_BOX.centreY - height / 2));
  return { x, y, width, height, textWidth: announcementTextWidth(viewWidth) };
}
