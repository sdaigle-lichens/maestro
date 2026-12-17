// `221`: the manager's typed message to a containerized worker. A Docker worker has no address the
// manager can SendMessage, so a verdict or a merge outcome reaches it as a `[manager message]` line
// typed into its recorded herdr pane (`herdr pane run <pane> "<text>"`). The marker is how the worker
// tells it from the user: pane input looks exactly like user input, so such a line is never the
// user's approval. A host worker (not recorded as a docker worker) is left alone: it is reached by
// SendMessage, as before. `280`: the same recorded pane is closed here once a Docker worker's task is
// merged (`closeWorkerPane`). `fs`/`path`/`node:child_process` only.

import { spawnSync } from "node:child_process";
import path from "node:path";
import {
  MANAGER_MESSAGE_MARKER,
  isValidPaneId,
  listEpics,
  mergeRuntimeOf,
  readEpicState,
  recordedWorker,
} from "./epics.js";
import { readTaskTracker } from "./tasks.js";
import { UNREADABLE_LAUNCH_FIX } from "./merge-trust.js";
import { shellQuoteAlways } from "./runtime-helpers.js";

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

// ------------------------------------------------------- closing a finished worker's pane (`280`)

/**
 * Closes one pane by id. `answered` is true when herdr itself refused (a JSON error, or a usage error):
 * running the same command outside the sandbox would refuse again. False means herdr was not reached.
 */
export type PaneCloser = (pane: string) => { ok: boolean; answered?: boolean; error?: string };

