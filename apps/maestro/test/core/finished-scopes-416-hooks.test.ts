// `416` through the INSTALLED hooks: the project's SessionEnd and SessionStart copies (.cjs), the plugin's
// SessionEnd twin (.sh) and the plugin's heartbeat hook. Each runs as a child of the test with HOME and
// CLAUDE_CODE_SESSION_ID pinned per spawn (pinnedEnv), MAESTRO_WORKER_RUNTIME unset unless a case sets
// it, and a temp project under os.tmpdir(). Nothing is mocked.
//
// The leak (acceptance 1): after a RESUMABLE end (prompt_input_exit) a done and merged task's delivered
// messages, context parts and defect ledger stayed on the base commit. The first case is that repro.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { heartbeatTargets } from "../../src/core/session-heartbeat.js";
import { unregisterProjectHook } from "../helpers/plugin-only-hook.js";
import { fromTemplate } from "../helpers/template.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SH_TWIN = path.join(PLUGIN_ROOT, "scripts", "maestro-session-cleanup.sh");
const GAP_BLOCK =
  "```json\n" + JSON.stringify({ skill_gaps: [{ skill: "code-graph:graph", missing: "no route" }] }) + "\n```\n";

vi.setConfig({ testTimeout: 60_000 });

const MERGED = { result: "merged", sha: "abc123def456", at: "2026-12-12T10:00:00.000Z" };
const RESUMABLE = "prompt_input_exit";
const cfg = {
  version: 3,
  agents_available: [],
  skills_available: [],
  workflow_instances: [],
  workflows: [],
  rules: [],
} as unknown as MaestroConfigV3;

