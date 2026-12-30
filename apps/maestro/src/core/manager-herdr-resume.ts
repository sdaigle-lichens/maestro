/**
 * `394`: give herdr a recorded manager's full resume command, channel flag included, so a herdr
 * restore (after a reboot) brings the manager back with `--dangerously-load-development-channels`.
 *
 * herdr's own Claude hook reports only the session id, and herdr then restores a pane with a plain
 * `claude --resume <id>`. `herdr pane report-agent ... -- <argv>` stores a resume command instead,
 * but herdr accepts it only from a reporter that holds the pane (probe run 4, row K): first
 * `--state unknown` without the command, then the same call with it. A report made before herdr has
 * detected claude in the pane is refused (`resume_not_accepted`, exit 1; rows H and I), so a refusal is
 * expected at a fresh start and retried at a later moment of the same session, within
 * `HERDR_RESUME_MAX_ATTEMPTS`.
 *
 * Moments: every SessionStart starts a fresh record (a new claude process, possibly a new pane, and
 * after /clear a new id) and makes the first attempt; each later UserPromptSubmit retries until herdr
 * accepts or the bound is reached. A prompt is the first later moment Claude Code gives a hook in the
 * same session without a new hook event, and by then herdr has had the whole start to detect claude.
 * A session recorded as manager after its start (`/maestro-manager` typed by hand) is caught by the
 * next prompt, because the gate is read at every attempt.
 *
 * Success is herdr's exit code 0 on the call carrying the command; `pane get` never shows the command.
 * Nothing is released when the manager exits: a release drops the command (probe F), and a stored
 * command left after the manager has exited is a known limit.
 *
 * No process is spawned here: the hook script runs `HerdrRunner` (argv, never a shell).
 */
import fs from "node:fs";
import path from "node:path";

import { readConfig, resolveManagerChannels } from "./config.js";
import { epicOfManagerSession } from "./epics.js";
import { isHerdrPaneId } from "./herdr-client.js";
import {
  CHANNEL_FLAG,
  CHANNEL_PLUGIN,
  MANAGER_AUTOCOMPACT_ARGS,
  installedMaestroMarketplace,
} from "./manager-channels.js";
import { writeAtomic } from "./runtime-helpers.js";
import { isValidSessionId, sessionPathsFor } from "./session-paths.js";
import { onPath, type HerdrRunner } from "./worker-herdr-relay.js";
import { isContainerWorker } from "./worker-runtime.js";
import { mainCheckoutRoot } from "./worktree.js";

/** The reporter id Maestro holds a manager's pane under; distinct from herdr's own `herdr:claude`. */
export const HERDR_RESUME_SOURCE = "maestro-manager";
/** Attempts per session start: the SessionStart one and up to four later prompts. */
export const HERDR_RESUME_MAX_ATTEMPTS = 5;
/** Per herdr call; the calls run in a detached child, never in the hook's own wait. */
export const HERDR_RESUME_CALL_TIMEOUT_MS = 3000;
/** In the session's own directory, beside session.json, so no other hook's write races it. */
export const HERDR_RESUME_RECORD = "herdr-resume.json";

const SAFE_ARG = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

export interface HerdrResumeRecord {
  session_id: string;
  pane: string;
  attempts: number;
  ok: boolean;
  last_error?: string;
  at: string;
}

export type HerdrResumeEvent = "SessionStart" | "UserPromptSubmit";

export interface HerdrResumeInput {
  /** The session's project folder (any checkout of it). */
  projectDir: string;
  sessionId: string | null | undefined;
  event: HerdrResumeEvent;
  env: Record<string, string | undefined>;
  home?: string;
  now?: Date;
}

export type HerdrResumePlan =
  | { send: true; calls: [string[], string[]]; recordPath: string; record: HerdrResumeRecord }
  | { send: false; reason: string };

/**
 * The two `herdr` argv lists, in the order row K proved: hold the pane with `--state unknown` and no
 * command, then the same call with `-- claude --resume <id> --autocompact 140k <flag> plugin:maestro@<mp>`
 * (`446`: `MANAGER_AUTOCOMPACT_ARGS`; the flag last, as `openManagerPlan` builds it). Null for any value that is not a plain word.
 */
export function herdrResumeCalls(pane: string, sessionId: string, marketplace: string): [string[], string[]] | null {
  if (!isHerdrPaneId(pane) || !isValidSessionId(sessionId) || !SAFE_ARG.test(marketplace)) return null;
  const hold = [
    "pane",
    "report-agent",
    pane,
    "--source",
    HERDR_RESUME_SOURCE,
    "--agent",
    "claude",
    "--state",
    "unknown",
    "--agent-session-id",
    sessionId,
  ];
  return [
    hold,
    [
      ...hold,
      "--",
      "claude",
      "--resume",
      sessionId,
      ...MANAGER_AUTOCOMPACT_ARGS,
      CHANNEL_FLAG,
      `plugin:${CHANNEL_PLUGIN}@${marketplace}`,
    ],
  ];
}

export function herdrResumeRecordPath(claudeDir: string, sessionId: string): string | null {
  const paths = sessionPathsFor(claudeDir, sessionId);
  return paths ? path.join(paths.dir, HERDR_RESUME_RECORD) : null;
}