/** herdr prints a server error as JSON with an `error` object; anything else is not its answer. */
function herdrError(output: string): string | null {
  try {
    const error = (JSON.parse(output) as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    if (!error) return null;
    return [error.code, error.message].filter((v) => typeof v === "string" && v).join(": ") || "unknown error";
  } catch {
    return null;
  }
}

const HERDR_USAGE_EXIT = 2;

export const herdrPaneCloser: PaneCloser = (pane) => {
  const r = spawnSync("herdr", ["pane", "close", pane], { encoding: "utf8", timeout: HERDR_TIMEOUT_MS });
  if (r.error) return { ok: false, answered: false, error: r.error.message };
  if (r.status === 0) return { ok: true };
  const output = (r.stderr || r.stdout || "").trim();
  const refused = herdrError(output);
  return {
    ok: false,
    answered: refused !== null || r.status === HERDR_USAGE_EXIT,
    error: refused ?? (output || `herdr exited with ${String(r.status)}`),
  };
};

/**
 * `280`: the one pane form `herdr pane close` is given, as checked on herdr 0.9.5 (`w9:p47`). Stricter
 * than the shared `isValidPaneId` on purpose: a close ends a session, and the epic state is writable
 * from a container, so a word herdr might resolve to some other pane (`focused`, `all`, `1`) never
 * reaches it. Another form falls back to asking the user.
 */
const HERDR_PANE_ID = /^w\d+:p\d+$/;

export function isHerdrPaneId(pane: string): boolean {
  return HERDR_PANE_ID.test(pane);
}

export type CloseRefusal =
  | "host-worker"
  | "unreadable-launch"
  | "already-finished"
  | "not-merged"
  | "no-pane"
  | "invalid-pane"
  | "own-pane"
  | "shared-pane"
  | "not-in-herdr"
  | "refused"
  | "unreachable";

export type CloseResult =
  { status: "closed"; pane: string } | { status: "not-closed"; reason: CloseRefusal; detail: string; pane?: string };

/** Another unfinished worker, in any epic, recorded on the same pane. */
function otherWorkerOnPane(projectRoot: string, slug: string, name: string, pane: string): string | null {
  for (const epic of listEpics(projectRoot)) {
    const other = (readEpicState(projectRoot, epic)?.workers ?? []).find(
      (w) => !w.finished_at && w.pane?.trim() === pane && !(epic === slug && w.name === name)
    );
    if (other) return other.name;
  }
  return null;
}

/**
 * `280`: closes the herdr pane recorded for a Docker worker whose task is merged, so the manager needs no
 * user step before `finish-worker`. Only that recorded pane, by its id. A host worker is never closed. It
 * changes no record, and throws for an unknown epic or worker. Closing ends the worker's session, so the
 * pane must belong to nobody else: not to the calling manager, and not to another unfinished worker.
 */
export function closeWorkerPane(
  projectRoot: string,
  slug: string,
  name: string,
  closer: PaneCloser = herdrPaneCloser,
  env: Record<string, string | undefined> = process.env
): CloseResult {
  const state = readEpicState(projectRoot, slug);
  if (!state) throw new Error(`no epic "${slug}"`);
  const worker = state.workers.find((w) => w.name === name);
  if (!worker) throw new Error(`epic "${slug}" has no worker "${name}"`);

  const pane = worker.pane?.trim() ?? "";
  const no = (reason: CloseRefusal, detail: string): CloseResult => ({
    status: "not-closed",
    reason,
    detail,
    ...(pane ? { pane } : {}),
  });

  if (worker.finished_at) return no("already-finished", `it was already finished at ${worker.finished_at}`);
  if (worker.runtime !== "docker") return no("host-worker", "it is not recorded as a Docker worker");
  // The epic state is writable from a container; a host launch record that says `host` wins over it.
  // A launch record that cannot be read never passes: it refuses, as the merge does.
  const runtime = worker.task ? mergeRuntimeOf(projectRoot, worker.task, env) : null;
  if (runtime?.runtime === "host")
    return no("host-worker", "the host's launch record says its task ran in a host session");
  if (runtime?.runtime === "unreadable") return no("unreadable-launch", runtime.why);

  const task = worker.task ? path.basename(worker.task) : null;
  const tracked = task ? readTaskTracker(projectRoot)[task] : undefined;
  if (tracked?.landing?.result !== "merged" || tracked.unmerged)
    return no("not-merged", task ? `${task} is not recorded as merged` : "no task is recorded for it");

  if (!pane) return no("no-pane", "no herdr pane is recorded for it");
  if (!isHerdrPaneId(pane))
    return no("invalid-pane", `the recorded pane "${pane}" is not an explicit herdr pane id (w<n>:p<n>)`);
  if (env.HERDR_ENV !== "1") return no("not-in-herdr", "this session does not run inside herdr");
  if (env.HERDR_PANE_ID?.trim() === pane) return no("own-pane", `pane ${pane} is this session's own pane`);
  const other = otherWorkerOnPane(projectRoot, slug, name, pane);
  if (other) return no("shared-pane", `pane ${pane} is also recorded for the unfinished worker "${other}"`);

  const ran = closer(pane);
  if (ran.ok) return { status: "closed", pane };
  const why = ran.error ? `: ${ran.error}` : "";
  return ran.answered
    ? no("refused", `herdr refused to close pane ${pane}${why}`)
    : no("unreachable", `herdr could not be reached to close pane ${pane}${why}`);
}

/** What `close-worker` prints: the next step after a close, else why not and what to do instead. */
export function closeReport(result: CloseResult, slug: string, name: string): string {
  const finish = `node .claude/scripts/maestro-epic.cjs finish-worker ${shellQuoteAlways(slug)} ${shellQuoteAlways(name)}`;
  const prune = "node .claude/scripts/maestro-worker-runtime.cjs prune";
  if (result.status === "closed")
    return `Closed herdr pane ${result.pane} of worker "${name}". Now run finish-worker, then prune:\n${finish}\n${prune}\n`;

  const head = `NOT closed, worker "${name}": ${result.detail}. Nothing was recorded.`;
  if (result.reason === "already-finished") return `${head} There is nothing to close. Run the prune:\n${prune}\n`;
  if (result.reason === "not-merged")
    return `${head} Closing it would end a worker that may still have work to land. Finish the merge first (or record a hand merge with mark-merged).\n`;
  if (result.reason === "unreachable" && result.pane)
    return (
      `${head} Do not retry. Give the user this one command:\n` +
      `! herdr pane close ${shellQuoteAlways(result.pane)} && ${finish} && ${prune}\n`
    );
  if (result.reason === "unreadable-launch")
    return (
      `${head} ${UNREADABLE_LAUNCH_FIX}. Do not retry before that. If the user does not want to update now, ask them to stop the session in its herdr tab, and ` +
      `only once they confirm, run finish-worker, then prune:\n${finish}\n${prune}\n`
    );
  const unproven =
    result.reason === "refused"
      ? " A pane herdr does not find is no proof that the session stopped: a moved pane gets a new id."
      : "";
  return (
    `${head}${unproven} Tell the user why and ask them to stop the session in its herdr tab. ` +
    `Only once they confirm, run finish-worker, then prune:\n${finish}\n${prune}\n`
  );
}
