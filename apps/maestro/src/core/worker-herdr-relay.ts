/**
 * `217`: a Docker worker in herdr's agents pane. The container has no herdr socket and no herdr
 * binary, so two halves meet in the worker's kept-conversation folder (the one folder already mounted
 * for it):
 *
 *  1. In the container, claude hooks run `herdr-state.cjs`, which maps the hook event to a state and
 *     writes it to `$MAESTRO_HERDR_STATE_FILE`.
 *  2. On the host, the launcher (in the worker's herdr pane) polls that file and relays each change
 *     with `herdr pane report-agent`, then releases the agent when the worker is gone.
 *
 * `fs`/`path` only: every process spawn is the CLI's, passed in as `run`.
 */
import fs from "node:fs";
import path from "node:path";

export type HerdrState = "idle" | "working" | "blocked" | "released";

const STATES: ReadonlySet<string> = new Set(["idle", "working", "blocked", "released"]);

/** The env var naming the state file inside the container. */
export const HERDR_STATE_FILE_ENV = "MAESTRO_HERDR_STATE_FILE";
/** The state file's name inside the worker's kept-conversation folder. */
export const HERDR_STATE_FILE_NAME = "maestro-herdr-state";
/** Where the image carries the hook script. */
export const CONTAINER_HERDR_HOOK = "/usr/local/lib/maestro/herdr-state.cjs";
/** The hook events the container's claude reports on. */
export const HERDR_HOOK_EVENTS = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "Notification",
  "Stop",
  "SessionEnd",
] as const;

export interface HerdrHookEvent {
  hook_event_name?: unknown;
  tool_name?: unknown;
  notification_type?: unknown;
}

/**
 * The herdr state a claude hook event stands for, or null for an event that changes nothing. Waiting
 * for the manager is plain idle: no Maestro-specific state. `AskUserQuestion` is how a human review
 * in the worker's own pane asks, so it is blocked.
 */
export function hookStateFor(ev: HerdrHookEvent): HerdrState | null {
  switch (ev?.hook_event_name) {
    case "SessionStart":
    case "Stop":
      return "idle";
    case "UserPromptSubmit":
    case "PostToolUse":
      return "working";
    case "PreToolUse":
      return ev.tool_name === "AskUserQuestion" ? "blocked" : "working";
    case "Notification":
      if (ev.notification_type === "idle_prompt") return "idle";
      if (ev.notification_type === "permission_prompt" || ev.notification_type === "elicitation_dialog")
        return "blocked";
      return null;
    case "SessionEnd":
      return "released";
    default:
      return null;
  }
}

export interface StateRecord {
  state: HerdrState;
  seq: number;
  at: string;
}

/** The state file's parsed content, or null when it is missing, unreadable or not a whitelisted state. */
export function readStateFile(file: string): StateRecord | null {
  try {
    const v = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<StateRecord>;
    if (typeof v.state !== "string" || !STATES.has(v.state)) return null;
    return { state: v.state as HerdrState, seq: typeof v.seq === "number" ? v.seq : 0, at: String(v.at ?? "") };
  } catch {
    return null;
  }
}

