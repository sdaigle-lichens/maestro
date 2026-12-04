// 223: the worktree note handoff-issues prints for a missing payload names a Docker worker ONLY when the
// worker runs in Docker (MAESTRO_WORKER_RUNTIME=docker). A host worktree run keeps the original wording.
// Real git repo and the real installed scripts under /tmp/claude-501; nothing mocked. The setup mirrors
// worktree-channel-delivery.test.ts (104), with the runtime variable set per call and never inherited.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";

const PLUGIN_ROOT = fileURLToPath(new URL("../../../../plugins/maestro", import.meta.url));

vi.setConfig({ testTimeout: 30_000 });

const BASE = "/tmp/claude-501/maestro-223-note";
const HOME = "/tmp/claude-501/maestro-223-note/home";
const ROOT = "/tmp/claude-501/maestro-223-note/repo";
const WT = "/tmp/claude-501/maestro-223-note/repo-task-002";
const ROOT_SCRIPT = "/tmp/claude-501/maestro-223-note/repo/.claude/scripts/maestro-task-status.cjs";
const WT_SCRIPT = "/tmp/claude-501/maestro-223-note/repo-task-002/.claude/scripts/maestro-task-status.cjs";
const STATE_B =
  "/tmp/claude-501/maestro-223-note/repo-task-002/.claude/maestro_sessions/sess-223-note-bbb/session.json";
const LIVE_A = "/tmp/claude-501/maestro-223-note/repo/.claude/maestro_sessions/sess-223-note-aaa";
const LIVE_B = "/tmp/claude-501/maestro-223-note/repo/.claude/maestro_sessions/sess-223-note-bbb";
const LIVE_A_LOG = "/tmp/claude-501/maestro-223-note/repo/.claude/maestro_sessions/sess-223-note-aaa/log.jsonl";
const LIVE_B_LOG = "/tmp/claude-501/maestro-223-note/repo/.claude/maestro_sessions/sess-223-note-bbb/log.jsonl";
const SESSION_A = "sess-223-note-aaa";
const SESSION_B = "sess-223-note-bbb";

