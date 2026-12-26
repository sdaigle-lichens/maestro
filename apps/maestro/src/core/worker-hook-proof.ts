// `406`: proof that Maestro's hooks run in this Docker worker, and the refusals given without it.
//
// A settings file on disk shows which hooks were registered, never which ones Claude Code loaded: an
// organization's remote managed settings replace the launch's managed file, and `allowManagedHooksOnly` can
// switch off everything the launcher passes. So the proof is something only a hook that RAN leaves behind:
//
//   - the START MARK, written by the session-start hook (`writeStartMark`) and checked by the orchestrator's
//     start step (`startStepRefusal`): it names this container's claude process;
//   - a RECENT TOOL CALL, the line `maestro-session-log` appends before each tool call runs, checked by the
//     commit stop's approval commands (`commitStopRefusal`).
//
// Both checks fail closed: a fact that cannot be read is a missing proof. On the host both return null before
// they read anything. The proof catches hooks that do not run; it does not stop a session that forges the files,
// which it can write. `fs` and `/proc` only: nothing here starts a process.

import fs from "node:fs";
import path from "node:path";

import { maestroProjectDirs } from "./gate-project.js";
import { isShellName, processInfo, type ProcessInfo } from "./session-heartbeat.js";
import { SESSION_LOG_NAME, SESSION_START_MARK_NAME, resolveSessionId, sessionDirsFor } from "./session-paths.js";
import { writeAtomic } from "./runtime-helpers.js";
import { isContainerWorker } from "./docker-worker.js";

/**
 * How old the newest tool-call line may be. The line of the approval command's own call is written just before
 * the command starts, so what this must cover is a call that does other work first; two minutes is Claude Code's
 * default time limit for one Bash call. A longer call, or a long wait at a permission prompt, is refused once and
 * passes when the command is run again alone.
 */
export const RECENT_TOOL_CALL_MS = 120_000;

/** Allowed clock step backwards between a line and the check; a line further in the future proves nothing. */
const CLOCK_SLACK_MS = 5_000;

/** How long the start step waits for the mark, in case Claude Code expands the first prompt while the hook runs. */
export const START_MARK_WAIT_MS = 3_000;
const START_MARK_POLL_MS = 100;

/** How far up the process tree the checker looks for the claude process. */
const MAX_ANCESTORS = 32;

/** The process, clock and environment facts; tests replace them. */
export interface HookProofDeps {
  env: Record<string, string | undefined>;
  now: () => number;
  /** The caller's parent process: the shell or claude that runs the script. */
  parentPid: number;
  infoOf: (pid: number) => ProcessInfo | null;
  /** The kernel's boot id, or null when it cannot be read. */
  bootId: () => string | null;
  sleep: (ms: number) => void;
}

function readBootId(): string | null {
  try {
    return fs.readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim() || null;
  } catch {
    return null;
  }
}

function defaultDeps(): HookProofDeps {
  return {
    env: process.env,
    now: Date.now,
    parentPid: process.ppid,
    infoOf: processInfo,
    bootId: readBootId,
    sleep: (ms) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms),
  };
}

/**
 * Which claude process a mark belongs to. Containers on one Docker machine share a kernel, so `bootId` alone
 * cannot tell two of them apart, and a relaunched container may give claude the same pid: the two start times
 * (claude's and the container's pid 1) do.
 */
interface StartMark {
  pid: number;
  startTime: string;
  initStartTime: string;
  bootId: string;
  /** Epoch ms of the write. */
  at: number;
}

function inContainer(env: HookProofDeps["env"]): boolean {
  return isContainerWorker(env);
}

/** The first ancestor that is not a shell: a hook runs as `claude`, then optionally `sh -c`, then node. */
function claudeAbove(deps: HookProofDeps): { pid: number; startTime: string } | null {
  let pid = deps.parentPid;
  for (let i = 0; i < MAX_ANCESTORS && pid > 1; i++) {
    const info = deps.infoOf(pid);
    if (!info?.startTime) return null;
    if (!isShellName(info.name)) return { pid, startTime: info.startTime };
    pid = info.ppid;
  }
  return null;
}

/**
 * Record, in the session's directory, that a session-start hook ran under this container's claude. Does nothing
 * on the host. Returns whether a mark was written: false when any identifying fact cannot be read.
 */
export function writeStartMark(sessionDir: string, overrides: Partial<HookProofDeps> = {}): boolean {
  const deps = { ...defaultDeps(), ...overrides };
  if (!inContainer(deps.env)) return false;
  try {
    const claude = claudeAbove(deps);
    const initStartTime = deps.infoOf(1)?.startTime;
    const bootId = deps.bootId();
    if (!claude || !initStartTime || !bootId) return false;
    const mark: StartMark = { ...claude, initStartTime, bootId, at: deps.now() };
    writeAtomic(path.join(sessionDir, SESSION_START_MARK_NAME), `${JSON.stringify(mark)}\n`);
    return true;
  } catch {
    return false;
  }
}

function readMark(dir: string): StartMark | null {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, SESSION_START_MARK_NAME), "utf8")) as StartMark | null;
    const valid =
      !!m &&
      Number.isInteger(m.pid) &&
      Number.isFinite(m.at) &&
      [m.startTime, m.initStartTime, m.bootId].every((v) => typeof v === "string" && v !== "");
    return valid ? m : null;
  } catch {
    return null;
  }
}