/** The record, or null when missing, unreadable or for another session. */
export function readHerdrResumeRecord(file: string, sessionId: string): HerdrResumeRecord | null {
  try {
    const r = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<HerdrResumeRecord> | null;
    if (!r || r.session_id !== sessionId || typeof r.pane !== "string") return null;
    const attempts =
      typeof r.attempts === "number" && r.attempts >= 0 ? Math.floor(r.attempts) : HERDR_RESUME_MAX_ATTEMPTS;
    return { ...r, session_id: sessionId, pane: r.pane, attempts, ok: r.ok === true, at: String(r.at ?? "") };
  } catch {
    return null;
  }
}

/**
 * Whether this hook moment sends, and what. Never throws. Nothing is sent unless `manager_channels`
 * is on, the session is a recorded manager (its id is some scope's `manager.session_id`), it runs in a
 * herdr pane (`HERDR_PANE_ID`), `herdr` is on `PATH`, the maestro marketplace is known, the record
 * for this pane is not yet accepted and the attempts are under the bound. When it sends, the returned
 * record already counts this attempt: write it (`claimHerdrResumeAttempt`) before running the calls.
 */
export function planManagerHerdrResume(input: HerdrResumeInput): HerdrResumePlan {
  try {
    const { projectDir, sessionId, event, env } = input;
    if (!isValidSessionId(sessionId)) return { send: false, reason: "no session id" };
    const pane = env.HERDR_PANE_ID ?? "";
    if (!pane) return { send: false, reason: "not in a herdr pane" };
    // The one pane-id rule (herdr-client.ts): an explicit `w<id>:p<id>`, never a focused or current word.
    if (!isHerdrPaneId(pane)) return { send: false, reason: "HERDR_PANE_ID is not a pane id" };
    if (isContainerWorker(env)) return { send: false, reason: "a Docker worker is never a manager" };
    const main = mainCheckoutRoot(projectDir);
    if (!resolveManagerChannels(readConfig(main))) return { send: false, reason: "manager_channels is off" };
    if (!epicOfManagerSession(main, sessionId)) return { send: false, reason: "not a recorded manager" };
    if (!onPath("herdr", env.PATH)) return { send: false, reason: "herdr is not on PATH" };
    const marketplace = installedMaestroMarketplace(main, input.home);
    if (!marketplace) return { send: false, reason: "the maestro marketplace is unknown" };
    const calls = herdrResumeCalls(pane, sessionId, marketplace);
    if (!calls) return { send: false, reason: "an argument is not a plain word" };
    const recordPath = herdrResumeRecordPath(path.join(projectDir, ".claude"), sessionId);
    if (!recordPath) return { send: false, reason: "no session directory" };
    const prior = event === "SessionStart" ? null : readHerdrResumeRecord(recordPath, sessionId);
    const same = prior && prior.pane === pane ? prior : null;
    if (same?.ok) return { send: false, reason: "already accepted" };
    const attempts = same?.attempts ?? 0;
    if (attempts >= HERDR_RESUME_MAX_ATTEMPTS) return { send: false, reason: "attempts used up" };
    const record: HerdrResumeRecord = {
      session_id: sessionId,
      pane,
      attempts: attempts + 1,
      ok: false,
      ...(same?.last_error ? { last_error: same.last_error } : {}),
      at: (input.now ?? new Date()).toISOString(),
    };
    return { send: true, calls, recordPath, record };
  } catch {
    return { send: false, reason: "unreadable" };
  }
}

/** Writes the counted attempt; false when it cannot (then nothing must be sent, or the bound would not hold). */
export function claimHerdrResumeAttempt(plan: Extract<HerdrResumePlan, { send: true }>): boolean {
  try {
    writeAtomic(plan.recordPath, JSON.stringify(plan.record, null, 2) + "\n");
    return true;
  } catch {
    return false;
  }
}

/** Runs the two calls in order; ok only when the call with the command exits 0. Never throws. */
export function runHerdrResumeCalls(calls: [string[], string[]], run: HerdrRunner): { ok: boolean; error?: string } {
  for (const [i, args] of calls.entries()) {
    let status: number | null | undefined;
    try {
      status = run(args)?.status;
    } catch {
      status = null;
    }
    if (status !== 0)
      return { ok: false, error: `${i === 0 ? "hold" : "resume"} call exited ${status ?? "without a status"}` };
  }
  return { ok: true };
}

/** Records the outcome of an attempt on the record written by `claimHerdrResumeAttempt`. Never throws. */
export function finishHerdrResumeAttempt(
  recordPath: string,
  sessionId: string,
  pane: string,
  result: { ok: boolean; error?: string },
  now: Date = new Date()
): void {
  try {
    const r = readHerdrResumeRecord(recordPath, sessionId);
    if (!r || r.pane !== pane) return;
    const next: HerdrResumeRecord = { ...r, ok: result.ok, at: now.toISOString() };
    if (result.ok) delete next.last_error;
    else next.last_error = result.error ?? "failed";
    writeAtomic(recordPath, JSON.stringify(next, null, 2) + "\n");
  } catch {
    // The next moment retries within the bound.
  }
}
