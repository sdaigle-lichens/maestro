// `406` round 2: a script beside a lib that predates one of its checks. A half-refreshed install can put the current
// script next to an older `lib/maestro-session.cjs`, which lacks `writeStartMark` or `commitStopRefusal`. The older
// lib is built here from the real one with that one export removed, and the real scripts run against it through
// runScript. Nothing is mocked. Container cases fake /proc only (proc-shim.cjs), as the other 406 tests do.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { SESSION_START_MARK_NAME } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const SHIM = path.resolve(__dirname, "../helpers/proc-shim.cjs");
const SID = "sess406older";
const DOCKER = { MAESTRO_WORKER_RUNTIME: "docker" };
const SHIMMED = { NODE_OPTIONS: `--require ${JSON.stringify(SHIM)}` };
// The consumer's refused branch, word for word (backend.2.md), so the test covers that exact text.
const REFUSED_BY_OLDER_LIB =
  "this project's lib/maestro-session.cjs is older than maestro-epic.cjs and cannot check that Maestro's " +
  "hooks run in this Docker worker, so the commit stop is not answered. Do not run this command again. " +
  "Report this to your manager, then wait: the runtime must be refreshed from the host.";

let tmp: string;
let root: string;
let dir: string;
const detachedPids = new Set<number>();

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "older-lib-406-")));
  root = path.join(tmp, "proj");
  dir = path.join(root, ".claude", "maestro_sessions", SID);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, start_skills: { maestro: [], to_maestro_tasks: [] } })
  );
});

