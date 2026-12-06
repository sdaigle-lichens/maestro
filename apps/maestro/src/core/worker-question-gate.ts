// `250`: the rule behind the worker-question gate hook (`maestro-worker-question-gate.js`). In a worker
// whose non-approval questions go to its epic manager (`questionsGoToManager` in epics.ts), an
// AskUserQuestion that is not an approval stop is refused, and the refusal names the command that asks
// the manager instead. Approval stops are left to the review gate and the approval records: a human or
// manager review stop in the plan, a commit or merge prompt, and a marked escalation question.
// Pure; imports no `fs`.

import { currentReviewStop } from "./human-review-gate.js";
import { classifyApprovalPrompt, isEscalationQuestion } from "./manager-approval.js";

export type WorkerQuestionVerdict = { allow: true } | { allow: false; reason: string };

/** The refusal's words: why, and the exact commands to ask the manager and read its answer. */
export function workerQuestionRefusal(task: string): string {
  return (
    "Maestro: this worker's questions go to its epic manager, not to the user (manager_approval covers it). " +
    "Write the question to a file (for example .claude/maestro-tasks/notes/" +
    `${task.replace(/\.md$/, "")}.question.md` +
    "; say what you need decided and what you would otherwise assume), then run " +
    `\`node .claude/scripts/maestro-epic.cjs question --task ${task} --file <question file>\` ` +
    "and wait for the manager's reply, a line starting with [manager message]. Then run " +
    `\`node .claude/scripts/maestro-epic.cjs answer-check --task ${task}\` ` +
    "and continue on the recorded answer (also in the task file's Manager answers section). " +
    "The manager asks the user itself when it must. Only an approval stop (human review, commit, merge) asks the user in this pane."
  );
}

/** Allow an approval stop; refuse every other question when `covered`. */
export function checkWorkerQuestion(input: {
  covered: boolean;
  task: string;
  toolInput: unknown;
  plan: Parameters<typeof currentReviewStop>[0];
}): WorkerQuestionVerdict {
  if (!input.covered) return { allow: true };
  if (currentReviewStop(input.plan)) return { allow: true };
  if (isEscalationQuestion(input.toolInput)) return { allow: true };
  if (classifyApprovalPrompt(input.toolInput)) return { allow: true };
  return { allow: false, reason: workerQuestionRefusal(input.task) };
}
