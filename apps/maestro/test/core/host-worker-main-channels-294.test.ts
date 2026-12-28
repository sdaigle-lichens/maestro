// `294` through the REAL installed scripts: a session STARTED in its task worktree (a host worker), whose
// project folder is therefore the worktree, writes, stamps, delivers and retires its channel files in the
// MAIN checkout, and gets the `worktree` block (so the write guard and the injected note) at its first
// claim. Both start sequences are covered: a session.json already in the worktree, or only the log.
// Real git repos and worktrees under os.tmpdir(); HOME pinned, nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { retireScope } from "../../src/core/handoff-channels.js";
import { MAIN_CHECKOUT_SHARED_DIRS } from "../../src/core/worktree-write-guard.js";
import { SHARED_WRITABLE_DIRS } from "../../src/core/worker-runtime.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

vi.setConfig({ testTimeout: 60_000 });

const SESSION = "sess-294-worker";
const TASK = "001-a.md";
const SCOPE = "task-001";

const agent = (name: string) => ({ name, agent: name, loaded_skills: [], referenced_skills: [] });
const node = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const success = (from: string, to: string) => ({
  from,
  to,
  kind: "success",
  sourceHandle: "bottom",
  targetHandle: "top",
});
const cfg = {
  version: 3,
  agents_available: ["backend", "test", "reviewer"],
  skills_available: [],
  workflow_instances: [agent("backend"), agent("test")],
  workflows: [
    {
      name: "feature",
      nodes: [node("backend", 100), node("test", 200)],
      edges: [
        success("main-session", "backend"),
        success("backend", "test"),
        {
          from: "test",
          to: "backend",
          kind: "condition",
          label: "tests failed",
          sourceHandle: "right",
          targetHandle: "top",
        },
      ],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

let tmp: string;
let home: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-294-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Runs `projectDir`'s own installed script, as a session started in `projectDir` does. */
function script(
  projectDir: string,
  name: string,
  args: string[],
  input?: unknown,
  extraEnv: NodeJS.ProcessEnv = {}
): string {
  const r = runScript([path.join(projectDir, ".claude", "scripts", name), ...args], {
    cwd: projectDir,
    encoding: "utf8",
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: projectDir, CLAUDE_CODE_SESSION_ID: SESSION, ...extraEnv }),
    ...(input !== undefined ? { input: JSON.stringify(input) } : {}),
  });
  expect(r.status, r.stderr + r.stdout).toBe(0);
  return r.stdout;
}

const sessionDir = (root: string, id = SESSION) => path.join(root, ".claude", "maestro_sessions", id);
const readState = (root: string) => JSON.parse(fs.readFileSync(path.join(sessionDir(root), "session.json"), "utf8"));
const lane = (root: string, ...parts: string[]) => path.join(root, ".claude", "channels", ...parts);

/** A repo whose task 001 has its prepared worktree, with the worker's session directory already in it. */
async function started(withState: boolean): Promise<{ root: string; wt: string }> {
  const root = await fromTemplate("repo-294", path.join(tmp, "repo"), async (dir) => {
    fs.mkdirSync(path.join(dir, ".claude", "maestro-tasks"), { recursive: true });
    git(dir, "init", "-q", "-b", "main");
    writeConfig(dir, cfg);
    const store = (n: string) => path.join(path.dirname(dir), `${n}.sqlite`);
    await installRuntime(dir, PLUGIN_ROOT, store("r"), store("p"), store("h"));
    fs.writeFileSync(path.join(dir, "app.txt"), "main\n");
    fs.writeFileSync(path.join(dir, ".claude", "maestro-tasks", TASK), "# a\n\n## Blocked by\n\nNone\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "init");
    git(dir, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
  script(root, "maestro-task-status.cjs", ["worker-worktree", TASK]);
  const wt = path.join(tmp, "repo-task-001");
  fs.mkdirSync(sessionDir(wt), { recursive: true });
  fs.writeFileSync(path.join(sessionDir(wt), "log.jsonl"), '{"kind":"tool_call"}\n');
  if (withState) fs.writeFileSync(path.join(sessionDir(wt), "session.json"), '{"session_name":"maestro-x"}\n');
  return { root, wt };
}

/** What the orchestrator does first: claim, `worktree`, then pick the workflow. */
function claim(wt: string): string {
  expect(script(wt, "maestro-task-status.cjs", ["claim", TASK])).toContain("claimed");
  const out = script(wt, "maestro-task-status.cjs", ["worktree", TASK]);
  script(wt, "maestro-set-session-workflow.cjs", ["feature", "--task", TASK]);
  return out;
}

function start(wt: string, agentType: string, id: string, extraEnv: NodeJS.ProcessEnv = {}): string {
  const payload = {
    cwd: wt,
    session_id: SESSION,
    hook_event_name: "SubagentStart",
    agent_type: agentType,
    agent_id: id,
  };
  script(wt, "maestro-subagent-log.cjs", [], payload, extraEnv);
  const out = script(wt, "maestro-inject-agent-context.cjs", [], payload, extraEnv);
  return out.trim() ? (JSON.parse(out).hookSpecificOutput.additionalContext as string) : "";
}

function stop(wt: string, agentType: string, id: string, message: string) {
  script(wt, "maestro-subagent-log.cjs", [], {
    cwd: wt,
    session_id: SESSION,
    hook_event_name: "SubagentStop",
    agent_type: agentType,
    agent_id: id,
    last_assistant_message: message,
  });
}

function guard(wt: string, agentType: string | null, file: string): string {
  const out = script(wt, "maestro-channel-write-guard.cjs", [], {
    cwd: wt,
    session_id: SESSION,
    hook_event_name: "PreToolUse",
    ...(agentType ? { agent_type: agentType } : {}),
    tool_name: "Write",
    tool_input: { file_path: file },
  });
  return out.trim() ? (JSON.parse(out).hookSpecificOutput.permissionDecision as string) : "allow";
}

/**
 * The channel file path the injected routing tells `backend` to write for `test`, exactly as shown.
 * The route is shown either with its payload shape (`write this to \`path\``) or, when a long
 * temp path (macOS's `/private/var/folders/...`) pushes the context over its budget and the shapes
 * move to a file (`300`), as the file name alone (`write \`path\``).
 */
function shownRoute(ctx: string): string {
  const m = /write (?:this to )?`([^`]+)`/.exec(ctx);
  expect(m, ctx).not.toBeNull();
  return m![1];
}

function put(file: string, body: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
}

describe.each([
  ["session.json already in the worktree", true],
  ["only the log in the worktree", false],
] as const)("a session started in its task worktree (294): %s", (_label, withState) => {
  it("writes, stamps, delivers and retires its lanes in the main checkout, nothing in the worktree", async () => {
    const { root, wt } = await started(withState);
    claim(wt);

    const ctx = start(wt, "backend", "b1");
    const target = path.resolve(wt, shownRoute(ctx));
    expect(target).toBe(lane(root, SCOPE, "test", "backend.1.md"));
    expect(guard(wt, "backend", target)).toBe("allow");
    put(target, "PAYLOAD-294\n");
    stop(wt, "backend", "b1", '"verdict": "SUCCESS"\nHANDOFF: success');

    const stamped = fs.readFileSync(target, "utf8");
    expect(stamped).toContain("PAYLOAD-294");
    expect(stamped).toContain(readState(wt).run_id);
    expect(script(wt, "maestro-task-status.cjs", ["handoff-issues"])).toContain("no problems recorded");

    expect(start(wt, "test", "t1")).toContain("PAYLOAD-294");
    expect(fs.existsSync(target)).toBe(false);
    expect(fs.existsSync(lane(root, SCOPE, ".consumed", "test", "backend.1.md"))).toBe(true);
    expect(fs.existsSync(lane(wt))).toBe(false);
  });

  it("hands a resumed agent its payload by the main checkout's path", async () => {
    const { root, wt } = await started(withState);
    claim(wt);
    start(wt, "test", "t1");
    stop(wt, "test", "t1", '"verdict": "FAIL"\nHANDOFF: tests failed');
    start(wt, "backend", "b1");
    put(lane(root, SCOPE, "test", "backend.1.md"), "fixed\n");
    stop(wt, "backend", "b1", '"verdict": "SUCCESS"\nHANDOFF: success');
    const lines = script(wt, "maestro-resume-target.cjs", ["test"]).split("\n").filter(Boolean);
    // `361`: the `write:` line names the file test writes this round, by the main checkout's path too.
    expect(lines).toEqual([
      "t1",
      `deliver: ${lane(root, SCOPE, "test", "backend.1.md")}`,
      `write: ${lane(root, SCOPE, "backend", "test.1.md")}`,
    ]);
  });

  it("has the worktree block after its first claim, its state in the worktree and a pointer in main", async () => {
    const { root, wt } = await started(withState);
    expect(script(wt, "maestro-task-status.cjs", ["claim", TASK])).toContain("claimed");
    const state = readState(wt);
    expect(state.worktree).toEqual({ path: wt, branch: SCOPE, main_root: root });
    expect(state.active_task).toBe(TASK);
    if (withState) expect(state.session_name).toBe("maestro-x");
    expect(fs.readdirSync(sessionDir(root))).toEqual(["worktree.json"]);

    const confirmed = script(wt, "maestro-task-status.cjs", ["worktree", TASK]);
    expect(confirmed).toContain("already works in");
    expect(confirmed).toContain(`lanes stay in the main checkout (${root}/.claude/...)`);
    expect(git(root, "worktree", "list").split("\n")).toHaveLength(2);
  });

  it("the write guard then refuses main's source and still allows the shared records", async () => {
    const { root, wt } = await started(withState);
    claim(wt);
    for (const who of [null, "backend"]) {
      expect(guard(wt, who, path.join(root, "app.txt"))).toBe("deny");
      expect(guard(wt, who, path.join(root, ".claude", "maestro.json"))).toBe("deny");
      expect(guard(wt, who, path.join(wt, "app.txt"))).toBe("allow");
      for (const shared of ["maestro-tasks/001-a.review.md", "epics/e/EPIC.md", "logs/x.log", "maestro-metrics/x"])
        expect(guard(wt, who, path.join(root, ".claude", shared)), shared).toBe("allow");
      expect(guard(wt, who, lane(root, SCOPE, "test", "backend.1.md"))).toBe("allow");
      expect(guard(wt, who, lane(root, "task-002", "test", "backend.1.md"))).toBe("deny");
    }
  });

  it("the injected note describes a session already inside its worktree", async () => {
    const { root, wt } = await started(withState);
    claim(wt);
    const ctx = start(wt, "backend", "b1");
    expect(ctx).toContain(`started inside its task's own git worktree, ${wt} (branch ${SCOPE})`);
    expect(ctx).toContain("Your shell starts there");
    expect(ctx).toContain(`${root}/.claude/channels/${SCOPE}/`);
    // `292`: the project folder is the worktree, so the stamping tool needs no `--root`
    expect(ctx).not.toContain(`--root ${wt}`);
    // `426`: only the scribe, which runs the stamping tool, is told about it; a backend is not
    expect(ctx).not.toContain("skill-stamping");
    expect(ctx).not.toContain("--root");
    expect(ctx).not.toContain("Your shell does NOT start in the worktree");
    expect(ctx).not.toContain("because another Maestro session is working in the main checkout");
  });
});

