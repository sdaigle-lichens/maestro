// `210`: `mark-merged` cleans up a task's worktree and branch the way `merge` does, through the one
// clean-up both call. Real git repos and real worktrees under os.tmpdir(), the REAL installed
// `maestro-task-status.cjs`, HOME pinned and CLAUDE_CODE_SESSION_ID set or deleted per spawn, the
// same harness as worktree-merge.test.ts (076). Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

const SESSION_A = "sess-aaa-210";
const SESSION_B = "sess-bbb-210";
const PR = "https://example.test/pr/210";
/** `shellQuote` in the script always single-quotes, so the printed command quotes each path this way. */
const q = (s: string) => `'${s}'`;

let tmp: string;
let REPORTS_DB: string;
let PROJECT_TAGS_DB: string;
let HANDOFFS_DB: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-210-mm-")));
  REPORTS_DB = path.join(tmp, "report-defaults.sqlite");
  PROJECT_TAGS_DB = path.join(tmp, "project-tags.sqlite");
  HANDOFFS_DB = path.join(tmp, "handoff-defaults.sqlite");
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

function hookEnv(projectDir: string, sessionId: string | null): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: projectDir,
    HOME: tmp,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  if (sessionId === null) delete env.CLAUDE_CODE_SESSION_ID;
  else env.CLAUDE_CODE_SESSION_ID = sessionId;
  return env;
}

function cli(dir: string, args: string[], sessionId: string | null) {
  const res = runScript([path.join(dir, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    encoding: "utf8",
    env: hookEnv(dir, sessionId),
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const tasksDir = (root: string) => path.join(root, ".claude", "maestro-tasks");
const sessionDir = (root: string, id: string) => path.join(root, ".claude", "maestro_sessions", id);
const wtPathFor = (root: string, n: string) => path.join(path.dirname(root), `${path.basename(root)}-task-${n}`);
const trackerOf = (root: string) => JSON.parse(fs.readFileSync(path.join(tasksDir(root), "status.json"), "utf8"));

function writeTask(root: string, filename: string, title: string) {
  fs.mkdirSync(tasksDir(root), { recursive: true });
  fs.writeFileSync(path.join(tasksDir(root), filename), `# ${title}\n\n## Blocked by\n\nNone\n`);
}

function makeLiveSession(root: string, id: string) {
  fs.mkdirSync(sessionDir(root, id), { recursive: true });
  fs.writeFileSync(path.join(sessionDir(root, id), "log.jsonl"), '{"kind":"tool_call"}\n');
}

async function installed(): Promise<string> {
  return fromTemplate("installed", path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(root, PLUGIN_ROOT, REPORTS_DB, PROJECT_TAGS_DB, HANDOFFS_DB);
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    fs.writeFileSync(path.join(root, "f.txt"), "base\n");
    writeTask(root, "001-a.md", "A");
    writeTask(root, "002-b.md", "B");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"); // `182`
  });
}

/** Session A holds 001; session B claims 002 and gets worktree task-002. */
async function withWorktree(): Promise<{ root: string; wt: string }> {
  const root = await installed();
  makeLiveSession(root, SESSION_A);
  makeLiveSession(root, SESSION_B);
  expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
  expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");
  cli(root, ["worktree", "002-b.md"], SESSION_B);
  const wt = wtPathFor(root, "002");
  expect(fs.statSync(wt).isDirectory()).toBe(true);
  return { root, wt };
}

/** Commit a change in the worktree and mark the task done, as the worker does. */
function finish(wt: string, file = "work.txt", content = "w\n") {
  fs.writeFileSync(path.join(wt, file), content);
  git(wt, "add", "-A");
  git(wt, "commit", "-q", "-m", "work");
  expect(cli(wt, ["done", "002-b.md"], SESSION_B).code).toBe(0);
}

/** The worker's pull request is recorded against the task's branch head, from the main checkout. */
function recordPr(root: string, wt: string) {
  const head = git(wt, "rev-parse", "HEAD");
  const r = cli(root, ["land-result", "002-b.md", "pr-opened", PR, "--head", head], null);
  expect(r.code, r.stdout + r.stderr).toBe(0);
  return head;
}

describe("mark-merged clean-up (210): a pull request merged as a merge commit", () => {
  it("removes the worktree, deletes the branch, restores the session state first, and prints what it removed", async () => {
    const { root, wt } = await withWorktree();
    finish(wt);
    recordPr(root, wt);
    // The worker's log moved into the worktree when it was created; a later append lands there too.
    fs.appendFileSync(
      path.join(wt, ".claude", "maestro_sessions", SESSION_B, "log.jsonl"),
      '{"kind":"subagent_start"}\n'
    );
    git(root, "merge", "-q", "--no-ff", "-m", "Merge PR 210", "task-002");

    const r = cli(root, ["mark-merged", "002-b.md"], null);

    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain(`removed worktree ${wt} and branch task-002`);
    expect(r.stdout).not.toContain("note:");
    expect(fs.existsSync(wt)).toBe(false);
    expect(git(root, "worktree", "list")).not.toContain(wt);
    expect(git(root, "branch", "--list", "task-002")).toBe("");
    // Restored from the worktree before its removal: a post-mortem after the merge still has the timeline.
    const log = fs.readFileSync(path.join(sessionDir(root, SESSION_B), "log.jsonl"), "utf8");
    expect(log).toContain('"subagent_start"');
    const state = JSON.parse(fs.readFileSync(path.join(sessionDir(root, SESSION_B), "session.json"), "utf8"));
    expect(state.worktree).toBeUndefined();
    // The session pointer aimed at the removed worktree is dropped; session A is untouched.
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "worktree.json"))).toBe(false);
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_A), "log.jsonl"))).toBe(true);
    expect(trackerOf(root)["002-b.md"].landing).toMatchObject({ result: "merged" });
  });

  it("a worktree already removed by hand: mark-merged deletes the merged branch and says so", async () => {
    const { root, wt } = await withWorktree();
    finish(wt);
    recordPr(root, wt);
    git(root, "merge", "-q", "--no-ff", "-m", "Merge PR 210", "task-002");
    git(root, "worktree", "remove", wt);

    const r = cli(root, ["mark-merged", "002-b.md"], null);

    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain("deleted branch task-002");
    expect(git(root, "branch", "--list", "task-002")).toBe("");
    expect(trackerOf(root)["002-b.md"].landing).toMatchObject({ result: "merged" });
  });
});