beforeEach(() => {
  fs.rmSync(BASE, { recursive: true, force: true });
  fs.mkdirSync(HOME, { recursive: true });
});
afterEach(() => {
  fs.rmSync(BASE, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** The environment a session runs with: the runtime variable is exactly as given, or absent. */
function hookEnv(projectDir: string, sessionId: string, runtime: string | undefined): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: projectDir,
    HOME,
    CLAUDE_CODE_SESSION_ID: sessionId,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  delete env.MAESTRO_WORKER_RUNTIME;
  if (runtime !== undefined) env.MAESTRO_WORKER_RUNTIME = runtime;
  return env;
}

function cli(script: string, projectDir: string, args: string[], sessionId: string, runtime: string | undefined) {
  const r = spawnSync("node", [script, ...args], {
    encoding: "utf8",
    env: hookEnv(projectDir, sessionId, runtime),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

function liveSession(sessionDir: string, logFile: string) {
  fs.mkdirSync(sessionDir, { recursive: true });
  fs.writeFileSync(logFile, '{"kind":"tool_call"}\n');
}

/** Session A (main checkout) holds 001; session B holds 002 in a worktree. */
async function setup(): Promise<void> {
  fs.mkdirSync(ROOT, { recursive: true });
  git(ROOT, "init", "-q", "-b", "main");
  writeConfig(ROOT, defaultish);
  await installRuntime(
    ROOT,
    PLUGIN_ROOT,
    "/tmp/claude-501/maestro-223-note/report-defaults.sqlite",
    "/tmp/claude-501/maestro-223-note/project-tags.sqlite",
    "/tmp/claude-501/maestro-223-note/handoff-defaults.sqlite"
  );
  fs.writeFileSync("/tmp/claude-501/maestro-223-note/repo/app.txt", "main\n");
  fs.mkdirSync("/tmp/claude-501/maestro-223-note/repo/.claude/maestro-tasks", { recursive: true });
  fs.writeFileSync(
    "/tmp/claude-501/maestro-223-note/repo/.claude/maestro-tasks/001-a.md",
    "# 001-a.md\n\n## Blocked by\n\nNone\n"
  );
  fs.writeFileSync(
    "/tmp/claude-501/maestro-223-note/repo/.claude/maestro-tasks/002-b.md",
    "# 002-b.md\n\n## Blocked by\n\nNone\n"
  );
  git(ROOT, "add", "-A");
  git(ROOT, "commit", "-q", "-m", "init");
  git(ROOT, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  liveSession(LIVE_A, LIVE_A_LOG);
  liveSession(LIVE_B, LIVE_B_LOG);
  cli(ROOT_SCRIPT, ROOT, ["claim", "001-a.md"], SESSION_A, undefined);
  cli(ROOT_SCRIPT, ROOT, ["claim", "002-b.md"], SESSION_B, undefined);
  cli(ROOT_SCRIPT, ROOT, ["worktree", "002-b.md"], SESSION_B, undefined);
}

const missingPayload = {
  kind: "missing_payload",
  agent: "test",
  agent_id: "t1",
  label: "success",
  message: "Expected .claude/channels/reviewer/test.1.md.",
};

/** Seeds handoff_issues into the worktree's own session state for session B. */
function seedIssues(issues: unknown[]) {
  const s = fs.existsSync(STATE_B) ? JSON.parse(fs.readFileSync(STATE_B, "utf8")) : {};
  s.handoff_issues = issues;
  fs.writeFileSync(STATE_B, JSON.stringify(s));
}

describe("handoff-issues worktree note names a Docker worker only in Docker (223)", () => {
  it("a Docker worker's note gives the quiet, do-not-stop lead and keeps the sanctioned write", async () => {
    await setup();
    seedIssues([missingPayload]);

    const run = cli(WT_SCRIPT, WT, ["handoff-issues"], SESSION_B, "docker");
    expect(run.code, run.stderr).toBe(0);
    expect(run.stdout).toContain("NO PAYLOAD written for HANDOFF: success");
    expect(run.stdout).toContain("Worktree run (a Docker worker) — the missing-payload advice above");
    expect(run.stdout).toContain("(do it quietly; do not stop)");
    expect(run.stdout).not.toContain("Worktree run — the missing-payload advice above");
    // The write itself is unchanged: the orchestrator writes the file into the main checkout.
    expect(run.stdout).toContain("YOU write the channel file");
    expect(run.stdout).toContain("/tmp/claude-501/maestro-223-note/repo/<that path>");
    expect(run.stdout).toContain("do not ask the user");
  });

  it.each([[undefined], ["host"]])(
    "a host worktree run (MAESTRO_WORKER_RUNTIME=%s) keeps the original lead and never says Docker",
    async (runtime) => {
      await setup();
      seedIssues([missingPayload]);

      const run = cli(WT_SCRIPT, WT, ["handoff-issues"], SESSION_B, runtime);
      expect(run.code, run.stderr).toBe(0);
      expect(run.stdout).toContain("Worktree run — the missing-payload advice above");
      expect(run.stdout).toContain("YOU write the channel file");
      expect(run.stdout).not.toContain("Docker worker");
      expect(run.stdout).not.toContain("do it quietly");
    }
  );

  it("a Docker worker with only a missing HANDOFF line gets no worktree note at all", async () => {
    await setup();
    seedIssues([{ kind: "missing", agent: "test", agent_id: "t1", message: "no line" }]);

    const run = cli(WT_SCRIPT, WT, ["handoff-issues"], SESSION_B, "docker");
    expect(run.stdout).toContain("NO HANDOFF line");
    expect(run.stdout).not.toContain("Worktree run");
    expect(run.stdout).not.toContain("Docker worker");
  });
});
