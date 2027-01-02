// `221`: the manager's typed message to a containerized worker. A Docker worker has no address the
// manager can SendMessage, so a verdict or a merge outcome reaches it as a `[manager message]` line
// typed into its recorded herdr pane (`herdr pane run <pane> "<text>"`). The marker is how the worker
// tells it from the user: pane input looks exactly like user input, so such a line is never the
// user's approval. A host worker (not recorded as a docker worker) is left alone: it is reached by
// SendMessage, as before. `280`: the same recorded pane is closed here once a Docker worker's task is
// merged (`closeWorkerPane`). `326`: the manager's own free-form message goes through `sendToWorker`
// (`maestro-epic.cjs send`), never a `herdr pane run` the manager types itself: the approval guard reads
// that quoted text as a command and refuses it. A delivery that fails hands the user one `!` line.
// `fs`/`path`/`node:child_process` only.

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import {
  MANAGER_MESSAGE_MARKER,
  epicOfTask,
  isValidPaneId,
  listManagerScopes,
  listManagerScopesStrict,
  mergeRuntimeOf,
  readEpicState,
  readScopeWorkersStrict,
  recordedWorker,
  type EpicWorker,
} from "./epics.js";
import { readTaskTracker } from "./tasks.js";
import { MANAGER_VERDICT_LINE_HEAD } from "./manager-review-label.js";
import { projectKeyFor } from "./manager-approval.js";
import { launchesDir, readLaunchRecord, resolveMergeRuntime, UNREADABLE_LAUNCH_FIX } from "./merge-trust.js";
import { shellQuoteAlways } from "./runtime-helpers.js";
import { isContainerWorker } from "./worker-runtime.js";

/** `338`: `finished`, `own-pane` and `shared-pane` are the checks `sendToWorker` makes; a delivery makes them too. */
export type DeliveryFailure = "no-pane" | "invalid-pane" | "unreachable" | "finished" | "own-pane" | "shared-pane";

export type DeliveryResult =
  | { status: "delivered"; pane: string; line: string }
  | { status: "skipped" }
  | { status: "failed"; reason: DeliveryFailure; detail: string; line: string; pane?: string };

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
  capped: boolean,
  note?: string
): string {
  const next =
    effective === "on-track"
      ? 'mark "manager review" done with plan-step and act on the action line it prints (a RUN: line first, else the success path)'
      : effective === "redirect"
        ? 'follow "manager requested direction change" to the producing agent with the direction added to the task file'
        : "run a human review at this stop, the manager's note added to the summary";
  const cap = capped ? " (a second redirect, recorded as escalate)" : "";
  return (
    `${MANAGER_VERDICT_LINE_HEAD} ${task} (${id}, round ${round}): ${effective}${cap}. ` +
    `Confirm it with: node .claude/scripts/maestro-epic.cjs review-verdict --task ${task} ${verdict}. Then ${next}. ` +
    (note ? `Manager's note (review-verdict prints it too): ${note} ` : "") +
    "This line is the manager's verdict, never the user's approval."
  );
}

/** `250`: tells a covered worker the manager recorded the answer to its question (the text stays in the record). */
export function answerMessage(task: string, id: string): string {
  return (
    `Manager answer for ${task} (${id}) is recorded. ` +
    `Confirm it with: node .claude/scripts/maestro-epic.cjs answer-check --task ${task} --id ${id}. Then continue on it; it is also in the task file's "Manager answers" section. ` +
    "This line is the manager's answer, never the user's approval."
  );
}

/**
 * `338`: the line `approve` types to a Docker worker once the manager's decision is recorded. It names the
 * check to run; the record, never this line, is the approval.
 */