describe("mark-merged clean-up (210): a squash merge with --merged-as", () => {
  it("refuses without --merged-as, then removes the worktree, keeps the branch, and prints the exact branch -D command", async () => {
    const { root, wt } = await withWorktree();
    finish(wt);
    recordPr(root, wt);
    git(root, "merge", "--squash", "-q", "task-002");
    git(root, "commit", "-q", "-m", "Squash task-002 (PR 210)");
    const squashed = git(root, "rev-parse", "HEAD");

    // The PR head is not on the default branch, so the plain form refuses and changes nothing.
    const refused = cli(root, ["mark-merged", "002-b.md"], null);
    expect(refused.code).toBe(1);
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(root, "branch", "--list", "task-002")).toContain("task-002");

    const r = cli(root, ["mark-merged", "002-b.md", "--merged-as", squashed], null);

    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(fs.existsSync(wt)).toBe(false);
    expect(git(root, "worktree", "list")).not.toContain(wt);
    // Not force-deleted: the branch stays, and the printed command is the one for the user to run.
    expect(git(root, "branch", "--list", "task-002")).toContain("task-002");
    expect(r.stdout).toContain(`git -C ${q(root)} branch -D task-002`);
    expect(r.stdout).toContain(`removed worktree ${wt}`);
    expect(r.stdout).not.toContain("deleted branch");
    expect(trackerOf(root)["002-b.md"].landing).toMatchObject({ result: "merged", sha: squashed });
  });
});

describe("mark-merged clean-up (210): the sandbox blocks the worktree removal", () => {
  it("still marks the task merged, names the exact ! command, and keeps the worktree and branch", async () => {
    const { root, wt } = await withWorktree();
    finish(wt);
    recordPr(root, wt);
    // A modified tracked file makes `git worktree remove` (no --force) refuse.
    fs.writeFileSync(path.join(wt, "work.txt"), "uncommitted\n");
    git(root, "merge", "-q", "--no-ff", "-m", "Merge PR 210", "task-002");

    const r = cli(root, ["mark-merged", "002-b.md"], null);

    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain("marked merged");
    expect(r.stdout).toContain("could not remove worktree");
    expect(r.stdout).toContain(`! git -C ${q(root)} worktree remove ${q(wt)}`);
    expect(r.stdout).not.toContain("removed worktree");
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(root, "branch", "--list", "task-002")).toContain("task-002");
    expect(trackerOf(root)["002-b.md"].landing).toMatchObject({ result: "merged" });
  });
});

describe("merge (210): the shared clean-up leaves merge's behaviour as it was", () => {
  it("merge still removes the worktree, deletes the branch and drops the session pointer", async () => {
    const { root, wt } = await withWorktree();
    finish(wt);

    const r = cli(root, ["merge", "002"], null);

    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain("merged task-002 into main");
    expect(fs.existsSync(wt)).toBe(false);
    expect(git(root, "branch", "--list", "task-002")).toBe("");
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "worktree.json"))).toBe(false);
  });
});