/**
 * Was `mark` left by the claude process this command runs under? Any ancestor may match, not only the first
 * non-shell one: a command can run below another program (a Code Mode cell, a task runner).
 */
function isOwnMark(mark: StartMark, deps: HookProofDeps): boolean {
  if (mark.bootId !== deps.bootId() || mark.initStartTime !== deps.infoOf(1)?.startTime) return false;
  let pid = deps.parentPid;
  for (let i = 0; i < MAX_ANCESTORS && pid > 1; i++) {
    const info = deps.infoOf(pid);
    if (!info) return false;
    if (pid === mark.pid) return info.startTime === mark.startTime;
    pid = info.ppid;
  }
  return false;
}

/** Every directory that may hold this session's state, seen from `cwd` and `CLAUDE_PROJECT_DIR`. */
function sessionDirs(cwd: string, deps: HookProofDeps): string[] {
  const id = resolveSessionId(null, deps.env);
  if (!id) return [];
  const roots = maestroProjectDirs(cwd, deps.env.CLAUDE_PROJECT_DIR);
  return [...new Set(roots.flatMap((root) => sessionDirsFor(path.join(root, ".claude"), id)))];
}

/** The start mark of this container's claude, or null. */
function ownMark(dirs: string[], deps: HookProofDeps): StartMark | null {
  return dirs.map(readMark).find((m): m is StartMark => m !== null && isOwnMark(m, deps)) ?? null;
}

/** Is this log line a tool call? Phase, dispatch, handoff and session-end lines all carry a `kind`. */
function toolCallTime(line: string): number | null {
  try {
    const e = JSON.parse(line) as Record<string, unknown> | null;
    if (!e || typeof e !== "object" || "kind" in e) return null;
    if (typeof e.ts !== "string" || typeof e.origin !== "string" || typeof e.log !== "string") return null;
    const at = Date.parse(e.ts);
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

function hasToolCallSince(dirs: string[], from: number, until: number): boolean {
  return dirs.some((dir) => {
    let text: string;
    try {
      text = fs.readFileSync(path.join(dir, SESSION_LOG_NAME), "utf8");
    } catch {
      return false;
    }
    return text.split("\n").some((line) => {
      const at = toolCallTime(line);
      return at !== null && at >= from && at <= until;
    });
  });
}

const STOP_AND_REPORT =
  "Do no more work on this task and do not record any step, log line or approval by hand. " +
  "Report this to your manager: write what this line says to a file and run " +
  "`node .claude/scripts/maestro-epic.cjs report --task <task file> --file <that file>`, then wait. " +
  "The manager or the user checks `/hooks` in this pane and relaunches the worker from the host";

/** The orchestrator's start-step line for a worker without a start mark. One line, whatever `why` holds. */
export function startStepRefusalLine(why: string): string {
  return (
    `Step 1 — STOP: Maestro's hooks are not proven to run in this Docker worker (${why.replace(/\s+/g, " ").trim()}), ` +
    `so its guards and its session log may be off. Run no start skill and do not continue to Step 2. ${STOP_AND_REPORT}.`
  );
}

/**
 * The start step's check: null when this container's claude ran the session-start hook (and always on the host),
 * else the whole line to print in place of the start skills.
 */
export function startStepRefusal(cwd: string, overrides: Partial<HookProofDeps> = {}): string | null {
  const deps = { ...defaultDeps(), ...overrides };
  if (!inContainer(deps.env)) return null;
  try {
    const deadline = deps.now() + START_MARK_WAIT_MS;
    for (;;) {
      if (ownMark(sessionDirs(cwd, deps), deps)) return null;
      if (deps.now() >= deadline) break;
      deps.sleep(START_MARK_POLL_MS);
    }
    return startStepRefusalLine("the session-start hook left no mark for this container's claude process");
  } catch (err) {
    return startStepRefusalLine(`the check itself failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * The commit stop's check, before any other answer of `approval-check` and `approval-request`: null when a
 * tool-call hook ran moments ago in this container (and always on the host), else the refusal. The line must also
 * be younger than the start mark, so one an earlier container of the same session wrote just before a relaunch
 * proves nothing.
 */
export function commitStopRefusal(cwd: string, overrides: Partial<HookProofDeps> = {}): string | null {
  const deps = { ...defaultDeps(), ...overrides };
  if (!inContainer(deps.env)) return null;
  let why: string;
  try {
    const dirs = sessionDirs(cwd, deps);
    const mark = ownMark(dirs, deps);
    const now = deps.now();
    if (!mark) why = "the session-start hook left no mark for this container's claude process";
    else if (hasToolCallSince(dirs, Math.max(mark.at, now - RECENT_TOOL_CALL_MS), now + CLOCK_SLACK_MS)) return null;
    else why = `the session log holds no tool call from the last ${RECENT_TOOL_CALL_MS / 1000} seconds`;
  } catch (err) {
    why = `the check itself failed: ${err instanceof Error ? err.message : String(err)}`;
  }
  return (
    `Maestro's hooks are not proven to run in this Docker worker (${why}), so the commit stop is not answered. ` +
    `Run this command once more, alone in its call. If it is refused again, stop. ${STOP_AND_REPORT}.`
  );
}
