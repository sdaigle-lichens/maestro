// `202`: every Maestro hook that writes session state finds the project root when the session runs
// from a SUBFOLDER of the checkout or of a task worktree, and the channel write guard logs its
// attempts. Real repo, real linked worktree, the real plugin scripts, fed the payloads Claude Code
// sends. A subfolder carries its own `.claude/` (as `apps/maestro/` does in this repo), which holds
// no `maestro.json` and must be walked past.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { channelWriteLogPath, logChannelWriteAttempt } from "../../src/core/channel-write-log.js";
import { hookProjectDir } from "../../src/core/gate-project.js";
import { pinnedEnv } from "../helpers/env.js";
import { defaultish } from "./fixtures/configs.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const SID = "hook-202-session";

let tmp: string;
let root: string;
let worktree: string;

const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    env: pinnedEnv(tmp),
  });
  expect(r.status, r.stderr).toBe(0);
};

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-202-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify(defaultish));
  fs.mkdirSync(path.join(root, "apps", "web", ".claude"), { recursive: true });
  fs.writeFileSync(path.join(root, "apps", "web", ".claude", "keep"), "");
  fs.writeFileSync(path.join(root, "apps", "web", "index.ts"), "");
  git(root, "init", "-q");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "init");
  worktree = path.join(tmp, "proj-task-202");
  git(root, "worktree", "add", "-q", worktree, "-b", "task-202");
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Where the session starts: the root of a checkout, and a folder below it. */
const kinds = [
  { kind: "checkout", home: () => root },
  { kind: "task worktree", home: () => worktree },
] as const;

const sessionDir = (home: string) => sessionPathsFor(path.join(home, ".claude"), SID)!.dir;
const logOf = (home: string) =>
  fs
    .readFileSync(path.join(sessionDir(home), "log.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>);

function run(script: string, payload: Record<string, unknown>, cwd: string, env: NodeJS.ProcessEnv = {}) {
  const file = path.join(scripts, script);
  const isShell = script.endsWith(".sh");
  const r = spawnSync(isShell ? "bash" : "node", [file], {
    input: JSON.stringify({ session_id: SID, cwd, ...payload }),
    encoding: "utf8",
    // The session's own folder, as when a worker was STARTED in the subfolder.
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: cwd, ...env }),
  });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout;
}

/** Nothing of the session reached the subfolder's own `.claude/`. */
function expectNothingInSubfolder(home: string) {
  const web = path.join(home, "apps", "web", ".claude");
  expect(fs.readdirSync(web)).toEqual(["keep"]);
}

describe.each(kinds)("hooks from a subfolder of the $kind (202)", ({ home: homeOf }) => {
  const sub = () => path.join(homeOf(), "apps", "web");

  it("maestro-session-log.js writes the tool call to the project's session log", () => {
    run(
      "maestro-session-log.js",
      { hook_event_name: "PreToolUse", tool_name: "Read", tool_input: { file_path: "x" } },
      sub()
    );
    expect(logOf(homeOf()).map((e) => e.log)).toEqual(["Read(x)"]);
    expectNothingInSubfolder(homeOf());
  });

  it("maestro-session-heartbeat.js creates the session directory at the project root", () => {
    run("maestro-session-heartbeat.js", { hook_event_name: "SessionStart" }, sub());
    expect(fs.existsSync(sessionDir(homeOf()))).toBe(true);
    expectNothingInSubfolder(homeOf());
  });

  it("maestro-enable-task-routing.js flips use_maestro_tasks in the main checkout's maestro.json, never the worktree's (292)", () => {
    // 292: the setting is the project's own config, the main checkout's; the worktree's tracked copy is left alone.
    const worktreeCfg = path.join(worktree, ".claude", "maestro.json");
    const worktreeBefore = fs.readFileSync(worktreeCfg, "utf8");
    run(
      "maestro-enable-task-routing.js",
      { hook_event_name: "UserPromptExpansion", command_name: "to-maestro-tasks" },
      sub()
    );
    const cfg = JSON.parse(fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8"));
    expect(cfg.use_maestro_tasks).toBe(true);
    expect(fs.readFileSync(worktreeCfg, "utf8")).toBe(worktreeBefore);
    expectNothingInSubfolder(homeOf());
  });

  it("maestro-subagent-log.js logs the dispatch in the project's session log", () => {
    run(
      "maestro-subagent-log.js",
      { hook_event_name: "SubagentStart", agent_type: "backend", agent_id: "a1", last_assistant_message: "go" },
      sub()
    );
    expect(logOf(homeOf()).map((e) => [e.kind, e.agent])).toEqual([["dispatch", "backend"]]);
    expectNothingInSubfolder(homeOf());
  });

  it("maestro-validate-tasks.js tracks the TaskCreate in the project's session", () => {
    const dir = sessionDir(homeOf());
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify({ workflow: "default" }));
    run(
      "maestro-validate-tasks.js",
      {
        hook_event_name: "PostToolUse",
        tool_name: "TaskCreate",
        tool_input: { subject: "@backend", description: "", metadata: { maestro_step: "@backend" } },
      },
      sub()
    );
    expect(JSON.parse(fs.readFileSync(path.join(dir, "tasks.json"), "utf8")).steps).toEqual(["@backend"]);
    expectNothingInSubfolder(homeOf());
  });

  it.each(["maestro-session-cleanup.cjs", "maestro-session-cleanup.sh"])(
    "%s removes the ending session's state at the project root",
    (script) => {
      if (script.endsWith(".sh") && spawnSync("python3", ["--version"]).status !== 0) return;
      const dir = sessionDir(homeOf());
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "session.json"), "{}");
      run(script, { hook_event_name: "SessionEnd", reason: "logout" }, sub());
      expect(fs.existsSync(path.join(dir, "ended.json"))).toBe(true); // 443: kept, marked ended
      expect(fs.existsSync(path.join(homeOf(), ".claude", "maestro.json"))).toBe(true);
    }
  );
});