afterEach(() => {
  // Each heartbeat child is stopped by the pid in its own heartbeat.pid (collected by the tests), SIGKILL.
  for (const pid of detachedPids) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
  detachedPids.clear();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A scripts folder: copies of the plugin's lib, with `without` taken off its session lib. */
function scriptsBesideOlderLib(dest: string, without: string): string {
  const libDir = path.join(dest, "lib");
  fs.mkdirSync(libDir, { recursive: true });
  for (const f of fs.readdirSync(path.join(SCRIPTS, "lib"))) {
    fs.copyFileSync(path.join(SCRIPTS, "lib", f), path.join(libDir, f));
  }
  const real = path.join(SCRIPTS, "lib", "maestro-session.cjs");
  fs.writeFileSync(
    path.join(libDir, "maestro-session.cjs"),
    `"use strict";\nconst older = { ...require(${JSON.stringify(real)}) };\ndelete older[${JSON.stringify(without)}];\nmodule.exports = older;\n`
  );
  return dest;
}

function readPid(file: string): number | null {
  try {
    const n = Number.parseInt(fs.readFileSync(file, "utf8").trim(), 10);
    return Number.isInteger(n) ? n : null;
  } catch {
    return null;
  }
}

async function until<T>(label: string, fn: () => T | null | undefined | false, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > deadline) throw new Error(`timed out waiting for: ${label}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("the session-start hook beside a lib without writeStartMark (406)", () => {
  const payload = () =>
    JSON.stringify({ hook_event_name: "SessionStart", source: "startup", session_id: SID, cwd: root });
  const hook = (script: string, env: Record<string, string>) =>
    runScript([script], {
      cwd: root,
      encoding: "utf8",
      input: payload(),
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, MAESTRO_HEARTBEAT_INTERVAL_MS: "200", ...env }),
    });

  /** The detached child is up: its pid file is written, the pid lives, and it has ticked the heartbeat file. */
  async function heartbeatStarts(): Promise<number> {
    const pid = await until("heartbeat.pid", () => readPid(path.join(dir, "heartbeat.pid")));
    detachedPids.add(pid);
    expect(alive(pid)).toBe(true);
    await until("heartbeat file", () => fs.existsSync(path.join(dir, "heartbeat")));
    return pid;
  }

  it("on the host: the hook exits 0 silently, the heartbeat starts, and no start mark is written", async () => {
    const scripts = scriptsBesideOlderLib(path.join(tmp, "older"), "writeStartMark");
    fs.copyFileSync(
      path.join(SCRIPTS, "maestro-session-heartbeat.js"),
      path.join(scripts, "maestro-session-heartbeat.js")
    );
    const r = hook(path.join(scripts, "maestro-session-heartbeat.js"), {});
    expect([r.status, r.stdout, r.stderr]).toEqual([0, "", ""]);
    await heartbeatStarts();
    expect(fs.existsSync(path.join(dir, SESSION_START_MARK_NAME))).toBe(false);
  });

  it("in a container: the hook exits 0, the heartbeat starts, and no start mark is written", async () => {
    const scripts = scriptsBesideOlderLib(path.join(tmp, "older"), "writeStartMark");
    fs.copyFileSync(
      path.join(SCRIPTS, "maestro-session-heartbeat.js"),
      path.join(scripts, "maestro-session-heartbeat.js")
    );
    const r = hook(path.join(scripts, "maestro-session-heartbeat.js"), { ...DOCKER, ...SHIMMED });
    expect(r.status).toBe(0);
    await heartbeatStarts();
    expect(fs.existsSync(path.join(dir, SESSION_START_MARK_NAME))).toBe(false);
  });

  it("the mark write throws (start-mark.json is a directory): the heartbeat still starts, and the start step prints its one STOP line", async () => {
    fs.mkdirSync(path.join(dir, SESSION_START_MARK_NAME));
    const r = hook(path.join(SCRIPTS, "maestro-session-heartbeat.js"), { ...DOCKER, ...SHIMMED });
    expect(r.status).toBe(0);
    await heartbeatStarts();

    const step = runScript([path.join(SCRIPTS, "maestro-step1-gates.cjs")], {
      cwd: root,
      encoding: "utf8",
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SID, ...DOCKER, ...SHIMMED }),
    });
    expect([step.status, step.stderr]).toEqual([0, ""]);
    const lines = step.stdout.split("\n").filter((l) => l !== "");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Step 1 — STOP: .*Report this to your manager.*$/);
  });
});

describe("maestro-epic.cjs beside a lib without commitStopRefusal (406)", () => {
  let olderEpic: string;

  beforeEach(() => {
    const scripts = scriptsBesideOlderLib(path.join(tmp, "older"), "commitStopRefusal");
    olderEpic = path.join(scripts, "maestro-epic.cjs");
    fs.copyFileSync(path.join(SCRIPTS, "maestro-epic.cjs"), olderEpic);
  });

  const ask = (script: string, command: string, stop: string, env: Record<string, string>) =>
    runScript([script, command, "--task", "406-x.md", "--stop", stop, "--commit", "abc1234", "--from", "w"], {
      cwd: root,
      encoding: "utf8",
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, ...env }),
    });

  it.each(["approval-check", "approval-request"])(
    "%s on the host: exit code, stdout and stderr are those of the matching lib, for commit, merge and an unknown stop",
    (command) => {
      for (const stop of ["commit", "merge", "bogus"]) {
        const matching = ask(path.join(SCRIPTS, "maestro-epic.cjs"), command, stop, {});
        const older = ask(olderEpic, command, stop, {});
        expect([older.status, older.stdout, older.stderr], stop).toEqual([
          matching.status,
          matching.stdout,
          matching.stderr,
        ]);
        expect(older.stderr).not.toContain(REFUSED_BY_OLDER_LIB);
      }
    }
  );

  it.each(["approval-check", "approval-request"])(
    "%s in a container: the commit stop and an unknown stop are refused with exit 1, a named reason, empty stdout, no TypeError",
    (command) => {
      for (const stop of ["commit", "Commit", "bogus"]) {
        const r = ask(olderEpic, command, stop, DOCKER);
        expect(r.status, stop).toBe(1);
        expect(r.stdout, stop).toBe("");
        expect(r.stderr, stop).toContain(REFUSED_BY_OLDER_LIB);
        expect(r.stderr, stop).toContain("lib/maestro-session.cjs");
        expect(r.stderr, stop).not.toMatch(/TypeError/);
      }
    }
  );

  it.each(["approval-check", "approval-request"])(
    "%s in a container: the merge stop is answered as the matching lib answers it, not refused by this check",
    (command) => {
      const matching = ask(path.join(SCRIPTS, "maestro-epic.cjs"), command, "merge", DOCKER);
      const older = ask(olderEpic, command, "merge", DOCKER);
      expect([older.status, older.stdout, older.stderr]).toEqual([matching.status, matching.stdout, matching.stderr]);
      expect(older.stderr).not.toContain(REFUSED_BY_OLDER_LIB);
    }
  );
});
