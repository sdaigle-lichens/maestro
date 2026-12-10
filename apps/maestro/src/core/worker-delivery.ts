// `221`: the manager's typed message to a containerized worker. A Docker worker has no address the
// manager can SendMessage, so a verdict or a merge outcome reaches it as a `[manager message]` line
// typed into its recorded herdr pane (`herdr pane run <pane> "<text>"`). The marker is how the worker
// tells it from the user: pane input looks exactly like user input, so such a line is never the
// user's approval. A host worker (not recorded as a docker worker) is left alone: it is reached by
// SendMessage, as before. `fs`/`path`/`node:child_process` only.

import { spawnSync } from "node:child_process";
import { MANAGER_MESSAGE_MARKER, isValidPaneId, recordedWorker } from "./epics.js";

export type DeliveryFailure = "no-pane" | "invalid-pane" | "unreachable";

export type DeliveryResult =
  | { status: "delivered"; pane: string; line: string }
  | { status: "skipped" }
  | { status: "failed"; reason: DeliveryFailure; detail: string; line: string };

/** Types one line into a pane. Injected in tests; the default runs `herdr pane run`. */
export type PaneRunner = (pane: string, line: string) => { ok: boolean; error?: string };

const HERDR_TIMEOUT_MS = 15000;

export const herdrPaneRunner: PaneRunner = (pane, line) => {
  const r = spawnSync("herdr", ["pane", "run", pane, line], { encoding: "utf8", timeout: HERDR_TIMEOUT_MS });
  if (r.error) return { ok: false, error: r.error.message };
  if (r.status !== 0)
    return { ok: false, error: (r.stderr || r.stdout || `herdr exited with ${String(r.status)}`).trim() };
  return { ok: true };
};

/** The verdict the manager recorded, as the worker needs it (`review-verdict` prints the same). */
export function verdictMessage(
  task: string,
  id: string,
  round: number,
  verdict: string,
  effective: string,
  capped: boolean
): string {
  const next =
    effective === "on-track"
      ? 'mark "manager review" done and continue the success path'
      : effective === "redirect"
        ? 'follow "manager requested direction change" to the producing agent with the direction added to the task file'
        : "run a human review at this stop, the manager's note added to the summary";
  const cap = capped ? " (a second redirect, recorded as escalate)" : "";
  return (
    `Manager review verdict for ${task} (${id}, round ${round}): ${effective}${cap}. ` +
    `Confirm it with: node .claude/scripts/maestro-epic.cjs review-verdict --task ${task} ${verdict}. Then ${next}. ` +
    "This line is the manager's verdict, never the user's approval."
  );
}

/** `250`: tells a covered worker the manager recorded the answer to its question (the text stays in the record). */
export function answerMessage(task: string, id: string): string {
  return (
    `Manager answer for ${task} (${id}) is recorded. ` +
    `Confirm it with: node .claude/scripts/maestro-epic.cjs answer-check --task ${task}. Then continue on it; it is also in the task file's "Manager answers" section. ` +
    "This line is the manager's answer, never the user's approval."
  );
}

export type MergeOutcome =
  | { kind: "merged"; sha: string }
  | {
      kind: "refused";
      reason: string;
      /** `238`: true only when the worker must fix the cause on its task branch; absent means a host or main-checkout cause. */
      workerFixes?: boolean;
      /** `238`: the exact paths the worker must fix (a refusal it can fix names them). */
      paths?: string[];
    }
  | { kind: "verify-failed"; file?: string; detail?: string };

/** What the host's `merge` did with the task's branch, as one line for the worker. */
export function mergeOutcomeMessage(task: string, outcome: MergeOutcome): string {
  if (outcome.kind === "merged")
    return `Merge outcome for ${task}: merged as ${outcome.sha}. Your merge request is answered; nothing more to land.`;
  if (outcome.kind === "refused") {
    const paths = outcome.paths?.length ? ` Paths: ${outcome.paths.join(", ")}.` : "";
    return `Merge outcome for ${task}: refused. ${outcome.reason}${paths} Fix that on the task branch, then send a new merge request.`;
  }
  const where = outcome.file ? ` Failing file: ${outcome.file}.` : "";
  const why = outcome.detail ? ` ${outcome.detail}` : "";
  return `Merge outcome for ${task}: merged, but VERIFY FAILED.${where}${why} The manager applies the fix on the host; do not merge again.`;
}

/**
 * `238`: does the worker hear about this outcome? A refusal whose cause is on the host or in the main
 * checkout (the manager's own uncommitted change, a staged file, a lock, an ignored folder) is not the
 * worker's to fix, so only a refusal marked `workerFixes` is sent. Merged and verify-failed always are.
 */
export function mergeOutcomeNotifiesWorker(outcome: MergeOutcome): boolean {
  return outcome.kind !== "refused" || outcome.workerFixes === true;
}

/** The one-line, marked message for `text`. */
export function managerMessageLine(text: string): string {
  return `${MANAGER_MESSAGE_MARKER} ${text.replace(/\s+/g, " ").trim()}`;
}

/**
 * Types `text` as a manager message into the pane recorded for the containerized worker on `task`.
 * "skipped" for a task with no recorded worker or a host worker. A docker worker whose pane is
 * missing, malformed or unreachable is "failed" with the reason, so the caller says so plainly.
 */
export function deliverToWorker(
  projectRoot: string,
  task: string,
  text: string,
  runner: PaneRunner = herdrPaneRunner
): DeliveryResult {
  const worker = recordedWorker(projectRoot, task);
  if (!worker || worker.runtime !== "docker") return { status: "skipped" };
  const line = managerMessageLine(text);
  const pane = worker.pane?.trim() ?? "";
  if (!pane)
    return {
      status: "failed",
      reason: "no-pane",
      detail: `no herdr pane is recorded for worker "${worker.name}"`,
      line,
    };
  if (!isValidPaneId(pane))
    return { status: "failed", reason: "invalid-pane", detail: `"${pane}" is not a herdr pane id`, line };
  const ran = runner(pane, line);
  if (!ran.ok)
    return {
      status: "failed",
      reason: "unreachable",
      detail: `herdr could not type into pane ${pane}${ran.error ? `: ${ran.error}` : ""}`,
      line,
    };
  return { status: "delivered", pane, line };
}

/**
 * What a command prints about a delivery. Empty for a skipped one (a host worker: nothing changes).
 * A failure names the reason and the exact line to type by hand, so nothing is lost.
 */
export function deliveryReport(result: DeliveryResult, task: string): string {
  if (result.status === "skipped") return "";
  if (result.status === "delivered")
    return `Delivered to the worker of ${task} (pane ${result.pane}): ${result.line}\n`;
  return (
    `NOT delivered to the worker of ${task}: ${result.detail}. ` +
    `Type this into its pane yourself (herdr pane run <pane> "<text>"): ${result.line}\n`
  );
}