describe("a Docker worker started in its task worktree (292)", () => {
  it("is told the main checkout by its own root, not the worktree, and keeps lanes in main and state in the worktree", async () => {
    const { root, wt } = await started(true);
    const docker = { MAESTRO_WORKER_RUNTIME: "docker", MAESTRO_WORKER_WORKTREE: wt };
    expect(script(wt, "maestro-task-status.cjs", ["claim", TASK], undefined, docker)).toContain("claimed");
    script(wt, "maestro-task-status.cjs", ["worktree", TASK], undefined, docker);
    script(wt, "maestro-set-session-workflow.cjs", ["feature", "--task", TASK], undefined, docker);
    const ctx = start(wt, "backend", "b1", docker);
    expect(ctx).toContain(`The main checkout (${root}) is mounted read-only here`);
    expect(ctx).not.toContain(`The main checkout (${wt})`);
    expect(ctx).toContain(`${wt}) instead`);
    // the session's state is in the worktree, the pointer and the lanes are in main, no record in the worktree's lanes
    expect(readState(wt).active_task).toBe(TASK);
    expect(fs.readdirSync(sessionDir(root))).toEqual(["worktree.json"]);
    expect(path.resolve(wt, shownRoute(ctx))).toBe(lane(root, SCOPE, "test", "backend.1.md"));
    expect(fs.existsSync(lane(wt))).toBe(false);
    for (const dir of ["epics", "maestro-tasks", "logs", "maestro-metrics"])
      expect(fs.existsSync(path.join(wt, ".claude", dir, "x")), dir).toBe(false);
  });
});

