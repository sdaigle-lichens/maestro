// `266`: the rule behind the manager question gate hook (`maestro-manager-question-gate.js`). With the
// project's `manager_plain_questions` setting on, an epic manager asks the user every question as plain
// marked text, never the question menu; an AskUserQuestion from its session is refused and the refusal
// says how to ask instead. The one thing that stays a menu is what the human-review gate owns: the marked
// approval-escalation question (its own recognition, `isEscalationQuestion`), because that gate signs a user approval only
// from a menu answer. Pure; imports no `fs`.

import { isEscalationQuestion } from "./manager-approval.js";

/**
 * The first line of every plain question an epic manager asks. One constant, owned by task 266: the
 * rail and the /maestro page read it to tell a question from a status update.
 */
export const MANAGER_QUESTION_MARKER = "[maestro-question]";

export type ManagerQuestionVerdict = { allow: true } | { allow: false; reason: string };

/** The refusal's words: why, and the exact plain format to ask in. */
export function managerQuestionRefusal(): string {
  return (
    "Maestro: this project has manager_plain_questions on, so the epic manager asks the user in plain text, " +
    "not with the question menu. Ask again as an ordinary message, in this order: " +
    `(1) the marker line ${MANAGER_QUESTION_MARKER} on a line of its own; ` +
    "(2) the question; (3) the options as a numbered list; (4) one line inviting the user to answer with a " +
    "number or in their own words; then end your turn and wait. While the question is unanswered, restate it " +
    "(or say it is still open) at the end of every later turn, so a report you handle in between never buries it. " +
    "This applies to every skill you run in this session. Only a question carrying the approval-escalation marker " +
    "(the one approval-escalate prints) still uses the menu."
  );
}

/** Allow when the setting is off, the session is not an epic's manager, or the question carries the approval-escalation marker. */
export function checkManagerQuestion(input: {
  isManager: boolean;
  enabled: boolean;
  toolInput: unknown;
}): ManagerQuestionVerdict {
  if (!input.enabled || !input.isManager) return { allow: true };
  if (isEscalationQuestion(input.toolInput)) return { allow: true };
  return { allow: false, reason: managerQuestionRefusal() };
}
