import type { ClassId } from '../classes/ClassDefinitions';
import type { NpcId } from '../npcs/NpcDefinition';
import type { DialogueId } from './Dialogues';

/**
 * The class-change NPCs (data, pure, unit-tested): a greeting that ends in a question, and one short reply per
 * answer. An answer with `changesTo` changes the player's class when its reply ends (classes/ClassChange decides who
 * may) and is only offered to a player who may change now - everyone else gets the other answers.
 *
 * Simple on purpose: no quest, no trial. A longer class-change story later replaces `greeting` / `reply` with its own
 * dialogues, or adds answers, without touching the scene.
 */
export interface ClassChangeAnswer {
  /** i18n key of the answer button. */
  label: string;
  /** What the NPC says to it; the talk ends after it. */
  reply: DialogueId;
  /** The class this answer changes the player to, when its reply ends. */
  changesTo?: ClassId;
}

export interface ClassChangeTalk {
  npcId: NpcId;
  /** Lines up to and including the question. */
  greeting: DialogueId;
  /** The step (0-based) of `greeting` that asks the question. */
  questionStep: number;
  answers: readonly ClassChangeAnswer[];
}

export const CLASS_CHANGE_TALKS: readonly ClassChangeTalk[] = [
  {
    npcId: 'vanguard_instructor',
    greeting: 'vanguard_instructor_greeting',
    questionStep: 0,
    answers: [
      { label: 'dialogueChoices.becomeVanguard', reply: 'vanguard_instructor_accept', changesTo: 'vanguard' },
      { label: 'dialogueChoices.niceSky', reply: 'vanguard_instructor_sky' },
    ],
  },
];

/** The class-change talk of an NPC (always talkable), or null. */
export function classChangeTalkOf(npcId: string): ClassChangeTalk | null {
  return CLASS_CHANGE_TALKS.find((t) => t.npcId === npcId) ?? null;
}

/**
 * The answers offered now: a class-change answer only to a player who may change to that class (`mayChangeTo` also
 * lets a player through whose only problem is a full bag - the scene says so when the answer is chosen).
 */
export function offeredAnswers(talk: ClassChangeTalk, mayChangeTo: (classId: ClassId) => boolean): ClassChangeAnswer[] {
  return talk.answers.filter((a) => !a.changesTo || mayChangeTo(a.changesTo));
}