describe("hookProjectDir (202)", () => {
  it("answers null for a folder that is no Maestro project", () => {
    const other = path.join(tmp, "elsewhere");
    fs.mkdirSync(other, { recursive: true });
    expect(hookProjectDir(other)).toBeNull();
    expect(hookProjectDir("")).toBeNull();
  });
});

describe("the channel write guard's attempt log (202)", () => {
  const logLines = () =>
    fs
      .readFileSync(channelWriteLogPath(root), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>);

  function guard(cwd: string, filePath: string) {
    return run(
      "maestro-channel-write-guard.js",
      {
        hook_event_name: "PreToolUse",
        tool_name: "Write",
        agent_type: "reviewer",
        tool_input: { file_path: filePath },
      },
      cwd
    );
  }

  it("records an allowed channel write and a denied write, with the session, in the main checkout", () => {
    const wtState = sessionPathsFor(path.join(worktree, ".claude"), SID)!;
    fs.mkdirSync(wtState.dir, { recursive: true });
    fs.writeFileSync(
      wtState.state,
      JSON.stringify({
        active_task: "202-x.md",
        worktree: { path: worktree, branch: "task-202", main_root: root },
      })
    );
    const lane = path.join(root, ".claude", "channels", "task-202", "test", "reviewer.1.md");
    // Another task's scope: a channel path the guard refuses.
    const code = path.join(root, ".claude", "channels", "task-999", "test", "reviewer.1.md");

    expect(guard(path.join(worktree, "apps", "web"), lane)).toBe("");
    expect(guard(path.join(worktree, "apps", "web"), code)).toContain('"permissionDecision":"deny"');

    const lines = logLines();
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ path: lane, decision: "allow", session: SID, agent: "reviewer", tool: "Write" });
    expect(lines[1]).toMatchObject({ path: code, decision: "deny", session: SID });
    expect(String(lines[1]?.reason)).toContain("Blocked");
    // Never in the worktree: the log is project-level, in the main checkout.
    expect(fs.existsSync(path.join(worktree, ".claude", "logs"))).toBe(false);
  });

  it("keeps the attempt log after the session ends (SessionEnd cleanup removes only the session's state)", () => {
    const wtState = sessionPathsFor(path.join(worktree, ".claude"), SID)!;
    fs.mkdirSync(wtState.dir, { recursive: true });
    fs.writeFileSync(
      wtState.state,
      JSON.stringify({
        active_task: "202-x.md",
        worktree: { path: worktree, branch: "task-202", main_root: root },
      })
    );
    const lane = path.join(root, ".claude", "channels", "task-202", "test", "reviewer.1.md");
    const code = path.join(root, ".claude", "channels", "task-999", "test", "reviewer.1.md");
    guard(path.join(worktree, "apps", "web"), lane);
    guard(path.join(worktree, "apps", "web"), code);
    const before = fs.readFileSync(channelWriteLogPath(root), "utf8");

    run("maestro-session-cleanup.cjs", { hook_event_name: "SessionEnd", reason: "logout" }, worktree);

    expect(fs.existsSync(path.join(wtState.dir, "ended.json"))).toBe(true); // 443: kept, marked ended
    expect(fs.readFileSync(channelWriteLogPath(root), "utf8")).toBe(before);
    expect(logLines()).toHaveLength(2);
  });

  it("does not log a write outside the channel paths, and never throws", () => {
    const base = { projectDir: root, cwd: root, toolName: "Write", agentType: null, sessionId: SID };
    expect(logChannelWriteAttempt({ ...base, path: "src/a.ts", allow: true })).toBe(false);
    expect(logChannelWriteAttempt({ ...base, path: ".claude/channels/task-1/x/y.1.md", allow: true })).toBe(true);
    expect(
      logChannelWriteAttempt({
        ...base,
        projectDir: path.join(root, ".claude", "maestro.json", "x"),
        path: "src/a.ts",
        allow: false,
      })
    ).toBe(false);
  });

  it("keeps the log out of git", () => {
    const ignore = fs.readFileSync(path.resolve(__dirname, "../../../../.gitignore"), "utf8");
    expect(ignore).toContain("**/.claude/logs/");
  });
});