describe("the task-routing hook in a worktree (292)", () => {
  const routed = (cfgPath: string) => JSON.parse(fs.readFileSync(cfgPath, "utf8")).use_maestro_tasks;
  const fire = (wt: string, env: NodeJS.ProcessEnv) =>
    script(
      wt,
      "maestro-enable-task-routing.cjs",
      [],
      { cwd: wt, hook_event_name: "UserPromptExpansion", command_name: "to-maestro-tasks" },
      env
    );

  it("writes the setting to the main checkout's config, leaving the worktree's tracked copy alone", async () => {
    const { root, wt } = await started(true);
    const before = fs.readFileSync(path.join(wt, ".claude", "maestro.json"), "utf8");
    fire(wt, {});
    expect(routed(path.join(root, ".claude", "maestro.json"))).toBe(true);
    expect(fs.readFileSync(path.join(wt, ".claude", "maestro.json"), "utf8")).toBe(before);
  });

  it("writes nothing in a Docker worker, whose main checkout is read-only", async () => {
    const { root, wt } = await started(true);
    const before = fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8");
    fire(wt, { MAESTRO_WORKER_RUNTIME: "docker" });
    expect(fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8")).toBe(before);
  });
});

describe("a session in a linked worktree with no block yet (294)", () => {
  it("is shown, and may write, its session-scoped lane in the main checkout", async () => {
    const { root, wt } = await started(true);
    script(wt, "maestro-set-session-workflow.cjs", ["feature"]);
    expect(readState(wt).worktree).toBeUndefined();
    const target = shownRoute(start(wt, "backend", "b1"));
    expect(target.startsWith(`${lane(root)}/session-`)).toBe(true);
    // The confined reviewer's own check accepts main's lane as well.
    expect(guard(wt, "reviewer", path.join(path.dirname(target), "reviewer.1.md"))).toBe("allow");
    put(target, "FREEFORM-294\n");
    stop(wt, "backend", "b1", '"verdict": "SUCCESS"\nHANDOFF: success');
    expect(start(wt, "test", "t1")).toContain("FREEFORM-294");
    expect(fs.existsSync(lane(wt))).toBe(false);
  });

  it("a command that starts no task does not bind a session that has only its log there", async () => {
    const { root, wt } = await started(false);
    script(wt, "maestro-task-status.cjs", ["handoff-issues"]);
    expect(fs.existsSync(sessionDir(root))).toBe(false);
    expect(fs.existsSync(path.join(sessionDir(wt), "session.json"))).toBe(false);
  });

  it("a session bound by an older runtime (pointer, no block) gets its block on the next call", async () => {
    const { root, wt } = await started(true);
    script(wt, "maestro-task-status.cjs", ["claim", TASK]);
    const file = path.join(sessionDir(wt), "session.json");
    const { worktree: _dropped, ...old } = readState(wt);
    fs.writeFileSync(file, JSON.stringify(old));
    script(wt, "maestro-task-status.cjs", ["handoff-issues"]);
    expect(readState(wt)).toEqual({ ...old, worktree: { path: wt, branch: SCOPE, main_root: root } });
  });
});

describe("shared lane ownership (294)", () => {
  it("leaving a scope from a worktree keeps the lanes another session in the main checkout still owns", async () => {
    const { root, wt } = await started(true);
    const file = lane(root, SCOPE, "test", "backend.1.md");
    put(file, "x\n");
    fs.mkdirSync(sessionDir(root, "other"), { recursive: true });
    const other = path.join(sessionDir(root, "other"), "session.json");
    fs.writeFileSync(other, JSON.stringify({ active_task: TASK }));
    retireScope(wt, SCOPE, SESSION);
    expect(fs.existsSync(file)).toBe(true);
    fs.writeFileSync(other, "{}");
    retireScope(wt, SCOPE, SESSION);
    expect(fs.existsSync(file)).toBe(false);
  });

  it("the write guard's shared folders are the ones a Docker worker gets writable", () => {
    expect(MAIN_CHECKOUT_SHARED_DIRS.map((d) => `.claude/${d}`).sort()).toEqual([...SHARED_WRITABLE_DIRS].sort());
  });
});