/** Write `{state, seq, at}` through a temp file and a rename, so a reader never sees half a file. */
export function writeStateFile(file: string, state: HerdrState, now: Date = new Date()): void {
  const seq = (readStateFile(file)?.seq ?? 0) + 1;
  const tmp = `${file}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify({ state, seq, at: now.toISOString() }));
  fs.renameSync(tmp, file);
}

/** The `hooks` block of the container's `--settings` JSON. */
export function herdrHookSettings(): Record<string, unknown> {
  const hooks: Record<string, unknown> = {};
  for (const ev of HERDR_HOOK_EVENTS)
    hooks[ev] = [{ hooks: [{ type: "command", command: `node ${CONTAINER_HERDR_HOOK}` }] }];
  return hooks;
}

/**
 * The text of `herdr-state.cjs`: standalone (plain CommonJS, node builtins only), because it runs in
 * the container image without any Maestro lib. It always exits 0: a hook must never fail a turn.
 */
export function herdrStateScript(): string {
  return `#!/usr/bin/env node
// Maestro (217): writes this worker's herdr state for the host launcher to relay. Always exits 0.
"use strict";
const fs = require("fs");
const path = require("path");
function stateFor(ev) {
  switch (ev && ev.hook_event_name) {
    case "SessionStart":
    case "Stop":
      return "idle";
    case "UserPromptSubmit":
    case "PostToolUse":
      return "working";
    case "PreToolUse":
      return ev.tool_name === "AskUserQuestion" ? "blocked" : "working";
    case "Notification":
      if (ev.notification_type === "idle_prompt") return "idle";
      if (ev.notification_type === "permission_prompt" || ev.notification_type === "elicitation_dialog") return "blocked";
      return null;
    case "SessionEnd":
      return "released";
    default:
      return null;
  }
}
try {
  const file = process.env.${HERDR_STATE_FILE_ENV};
  const state = file ? stateFor(JSON.parse(fs.readFileSync(0, "utf8"))) : null;
  if (file && state) {
    let seq = 0;
    try {
      seq = Number(JSON.parse(fs.readFileSync(file, "utf8")).seq) || 0;
    } catch {}
    const tmp = file + "." + process.pid + ".tmp";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify({ state, seq: seq + 1, at: new Date().toISOString() }));
    fs.renameSync(tmp, file);
  }
} catch {}
process.exit(0);
`;
}

// ---------------------------------------------------------------------------------------- the relay

export interface HerdrRunResult {
  status: number | null;
}
/** Runs `herdr <args>` (argv, never a shell). Injected: the CLI supplies a spawnSync adapter. */
export type HerdrRunner = (args: string[]) => HerdrRunResult | void;

export interface HerdrRelayOptions {
  env: Record<string, string | undefined>;
  /** The pane to report for; defaults to `env.HERDR_PANE_ID`. */
  pane?: string;
  stateFile: string;
  /** The herdr source id, e.g. `maestro-worker-<name>`. */
  source: string;
  /** argv of the command herdr runs to restart the worker (`-- ...`). */
  resumeCommand?: string[];
  run: HerdrRunner;
  intervalMs?: number;
  /** Prints the one informational line, if any. */
  info?: (line: string) => void;
}

const SAFE_ARG = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

/** True when an executable named `name` is on the `PATH` value. */
export function onPath(name: string, pathValue: string | undefined): boolean {
  for (const dir of (pathValue ?? "").split(path.delimiter)) {
    if (!dir) continue;
    try {
      const p = path.join(dir, name);
      if (fs.statSync(p).isFile()) {
        fs.accessSync(p, fs.constants.X_OK);
        return true;
      }
    } catch {
      // not here
    }
  }
  return false;
}

/**
 * Relay the worker's state file to herdr until `stop()`. A no-op (a handle whose `stop` does nothing)
 * with no pane or no herdr on PATH. Only whitelisted states are ever passed on, as argv. `stop()`
 * releases the agent if one was reported; it never throws and is idempotent.
 */
export function startHerdrRelay(o: HerdrRelayOptions): { stop(): void } {
  const none = { stop() {} };
  const pane = (o.pane ?? o.env.HERDR_PANE_ID ?? "").trim();
  if (!pane || !SAFE_ARG.test(pane) || !SAFE_ARG.test(o.source) || !onPath("herdr", o.env.PATH)) return none;
  const base = ["--source", o.source, "--agent", "claude"];
  const call = (args: string[]) => {
    try {
      o.run(args);
    } catch {
      // herdr is best effort
    }
  };
  let last: HerdrState | null = null;
  let reported = false;
  let stopped = false;
  const release = () => {
    if (!reported) return;
    reported = false;
    call(["pane", "release-agent", pane, ...base]);
  };
  const poll = () => {
    if (stopped) return;
    const rec = readStateFile(o.stateFile);
    if (!rec || rec.state === last) return;
    last = rec.state;
    if (rec.state === "released") return release();
    reported = true;
    call([
      "pane",
      "report-agent",
      pane,
      ...base,
      "--state",
      rec.state,
      ...(o.resumeCommand?.length ? ["--", ...o.resumeCommand] : []),
    ]);
  };
  const timer = setInterval(poll, o.intervalMs ?? 300);
  return {
    stop() {
      if (stopped) return;
      poll();
      stopped = true;
      clearInterval(timer);
      release();
    },
  };
}