let tmp: string;
let home: string;
let root: string;
const pids: number[] = [];

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fs416h-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  root = await fromTemplate("finished-scopes-416-hooks", path.join(tmp, "repo"), async (r) => {
    execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q", r]);
    writeConfig(r, cfg);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(tmp, "report-defaults.sqlite"),
      path.join(tmp, "project-tags.sqlite"),
      path.join(tmp, "handoff-defaults.sqlite")
    );
    fs.mkdirSync(path.join(r, ".claude", "maestro-tasks"), { recursive: true });
  });
});
afterEach(() => {
  for (const pid of pids.splice(0)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

type Out = { code: number; stdout: string; stderr: string };

/** An installed project hook, fed the payload Claude Code sends; HOME and the session id pinned per spawn. */
function hook(name: string, payload: Record<string, unknown>, sid: string, extra: Record<string, string> = {}): Out {
  const r = runScript([path.join(root, ".claude", "scripts", name)], {
    encoding: "utf8",
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: sid, ...extra }),
    input: JSON.stringify({ cwd: root, session_id: sid, ...payload }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/** The plugin's SessionEnd twin, run as a real bash script. */
function shTwin(sid: string, extra: Record<string, string> = {}): Out {
  // 321: the plugin copy stands down while the project registers its own twin; run the plugin copy alone.
  unregisterProjectHook(root, "maestro-session-cleanup.cjs");
  const bash = spawnSync("sh", ["-c", "command -v bash"], { encoding: "utf8" }).stdout.trim();
  const r = spawnSync(bash, [SH_TWIN], {
    encoding: "utf8",
    input: JSON.stringify({ cwd: root, session_id: sid, hook_event_name: "SessionEnd", reason: RESUMABLE }),
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: sid, ...extra }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const chan = (...p: string[]) => path.join(root, ".claude", "channels", ...p);
const exists = (p: string) => fs.existsSync(p);
const put = (f: string, body: string) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
};
function tracker(entries: Record<string, unknown>) {
  put(path.join(root, ".claude", "maestro-tasks", "status.json"), JSON.stringify(entries));
}
/** A session of this project that holds `task`: its state and a fresh log (live, the claim rule's reading). */
function session(sid: string, task: string) {
  const dir = path.join(root, ".claude", "maestro_sessions", sid);
  put(path.join(dir, "session.json"), JSON.stringify({ active_task: task }));
  put(path.join(dir, "log.jsonl"), '{"kind":"tool_call"}\n');
}
/** The task's channel folder as the leak left it after a resumable end: delivered, context, ledger, one undelivered. */
function leakedScope(scope: string): string {
  const base = chan(scope);
  put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
  put(path.join(base, ".context", "part.md"), "context\n");
  put(path.join(base, "defect-classes.md"), "ledger\n");
  put(path.join(base, "test", "backend.1.md"), "UNDELIVERED\n");
  return base;
}
function gapReport(scope: string) {
  put(chan(scope, "scribe", "gap.md"), GAP_BLOCK);
}
function killHeartbeatOf(sid: string) {
  const pidFile = heartbeatTargets(path.join(root, ".claude"), sid).pidFile;
  if (!pidFile) return;
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline && !exists(pidFile)) execFileSync("sleep", ["0.1"]);
  if (exists(pidFile)) pids.push(Number(fs.readFileSync(pidFile, "utf8").trim()));
}

describe("the leak repro: resumable end, then the next hook (416)", () => {
  it("SessionEnd (project .cjs) after a resumable end removes a done and merged task's delivered messages, context and ledger", () => {
    tracker({ "001-a.md": { status: "done", landing: MERGED } });
    const base = leakedScope("task-001");
    session("sess-416-aaa", "001-a.md");
    const r = hook("maestro-session-cleanup.cjs", { hook_event_name: "SessionEnd", reason: RESUMABLE }, "sess-416-aaa");
    expect(r.code).toBe(0);
    expect(r.stdout + r.stderr).toBe("");
    expect(exists(path.join(base, ".consumed"))).toBe(false);
    expect(exists(path.join(base, ".context"))).toBe(false);
    expect(exists(path.join(base, "defect-classes.md"))).toBe(false);
    // The undelivered message survives the cleanup of its finished task.
    expect(fs.readFileSync(path.join(base, "test", "backend.1.md"), "utf8")).toBe("UNDELIVERED\n");
  });

  it("the plugin's SessionEnd twin (.sh) does the same", () => {
    if (!spawnSync("sh", ["-c", "command -v python3"], { encoding: "utf8" }).stdout.trim()) return;
    tracker({ "002-b.md": { status: "done", landing: MERGED } });
    const base = leakedScope("task-002");
    session("sess-416-bbb", "002-b.md");
    const r = shTwin("sess-416-bbb");
    expect(r.code).toBe(0);
    expect(r.stdout + r.stderr).toBe("");
    expect(exists(path.join(base, ".consumed"))).toBe(false);
    expect(exists(path.join(base, "defect-classes.md"))).toBe(false);
    expect(exists(path.join(base, "test", "backend.1.md"))).toBe(true);
  });

  it("the next SessionStart (heartbeat hook) removes a finished scope no live session holds", () => {
    tracker({ "003-c.md": { status: "done", landing: MERGED } });
    const base = leakedScope("task-003");
    const r = hook(
      "maestro-session-heartbeat.cjs",
      { hook_event_name: "SessionStart", source: "startup" },
      "sess-416-ccc"
    );
    killHeartbeatOf("sess-416-ccc");
    expect(r.code).toBe(0);
    expect(r.stdout + r.stderr).toBe("");
    expect(exists(path.join(base, ".consumed"))).toBe(false);
    expect(exists(path.join(base, ".context"))).toBe(false);
    expect(exists(path.join(base, "defect-classes.md"))).toBe(false);
  });
});

describe("the hooks print nothing and add no context (416)", () => {
  it("every hook is silent with a finished scope, an orphan skill-gap report and a live session present", () => {
    tracker({ "004-d.md": { status: "done", landing: MERGED }, "005-e.md": { status: "ready" } });
    leakedScope("task-004");
    gapReport("task-777");
    session("sess-416-live", "005-e.md");
    const end = hook("maestro-session-cleanup.cjs", { hook_event_name: "SessionEnd", reason: "clear" }, "sess-416-ddd");
    const start = hook(
      "maestro-session-heartbeat.cjs",
      { hook_event_name: "SessionStart", source: "startup" },
      "sess-416-eee"
    );
    killHeartbeatOf("sess-416-eee");
    for (const r of [end, start]) {
      expect(r.code).toBe(0);
      expect(r.stdout).toBe("");
      expect(r.stderr).toBe("");
    }
  });

  it("the orphan skill-gap report survives the hooks", () => {
    tracker({});
    gapReport("task-777");
    hook("maestro-session-cleanup.cjs", { hook_event_name: "SessionEnd", reason: "clear" }, "sess-416-fff");
    expect(exists(chan("task-777", "scribe", "gap.md"))).toBe(true);
  });
});

describe("what the hooks never touch (416)", () => {
  it("a SessionEnd removes nothing outside the channels folder beyond its own session state", () => {
    tracker({ "006-f.md": { status: "done", landing: MERGED } });
    leakedScope("task-006");
    put(path.join(root, ".claude", "keep.txt"), "keep\n");
    session("sess-416-ggg", "006-f.md");
    hook("maestro-session-cleanup.cjs", { hook_event_name: "SessionEnd", reason: RESUMABLE }, "sess-416-ggg");
    expect(exists(path.join(root, ".claude", "keep.txt"))).toBe(true);
    expect(exists(path.join(root, ".claude", "maestro-tasks", "status.json"))).toBe(true);
  });

  it("a channels folder that is a symbolic link is not followed; the target is untouched", () => {
    const outside = path.join(tmp, "outside-channels");
    const base = path.join(outside, "task-007");
    put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
    put(path.join(base, "defect-classes.md"), "ledger\n");
    tracker({ "007-g.md": { status: "done", landing: MERGED } });
    fs.rmSync(chan(), { recursive: true, force: true });
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.symlinkSync(outside, chan());
    const r = hook("maestro-session-cleanup.cjs", { hook_event_name: "SessionEnd", reason: "clear" }, "sess-416-hhh");
    expect(r.code).toBe(0);
    expect(fs.readFileSync(path.join(base, "defect-classes.md"), "utf8")).toBe("ledger\n");
    expect(fs.readFileSync(path.join(base, ".consumed", "test", "backend.1.md"), "utf8")).toBe("delivered\n");
  });
});

describe("a Docker worker container (416)", () => {
  it("a container's resumable SessionEnd cleans its OWN finished task's folder and leaves another finished task's folder alone", () => {
    tracker({ "008-h.md": { status: "done", landing: MERGED }, "009-i.md": { status: "done", landing: MERGED } });
    const own = leakedScope("task-008");
    const other = leakedScope("task-009");
    session("sess-416-own", "008-h.md");
    const r = hook(
      "maestro-session-cleanup.cjs",
      { hook_event_name: "SessionEnd", reason: RESUMABLE },
      "sess-416-own",
      { MAESTRO_WORKER_RUNTIME: "docker" }
    );
    expect(r.code).toBe(0);
    expect(exists(path.join(other, "defect-classes.md"))).toBe(true);
    expect(exists(path.join(own, "defect-classes.md"))).toBe(false);
  });

  // DEFECT (416, round 1): a FINAL end (reason clear) runs endSessionState, which deletes the session's
  // session.json, before cleanFinishedScopes resolves the caller's own scope (ownScope reads that state).
  // The own scope is then session-<id8>, outside the finished task, so the container skips it (container-other).
  it("a container's FINAL SessionEnd (reason clear) cleans its OWN finished task's folder", () => {
    tracker({ "010-j.md": { status: "done", landing: MERGED } });
    const own = leakedScope("task-010");
    session("sess-416-final", "010-j.md");
    const r = hook(
      "maestro-session-cleanup.cjs",
      { hook_event_name: "SessionEnd", reason: "clear" },
      "sess-416-final",
      { MAESTRO_WORKER_RUNTIME: "docker" }
    );
    expect(r.code).toBe(0);
    expect(exists(path.join(own, "defect-classes.md"))).toBe(false);
  });
  // Same defect class as the container case above: the .sh twin also calls endSessionState before the
  // finished-scope cleanup, so a FINAL end removes the session.json that names the own finished task.
  it("the plugin's SessionEnd twin (.sh) on a FINAL end (reason clear) cleans its own finished task's folder", () => {
    if (!spawnSync("sh", ["-c", "command -v python3"], { encoding: "utf8" }).stdout.trim()) return;
    unregisterProjectHook(root, "maestro-session-cleanup.cjs");
    tracker({ "011-k.md": { status: "done", landing: MERGED } });
    const base = leakedScope("task-011");
    session("sess-416-shfinal", "011-k.md");
    const bash = spawnSync("sh", ["-c", "command -v bash"], { encoding: "utf8" }).stdout.trim();
    const r = spawnSync(bash, [SH_TWIN], {
      encoding: "utf8",
      input: JSON.stringify({
        cwd: root,
        session_id: "sess-416-shfinal",
        hook_event_name: "SessionEnd",
        reason: "clear",
      }),
      env: pinnedEnv(home, {
        CLAUDE_PROJECT_DIR: root,
        CLAUDE_CODE_SESSION_ID: "sess-416-shfinal",
        MAESTRO_WORKER_RUNTIME: "docker",
      }),
    });
    expect(r.status).toBe(0);
    expect(exists(path.join(base, "defect-classes.md"))).toBe(false);
  });
});
