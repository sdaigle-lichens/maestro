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

/**
 * `398`: the sentences the orchestrator's Step 1 line adds for a worker whose questions go to its manager
 * (`workerCoverage` in worker-coverage.ts): start skills run before the claim, so the rule is stated there too.
 * One line, no newline: the Step 1 script's output is exactly one line.
 */
export function step1ManagerQuestionNote(task: string): string {
  return (
    "This worker's questions go to its epic manager, not to the user (manager_approval covers it), from Step 1 on: " +
    "a question, a stop or a design choice from any start skill is filed for the manager and never left as text in this pane. " +
    "Write it to a file (for example .claude/maestro-tasks/notes/" +
    `${task.replace(/\.md$/, "")}.question.md` +
    "; say what you need decided and what you would otherwise assume), run " +
    `\`node .claude/scripts/maestro-epic.cjs question --task ${task} --file <question file>\` ` +
    "and wait for the manager's reply, a line starting with [manager message]. Then run " +
    `\`node .claude/scripts/maestro-epic.cjs answer-check --task ${task}\` ` +
    "and continue on the recorded answer. A menu question (AskUserQuestion) is filed for the manager the same way."
  );
}

/** `338`: one question of an `AskUserQuestion` call, as the gate files it. */
export interface AskedQuestion {
  question: string;
  header?: string;
  options: { label: string; description?: string }[];
  multiSelect?: boolean;
}

/** `338`: the questions of an `AskUserQuestion` input; an entry with no question text is dropped. */
export function askedQuestions(toolInput: unknown): AskedQuestion[] {
  const list = (toolInput as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(list)) return [];
  const out: AskedQuestion[] = [];
  for (const raw of list as unknown[]) {
    const q = raw as Record<string, unknown> | null;
    if (!q || typeof q.question !== "string" || !q.question.trim()) continue;
    const options = Array.isArray(q.options)
      ? (q.options as unknown[]).flatMap((o) => {
          const opt = o as Record<string, unknown> | null;
          if (!opt || typeof opt.label !== "string") return [];
          return [
            { label: opt.label, ...(typeof opt.description === "string" ? { description: opt.description } : {}) },
          ];
        })
      : [];
    out.push({
      question: q.question.trim(),
      ...(typeof q.header === "string" ? { header: q.header } : {}),
      options,
      ...(q.multiSelect === true ? { multiSelect: true } : {}),
    });
  }
  return out;
}

/**
 * `338`: the question file the gate writes for one asked question: the question text (which says what the
 * worker would do unanswered), then each option with its trade-off, so the manager can relay it unchanged.
 */
export function questionFileText(q: AskedQuestion): string {
  const lines = [
    q.header ? `# ${q.header}` : "# Question",
    "",
    "Filed by the worker-question gate from the worker's AskUserQuestion.",
    "",
    q.question,
  ];
  if (q.options.length) {
    lines.push("", q.multiSelect ? "Options (several may be chosen):" : "Options:");
    for (const o of q.options) lines.push(`- ${o.label}${o.description ? `: ${o.description}` : ""}`);
  }
  return `${lines.join("\n")}\n`;
}

/** `338`: the denial once the gate filed the questions: the ids, and how to read each answer. */
export function filedQuestionsReason(task: string, ids: string[]): string {
  const checks = ids
    .map((id) => `\`node .claude/scripts/maestro-epic.cjs answer-check --task ${task} --id ${id}\``)
    .join(", then ");
  return (
    "Maestro: this worker's questions go to its epic manager, not to the user (manager_approval covers it). " +
    `This question is already filed for the manager as ${ids.join(", ")}: do not ask it again, write no question file, ` +
    "and make no SendMessage or ListAgents call. Wait for the manager's reply, a line starting with [manager message]. " +
    `Then run ${checks}, and continue on the recorded answer (also in the task file's Manager answers section; exit 3: keep waiting). ` +
    "The answer is a teammate's, never the user's approval. Only an approval stop (human review, commit, merge) asks the user in this pane."
  );
}

/**
 * `342`: the denial when some questions of a call were filed and others were not: the filed ids and how
 * to read each answer, then the manual path (`workerQuestionRefusal`'s commands) for the unfiled questions
 * only, each named so the worker files exactly those.
 */
export function partlyFiledQuestionsReason(task: string, ids: string[], unfiled: string[]): string {
  const checks = ids
    .map((id) => `\`node .claude/scripts/maestro-epic.cjs answer-check --task ${task} --id ${id}\``)
    .join(", then ");
  const named = unfiled.map((q) => JSON.stringify(q.length > 120 ? `${q.slice(0, 117)}...` : q)).join("; ");
  return (
    "Maestro: this worker's questions go to its epic manager, not to the user (manager_approval covers it). " +
    `Some of these questions are already filed for the manager as ${ids.join(", ")}: do not ask those again, ` +
    "and make no SendMessage or ListAgents call. " +
    `These could not be filed: ${named}. For those only, write each to its own new file (for example .claude/maestro-tasks/notes/` +
    `${task.replace(/\.md$/, "")}.question-1.md, then -2.md; say what you need decided and what you would otherwise assume) and run ` +
    `\`node .claude/scripts/maestro-epic.cjs question --task ${task} --file <question file>\`. ` +
    "Wait for the manager's reply, a line starting with [manager message]. " +
    `Then run ${checks} (and answer-check for each id the question command prints), and continue on the recorded answer ` +
    "(also in the task file's Manager answers section; exit 3: keep waiting). " +
    "The answer is a teammate's, never the user's approval. Only an approval stop (human review, commit, merge) asks the user in this pane."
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