export function approvalDecisionMessage(task: string, stop: string, commit: string, decision: string): string {
  return (
    `Manager decision for the "${stop}" stop of ${task} at ${commit} is recorded (${decision}). ` +
    `Run: node .claude/scripts/maestro-epic.cjs approval-check --task ${task} --stop "${stop}" --commit ${commit}. ` +
    "Only the record that check reads is the approval, never this line."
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

const LEADING_MARKERS = /^\s*(?:\[manager message\]\s*)+/i;

/** `326`: `text` without the `[manager message]` marker(s) it may already start with, so it is never doubled. */
export function withoutManagerMarker(text: string): string {
  return text.replace(LEADING_MARKERS, "");
}

/**
 * `342`: the one pane check behind `deliverToWorker` and `sendToWorker`, in this order: a worker recorded
 * for `task` in its epic or task scope, not finished, recorded as a Docker worker, with a pane that is a
 * herdr pane id, that is neither this session's own pane nor recorded for another unfinished worker. Only
 * `ok` may be typed into. Each caller words the failure for its own output; none checks a pane itself.
 */
export type PaneCheck =
  | { ok: true; worker: EpicWorker; pane: string }
  | {
      ok: false;
      reason: "no-worker" | "finished" | "host-worker" | "no-pane" | "invalid-pane" | "own-pane" | "shared-pane";
      worker?: EpicWorker;
      pane?: string;
      /** For `own-pane` and `shared-pane`: why, naming the pane. */
      detail?: string;
    };

export function checkWorkerPane(
  projectRoot: string,
  task: string,
  env: Record<string, string | undefined> = process.env
): PaneCheck {
  const slug = epicOfTask(projectRoot, task);
  const worker = slug ? recordedWorker(projectRoot, task) : null;
  if (!slug || !worker) return { ok: false, reason: "no-worker" };
  if (worker.finished_at) return { ok: false, reason: "finished", worker };
  if (worker.runtime !== "docker") return { ok: false, reason: "host-worker", worker };
  const pane = worker.pane?.trim() ?? "";
  if (!pane) return { ok: false, reason: "no-pane", worker };
  if (!isValidPaneId(pane)) return { ok: false, reason: "invalid-pane", worker, pane };
  const refused = paneRefusal(projectRoot, slug, worker.name, pane, env);
  if (refused) return { ok: false, reason: refused.reason, worker, pane, detail: refused.detail };
  return { ok: true, worker, pane };
}

/**
 * Types `text` as a manager message into the pane recorded for the containerized worker on `task`.
 * "skipped" for a task with no recorded worker or a host worker. A docker worker whose pane is
 * missing, malformed or unreachable is "failed" with the reason, so the caller says so plainly.
 * `338`: a finished worker, this session's own pane, or a pane recorded for another unfinished worker is
 * "failed" too, with no pane in the result, so the hand-off never names that pane. `342`: the checks are
 * `checkWorkerPane`'s, shared with `sendToWorker`.
 */
export function deliverToWorker(
  projectRoot: string,
  task: string,
  text: string,
  runner: PaneRunner = herdrPaneRunner,
  env: Record<string, string | undefined> = process.env
): DeliveryResult {
  const check = checkWorkerPane(projectRoot, task, env);
  if (!check.ok) {
    const worker = check.worker;
    // A host worker, finished or not, is reached by SendMessage: nothing changes for it.
    if (!worker || worker.runtime !== "docker") return { status: "skipped" };
    const line = managerMessageLine(text);
    switch (check.reason) {
      case "finished":
        return {
          status: "failed",
          reason: "finished",
          detail: `worker "${worker.name}" is recorded as finished`,
          line,
        };
      case "no-pane":
        return {
          status: "failed",
          reason: "no-pane",
          detail: `no herdr pane is recorded for worker "${worker.name}"`,
          line,
        };
      case "invalid-pane":
        return {
          status: "failed",
          reason: "invalid-pane",
          detail: `"${check.pane ?? ""}" is not a herdr pane id`,
          line,
        };
      case "own-pane":
      case "shared-pane":
        // `338`: the refused pane is never named, so nobody types the line into it.
        return {
          status: "failed",
          reason: check.reason,
          detail:
            check.reason === "own-pane"
              ? "the pane recorded for this worker is this session's own pane"
              : "the pane recorded for this worker is also recorded for another unfinished worker",
          line,
        };
      default:
        return { status: "skipped" };
    }
  }
  const { pane } = check;
  const line = managerMessageLine(text);
  const ran = runner(pane, line);
  if (!ran.ok)
    return {
      status: "failed",
      reason: "unreachable",
      detail: `herdr could not type into pane ${pane}${ran.error ? `: ${ran.error}` : ""}`,
      line,
      pane,
    };
  return { status: "delivered", pane, line };
}

/**
 * `326`: what to do with a line that was NOT typed. Never a `herdr pane run` for the manager to run (the
 * approval guard refuses the quoted line as a command): one `!` command for the user when herdr could not
 * be reached on a usable pane, else the line for the user to type into the worker's own pane.
 */
function undeliveredHandOff(line: string, pane: string | undefined): string {
  if (pane)
    return `Do not retry. Give the user this one command:\n! herdr pane run ${shellQuoteAlways(pane)} ${shellQuoteAlways(line)}\n`;
  return `Give the user this line to type into the worker's own pane: ${line}\n`;
}

/**
 * What a command prints about a delivery. Empty for a skipped one (a host worker: nothing changes).
 * A failure names the reason and the exact line to type by hand, so nothing is lost.
 */
export function deliveryReport(result: DeliveryResult, task: string): string {
  if (result.status === "skipped") return "";
  if (result.status === "delivered")
    return `Delivered to the worker of ${task} (pane ${result.pane}): ${result.line}\n`;
  if (result.reason === "finished")
    return `NOT delivered to the worker of ${task}: ${result.detail}. Nothing was typed.\n`;
  // `338`: a refused pane is no place to type: the user finds the worker's real session first.
  if (result.reason === "own-pane" || result.reason === "shared-pane")
    return `NOT delivered to the worker of ${task}: ${result.detail}. Nothing was typed, and the recorded pane is not the worker's: do not type into it. Ask the user which pane the worker really runs in, and give them this line to type there: ${result.line}\n`;
  return `NOT delivered to the worker of ${task}: ${result.detail}. ${undeliveredHandOff(result.line, result.pane)}`;
}

// ------------------------------------------------------- the manager's free-form message (`326`)

export type SendRefusal =
  | "in-container"
  | "empty"
  | "no-worker"
  | "host-worker"
  | "no-pane"
  | "invalid-pane"
  | "own-pane"
  | "shared-pane"
  | "unreachable";

export type SendResult =
  | { status: "delivered"; worker: string; pane: string; line: string }
  | { status: "not-sent"; reason: SendRefusal; detail: string; worker?: string; pane?: string; line?: string };

/**
 * `326`: `maestro-epic.cjs send`. Types the manager's `text` as one `[manager message]` line into the pane
 * recorded for the Docker worker of `task`: a leading marker in `text` is dropped first, and whitespace is
 * folded to one line. Host only. It types nothing for a host worker (SendMessage reaches it), a worker
 * with no usable pane, or a pane that is this session's own or recorded for another unfinished worker (the
 * checks `close-worker` makes). Records nothing.
 */
export function sendToWorker(
  projectRoot: string,
  task: string,
  text: string,
  runner: PaneRunner = herdrPaneRunner,
  env: Record<string, string | undefined> = process.env
): SendResult {
  const base = path.basename(task);
  if (isContainerWorker(env))
    return {
      status: "not-sent",
      reason: "in-container",
      detail: "a manager message is sent by the manager on the host, never from a worker container",
    };
  const body = withoutManagerMarker(text).replace(/\s+/g, " ").trim();
  if (!body) return { status: "not-sent", reason: "empty", detail: "the message file holds no text" };
  // `342`: the same pane check as `deliverToWorker` (`checkWorkerPane`).
  const check = checkWorkerPane(projectRoot, task, env);
  const worker = check.worker;
  if (!worker || (!check.ok && (check.reason === "finished" || check.reason === "no-worker")))
    return { status: "not-sent", reason: "no-worker", detail: `no unfinished worker is recorded for ${base}` };
  const line = managerMessageLine(body);
  const pane = worker.pane?.trim() ?? "";
  const no = (reason: SendRefusal, detail: string): SendResult => ({
    status: "not-sent",
    reason,
    detail,
    worker: worker.name,
    line,
    ...(pane ? { pane } : {}),
  });
  if (!check.ok) {
    switch (check.reason) {
      case "host-worker":
        return no("host-worker", "it is not recorded as a Docker worker");
      case "no-pane":
        return no("no-pane", "no herdr pane is recorded for it");
      case "invalid-pane":
        return no("invalid-pane", `the recorded pane "${pane}" is not a herdr pane id`);
      case "own-pane":
      case "shared-pane":
        return no(check.reason, check.detail ?? `pane ${pane} is not this worker's alone`);
      default:
        return { status: "not-sent", reason: "no-worker", detail: `no unfinished worker is recorded for ${base}` };
    }
  }
  const ran = runner(pane, line);
  if (!ran.ok) return no("unreachable", `herdr could not type into pane ${pane}${ran.error ? `: ${ran.error}` : ""}`);
  return { status: "delivered", worker: worker.name, pane, line };
}

/** What `send` prints: never silent. Only "delivered" is a success; the caller exits non-zero otherwise. */
export function sendReport(result: SendResult, task: string): string {
  const base = path.basename(task);
  if (result.status === "delivered")
    return `Delivered to worker "${result.worker}" of ${base} (pane ${result.pane}): ${result.line}\n`;
  const who = result.worker ? `worker "${result.worker}" of ${base}` : base;
  const head = `NOT sent to ${who}: ${result.detail}. Nothing was typed.`;
  switch (result.reason) {
    case "host-worker":
      return `${head} A host worker is reached by SendMessage: send it the message that way.\n`;
    case "unreachable":
      return `${head} ${undeliveredHandOff(result.line ?? "", result.pane)}`;
    case "no-pane":
    case "invalid-pane":
    case "own-pane":
    case "shared-pane":
      return `${head} ${undeliveredHandOff(result.line ?? "", undefined)}`;
    default:
      return `${head}\n`;
  }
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
 * `280`: the one pane form `herdr pane close` is given: `w<id>:p<id>`, each id letters and digits only, as herdr
 * prints them (`w9:p47` on herdr 0.9.5; `wR:p3F`, `wR:p3M` later, `330`). Stricter
 * than the shared `isValidPaneId` on purpose: a close ends a session, and the epic state is writable
 * from a container, so a word herdr might resolve to some other pane (`focused`, `all`, `1`) never
 * reaches it. Another form falls back to asking the user.
 */
const HERDR_PANE_ID = /^w[A-Za-z0-9]+:p[A-Za-z0-9]+$/;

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

/** `280`, `326`: why a recorded pane is not this worker's alone: this session's own, or another worker's. */
function paneRefusal(
  projectRoot: string,
  slug: string,
  name: string,
  pane: string,
  env: Record<string, string | undefined>
): { reason: "own-pane" | "shared-pane"; detail: string } | null {
  if (env.HERDR_PANE_ID?.trim() === pane)
    return { reason: "own-pane", detail: `pane ${pane} is this session's own pane` };
  const other = otherWorkerOnPane(projectRoot, slug, name, pane);
  if (other)
    return { reason: "shared-pane", detail: `pane ${pane} is also recorded for the unfinished worker "${other}"` };
  return null;
}

/**
 * Another unfinished worker, in any epic or (`235`) task scope, recorded on the same pane. `442`: also the manager
 * page's worker tab check (`worker-conversation.ts`), so there is one shared-pane rule.
 */
export function otherWorkerOnPane(projectRoot: string, slug: string, name: string, pane: string): string | null {
  for (const epic of listManagerScopes(projectRoot)) {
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
    return no("invalid-pane", `the recorded pane "${pane}" is not an explicit herdr pane id (w<id>:p<id>)`);
  if (env.HERDR_ENV !== "1") return no("not-in-herdr", "this session does not run inside herdr");
  const shared = paneRefusal(projectRoot, slug, name, pane, env);
  if (shared) return no(shared.reason, shared.detail);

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

/**
 * `330`, `447`: whether the pinned, sandbox-exempt `finish-worker` may remove `name`'s task worktree and branch. A
 * fact that cannot be read refuses. For both runtimes: a worker recorded in the epic with its runtime, a host launch
 * record that can be read and does not disagree with it (a missing one is normal for a host worker: only the Docker
 * launcher writes one), and a task recorded as merged. A host worker's session is stopped by the user, so it also
 * needs `finished_at` (the plain `finish-worker` sets it once the user confirmed), and no unfinished worker recorded
 * for the same task in any epic or task scope (a relaunch under a new name). The epic's state is writable from a
 * sandboxed session, so that is a check against mistakes, not proof; what protects work is the caller's git proof of
 * the merge (`branch -d`, the ancestry check), the task's own worktree and no `--force`. The caller never runs a
 * project command.
 */
export function exemptFinishCheck(
  projectRoot: string,
  slug: string,
  name: string,
  env: Record<string, string | undefined> = process.env
):
  | { ok: true; task: string }
  | {
      ok: false;
      reason:
        | "no-worker"
        | "no-runtime"
        | "host-worker"
        | "docker-launch"
        | "unreadable-launch"
        | "not-merged"
        | StillRunning["reason"];
      detail: string;
    } {
  // A null entry before the worker's own stops the search: the file is refused as malformed, not searched past it.
  const worker = readEpicState(projectRoot, slug)?.workers.find((w) => w === null || w.name === name);
  if (!worker) {
    const read = readScopeWorkersStrict(projectRoot, slug);
    if (!read.ok && read.kind === "malformed")
      return {
        ok: false,
        reason: "unreadable-state",
        detail: `${read.detail}, so worker "${name}" cannot be checked`,
      };
  }
  if (!worker) return { ok: false, reason: "no-worker", detail: `epic "${slug}" records no worker "${name}"` };
  if (worker.runtime !== "docker" && worker.runtime !== "host")
    return {
      ok: false,
      reason: "no-runtime",
      detail: `worker "${name}" is recorded with no runtime (docker or host)`,
    };
  const task = worker.task ? path.basename(worker.task) : null;
  if (!task) return { ok: false, reason: "not-merged", detail: `no task is recorded for worker "${name}"` };
  // A host worker is held against its own record: an earlier Docker worker on the task is no disagreement.
  const runtime =
    worker.runtime === "host" ? hostWorkerRuntime(projectRoot, task, env) : mergeRuntimeOf(projectRoot, task, env);
  if (runtime.runtime === "unreadable") return { ok: false, reason: "unreadable-launch", detail: runtime.why };
  if (worker.runtime === "docker" && runtime.runtime === "host")
    return { ok: false, reason: "host-worker", detail: "the host's launch record says its task ran in a host session" };
  if (worker.runtime === "host") {
    if (runtime.runtime === "docker")
      return {
        ok: false,
        reason: "docker-launch",
        detail: dockerLaunchDetail(name, runtime.why),
      };
    const running = hostTaskStillRunning(projectRoot, slug, worker, task);
    if (running) return { ok: false, ...running };
  }
  const tracked = readTaskTracker(projectRoot)[task];
  if (tracked?.landing?.result !== "merged" || tracked.unmerged)
    return { ok: false, reason: "not-merged", detail: `${task} is not recorded as merged` };
  return { ok: true, task };
}

/** `447`: the runtime the host's launch record gives the task of a worker recorded as `host`. */
function hostWorkerRuntime(projectRoot: string, task: string, env: Record<string, string | undefined>) {
  return resolveMergeRuntime({
    launch: readLaunchRecord(launchesDir(env.HOME || os.homedir(), env), projectKeyFor(projectRoot), task),
    recordedRuntime: "host",
  });
}

const dockerLaunchDetail = (name: string, why: string): string =>
  `worker "${name}" is recorded as a host worker, but its task ran in a Docker worker (${why})`;

/**
 * `447`: why the exempt `finish-worker` always refuses host worker `name` on `task`: the launch record says the task
 * ran in Docker. The plain form then prints git commands for the user instead. Null when the record is missing, says
 * host, or cannot be read (a fault to repair, not a disagreement).
 */
export function hostLaunchDisagreement(
  projectRoot: string,
  name: string,
  task: string,
  env: Record<string, string | undefined> = process.env
): string | null {
  const runtime = hostWorkerRuntime(projectRoot, path.basename(task), env);
  return runtime.runtime === "docker" ? dockerLaunchDetail(name, runtime.why) : null;
}

interface StillRunning {
  reason: "not-finished" | "other-worker" | "unreadable-state";
  detail: string;
}

/**
 * `447`: the number of the task a worker is recorded for. `add-worker` stores `--task` as typed, so every form of
 * the name counts: `001-a.md` (or a path to it), `001-a`, `001`, `1`, `task-001`, `task:001`. Null for any other text.
 */
function recordedTaskNumber(task: string): number | null {
  const num = /^(?:task[-:])?(\d+)(?:-.*)?(?:\.md)?$/i.exec(path.basename(String(task).trim()))?.[1];
  return num ? Number(num) : null;
}

/**
 * `447`: why the records do not say that every session on a host worker's task is stopped: the worker is not
 * finished, another worker recorded for the task is not (tasks are compared by number, as the branch `task-NNN` is
 * named; an unfinished worker whose recorded task names no number and is not in the tracker could be on it), or a
 * scope cannot be read. Null when they do.
 */
function hostTaskStillRunning(
  projectRoot: string,
  slug: string,
  worker: EpicWorker,
  task: string
): StillRunning | null {
  const stopFirst = (epic: string, w: EpicWorker) =>
    (w.runtime === "docker"
      ? `Close it with close-worker, and only once it is closed run the plain finish-worker first: `
      : `Ask the user to stop its session, and only once they confirm run the plain finish-worker first: `) +
    `node .claude/scripts/maestro-epic.cjs finish-worker ${shellQuoteAlways(epic)} ${shellQuoteAlways(w.name)}`;
  if (!worker.finished_at)
    return {
      reason: "not-finished",
      detail: `host worker "${worker.name}" is not recorded as finished. ${stopFirst(slug, worker)}`,
    };
  const listed = listManagerScopesStrict(projectRoot);
  if (!listed.ok)
    return {
      reason: "unreadable-state",
      detail: `${listed.path} could not be read (${listed.code}), so another worker on ${task} cannot be ruled out`,
    };
  const number = recordedTaskNumber(task);
  const tracker = readTaskTracker(projectRoot);
  for (const epic of listed.scopes) {
    const read = readScopeWorkersStrict(projectRoot, epic);
    if (!read.ok)
      return {
        reason: "unreadable-state",
        detail: `${read.detail}, so another worker on ${task} cannot be ruled out`,
      };
    for (const other of read.workers) {
      if (other.finished_at || !other.task) continue;
      const theirs = recordedTaskNumber(other.task);
      const base = path.basename(String(other.task).trim());
      if (base === task || (theirs !== null && theirs === number))
        return {
          reason: "other-worker",
          detail: `worker "${other.name}" of "${epic}" is also recorded for ${task} and is not finished. ${stopFirst(epic, other)}`,
        };
      if (theirs === null && !Object.hasOwn(tracker, base))
        return {
          reason: "other-worker",
          detail:
            `worker "${other.name}" of "${epic}" is not finished and is recorded for "${other.task}", which names no known task, ` +
            `so it cannot be ruled out that it works on ${task}. Record its task by file name first: ` +
            `node .claude/scripts/maestro-epic.cjs add-worker ${shellQuoteAlways(epic)} ${shellQuoteAlways(other.name)} --task <NNN-name.md>`,
        };
    }
  }
  return null;
}
