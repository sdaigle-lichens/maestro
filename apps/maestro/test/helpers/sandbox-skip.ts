// `420`: the one helper for tests that cannot run inside Claude Code's sandbox or under its own temp folder. Each such
// test is skipped there, and only there, on the condition that really breaks it, with its reason in its name; never a
// whole file. Everywhere else (a Docker worker, a normal run with the system's temp folder) it runs as before.
//
// - `claude-temp`: the test builds its fixtures under the temp folder, and the guard it tests refuses anything inside
//   Claude Code's own temp folder (`/tmp/claude`, `/tmp/claude-<uid>`, and their `/private` forms on macOS), sandboxed
//   or not (`workerWritableRoots`, `sandboxWritableRoots` in protected-plugin.ts).
// - `sandbox`: the sandbox itself forbids what the test does (a folder in /var/tmp, a unix socket). Read from the
//   sandbox marker `SANDBOX_RUNTIME=1`, which `setup-isolation.ts` reads ONCE here (`rememberSandboxMarker`) and then
//   removes from the environment before any test module loads, so no other test sees it.
//
// The reporter (`sandbox-skip-reporter.ts`) prints the count at the end of the run. The list of the files using this,
// the paths they cover and the line that runs them outside the sandbox: .claude/rules/sandbox-skipped-tests.md.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { it } from "vitest";
import { SANDBOX_SKIP_TAG } from "./sandbox-skip-reporter.js";

export type SandboxCondition = "claude-temp" | "sandbox";

export interface SandboxFacts {
  /** The sandbox marker as the setup file read it. */
  sandboxed: boolean;
  /** The temp folder the tests build their fixtures in (`os.tmpdir()`). */
  tmpdir: string;
  uid: number | null;
}

const MARKER = Symbol.for("maestro.test.sandboxRuntime");
type MarkerHolder = { [MARKER]?: boolean };

/** Called once by `setup-isolation.ts`: remembers the sandbox marker for this helper, then removes it from `env`. */
export function rememberSandboxMarker(env: NodeJS.ProcessEnv = process.env): void {
  (globalThis as MarkerHolder)[MARKER] = env.SANDBOX_RUNTIME === "1";
  delete env.SANDBOX_RUNTIME;
}

/** The sandbox marker the setup file read (false when it never ran). */
export function sandboxMarkerSeen(): boolean {
  return (globalThis as MarkerHolder)[MARKER] === true;
}

/** Claude Code's own temp folders, which its guards count as session-writable whatever TMPDIR says. */
export function claudeTempRoots(uid: number | null): string[] {
  const named = uid === null ? [] : [`/tmp/claude-${uid}`, `/private/tmp/claude-${uid}`];
  return ["/tmp/claude", "/private/tmp/claude", ...named];
}

function realOr(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

/** Whether `dir` (as written, or with its links resolved) is one of Claude Code's temp folders or inside one. */
export function insideClaudeTemp(dir: string, uid: number | null): boolean {
  const roots = claudeTempRoots(uid);
  return [path.resolve(dir), realOr(dir)].some((d) => roots.some((r) => d === r || d.startsWith(`${r}${path.sep}`)));
}

/** Why a test with `condition` is skipped under `facts`, or null when it runs. */
export function sandboxSkipReason(condition: SandboxCondition, facts: SandboxFacts): string | null {
  if (condition === "claude-temp")
    return insideClaudeTemp(facts.tmpdir, facts.uid)
      ? `the temp folder ${facts.tmpdir} is inside Claude Code's own temp folder`
      : null;
  return facts.sandboxed ? "this run is inside Claude Code's sandbox" : null;
}

export function currentSandboxFacts(): SandboxFacts {
  return {
    sandboxed: sandboxMarkerSeen(),
    tmpdir: os.tmpdir(),
    uid: typeof process.getuid === "function" ? process.getuid() : null,
  };
}

/** The name a skipped test gets: its own, then the tag, the condition's reason and why that breaks it. */
export function skippedName(name: string, reason: string, why: string): string {
  return `${name} ${SANDBOX_SKIP_TAG}${reason}; ${why}]`;
}

type TestBody = () => unknown;
export type ConditionalIt = (name: string, fn: TestBody, timeout?: number) => void;

/**
 * `it`, except that under `condition` the test is skipped with its reason in its name. `why` says what breaks it
 * there (the guard that refuses the temp folder, what the sandbox forbids).
 */
export function itUnless(
  condition: SandboxCondition,
  why: string,
  facts: SandboxFacts = currentSandboxFacts()
): ConditionalIt {
  const reason = sandboxSkipReason(condition, facts);
  return (name, fn, timeout) => (reason ? it.skip(skippedName(name, reason, why), fn, timeout) : it(name, fn, timeout));
}

/** Skipped when the temp folder is inside Claude Code's own temp folder (sandboxed or not). */
export const skipInClaudeTemp = (why: string): ConditionalIt => itUnless("claude-temp", why);
/** Skipped inside Claude Code's sandbox (the marker the setup file read). */
export const skipInSandbox = (why: string): ConditionalIt => itUnless("sandbox", why);
