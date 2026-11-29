/**
 * The mobile Interact (action) button while conversations happen - pure, unit-tested.
 *
 * - No conversation open: the button does what it always does (talk to the NPC in reach, else attack).
 * - A conversation open: the button is the conversation's NEXT (the same step as a tap on the window).
 * - The conversation asks a question: nothing - an answer must be tapped.
 * - Taps closer together than DIALOGUE_NEXT_GAP_MS go on one line only (a double tap never skips a line).
 * - Right after a conversation closed (DIALOGUE_REOPEN_GUARD_MS), the button does nothing, so the tap that finished
 *   it - or a second one just after - never opens the same conversation again.
 */
export const DIALOGUE_NEXT_GAP_MS = 250;
export const DIALOGUE_REOPEN_GUARD_MS = 500;

export type InteractStep = 'next' | 'choose' | 'wait' | 'ignore' | 'action';

export interface InteractState {
  /** A conversation (not a tutorial guide line) is open. */
  dialogueOpen: boolean;
  /** Its answers are shown. */
  choicesShown: boolean;
  nowMs: number;
  /** When the button last went on a line (-Infinity: never). */
  lastNextMs: number;
  /** When a conversation last closed (-Infinity: never). */
  closedAtMs: number;
}

export function interactStep(s: InteractState): InteractStep {
  if (s.dialogueOpen) {
    if (s.choicesShown) return 'choose';
    return s.nowMs - s.lastNextMs < DIALOGUE_NEXT_GAP_MS ? 'wait' : 'next';
  }
  return s.nowMs - s.closedAtMs < DIALOGUE_REOPEN_GUARD_MS ? 'ignore' : 'action';
}
