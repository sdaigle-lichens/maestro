// `282`: landing cleanup frees the checkout's disk space, the worker modules left behind are removed, and a leftover
// `.git/config.lock` placeholder is named, never deleted. Real git repos and worktrees under os.tmpdir(), the REAL
// installed `maestro-task-status.cjs`, HOME pinned. Nothing is mocked.

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { createEpic, addWorker, removeWorker, linkTasks } from "../../src/core/epics.js";
import { recordWorkerModulesTask, workerModulesDir } from "../../src/core/worker-runtime.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

const SESSION_A = "sess-aaa-282";
const SESSION_B = "sess-bbb-282";
/** `shellQuote` in the script always single-quotes, so the printed command quotes each path this way. */
const q = (s: string) => `'${s}'`;

let tmp: string;
let REPORTS_DB: string;
let PROJECT_TAGS_DB: string;
let HANDOFFS_DB: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-282-mm-")));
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
  fs.writeFileSync(path.join(root, ".gitignore"), "target/\nnode_modules/\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "ignore");
  makeLiveSession(root, SESSION_A);
  makeLiveSession(root, SESSION_B);
  expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
  expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");
  cli(root, ["worktree", "002-b.md"], SESSION_B);
  const wt = wtPathFor(root, "002");
  expect(fs.statSync(wt).isDirectory()).toBe(true);
  return { root, wt };
}

/** Commit a change in the worktree, mark the task done, and merge it, as a landed task. */
function landed(root: string, wt: string) {
  fs.writeFileSync(path.join(wt, "work.txt"), "w\n");
  git(wt, "add", "-A");
  git(wt, "commit", "-q", "-m", "work");
  expect(cli(wt, ["done", "002-b.md"], SESSION_B).code).toBe(0);
  git(root, "merge", "-q", "--no-ff", "-m", "Merge 282", "task-002");
}

/** What a Rust build leaves: a big git-ignored folder in the worktree. */
function fillIgnored(wt: string): string {
  const target = path.join(wt, "target", "debug");
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, "blob.bin"), "x".repeat(4096));
  fs.mkdirSync(path.join(wt, "node_modules", "dep"), { recursive: true });
  fs.writeFileSync(path.join(wt, "node_modules", "dep", "index.js"), "1\n");
  return path.join(wt, "target");
}

describe("landing cleanup deletes the ignored files first (282)", () => {
  it("a clean worktree loses its ignored files and is then removed", async () => {
    const { root, wt } = await withWorktree();
    landed(root, wt);
    fillIgnored(wt);
    const r = cli(root, ["mark-merged", "002-b.md"], null);
    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain(`removed worktree ${wt}`);
    expect(fs.existsSync(wt)).toBe(false);
  });

  it("a removal that fails afterwards (a locked worktree) has already left no ignored files", async () => {
    const { root, wt } = await withWorktree();
    landed(root, wt);
    const target = fillIgnored(wt);
    git(root, "worktree", "lock", wt);
    const r = cli(root, ["mark-merged", "002-b.md"], null);
    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain("could not remove worktree");
    expect(fs.existsSync(wt)).toBe(true);
    expect(fs.existsSync(target)).toBe(false);
    expect(fs.existsSync(path.join(wt, "node_modules"))).toBe(false);
    // tracked files are untouched
    expect(fs.readFileSync(path.join(wt, "work.txt"), "utf8")).toBe("w\n");
  });

  it("a worktree with a tracked change is left untouched, ignored files included", async () => {
    const { root, wt } = await withWorktree();
    landed(root, wt);
    const target = fillIgnored(wt);
    fs.writeFileSync(path.join(wt, "work.txt"), "changed\n");
    const r = cli(root, ["mark-merged", "002-b.md"], null);
    expect(r.stdout).toContain("could not remove worktree");
    expect(fs.existsSync(path.join(target, "debug", "blob.bin"))).toBe(true);
    expect(fs.existsSync(path.join(wt, "node_modules", "dep", "index.js"))).toBe(true);
    expect(fs.existsSync(wt)).toBe(true);
  });

  it("a worktree with an untracked file is left untouched, ignored files included", async () => {
    const { root, wt } = await withWorktree();
    landed(root, wt);
    const target = fillIgnored(wt);
    fs.writeFileSync(path.join(wt, "scratch.txt"), "mine\n");
    const r = cli(root, ["mark-merged", "002-b.md"], null);
    expect(r.stdout).toContain("could not remove worktree");
    expect(fs.existsSync(path.join(target, "debug", "blob.bin"))).toBe(true);
    expect(fs.existsSync(path.join(wt, "scratch.txt"))).toBe(true);
  });
});

describe("a landed task's worker node_modules does not stay behind (282)", () => {
  it("mark-merged removes the folder of a worker no epic record names, and only that task's", async () => {
    const { root, wt } = await withWorktree();
    landed(root, wt);
    const mine = workerModulesDir(tmp, root, "w-mine");
    const other = workerModulesDir(tmp, root, "w-other");
    for (const [dir, task] of [
      [mine, "002-b.md"],
      [other, "001-a.md"],
    ] as const) {
      fs.mkdirSync(path.join(dir, "node_modules", "dep"), { recursive: true });
      recordWorkerModulesTask(dir, task);
    }
    const r = cli(root, ["mark-merged", "002-b.md"], null);
    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(fs.existsSync(mine)).toBe(false);
    expect(fs.existsSync(other)).toBe(true);
  });

  it("a worktree that could not be removed leaves the folder too (the worker may still resume)", async () => {
    const { root, wt } = await withWorktree();
    landed(root, wt);
    const mine = workerModulesDir(tmp, root, "w-mine");
    fs.mkdirSync(mine, { recursive: true });
    recordWorkerModulesTask(mine, "002-b.md");
    git(root, "worktree", "lock", wt);
    cli(root, ["mark-merged", "002-b.md"], null);
    expect(fs.existsSync(mine)).toBe(true);
  });

  it("a worker still recorded for the landed task keeps its folder (finish-worker owns it)", async () => {
    const { root, wt } = await withWorktree();
    landed(root, wt);
    createEpic(root, "e1");
    linkTasks(root, "e1", ["002-b.md"]);
    addWorker(root, "e1", "e1-3", "002-b.md", undefined, { runtime: "docker", manager_approval: false });
    const mine = workerModulesDir(tmp, root, "e1-3");
    fs.mkdirSync(path.join(mine, "node_modules", "dep"), { recursive: true });
    recordWorkerModulesTask(mine, "002-b.md");
    cli(root, ["mark-merged", "002-b.md"], null);
    expect(fs.existsSync(path.join(mine, "node_modules", "dep"))).toBe(true);
  });

  it("remove-worker removes a docker worker's folder through the same removal", async () => {
    const root = await installed();
    createEpic(root, "e1");
    addWorker(root, "e1", "e1-1", "001-a.md", undefined, { runtime: "docker", manager_approval: false });
    addWorker(root, "e1", "e1-2", "002-b.md", undefined, { runtime: "host", manager_approval: false });
    const docker = workerModulesDir(tmp, root, "e1-1");
    const host = workerModulesDir(tmp, root, "e1-2");
    fs.mkdirSync(docker, { recursive: true });
    fs.mkdirSync(host, { recursive: true });
    removeWorker(root, "e1", "e1-1", tmp);
    removeWorker(root, "e1", "e1-2", tmp);
    expect(fs.existsSync(docker)).toBe(false);
    expect(fs.existsSync(host)).toBe(true);
  });
});

describe("a leftover .git/config.lock stops only a command that writes .git/config (282, 388)", () => {
  const lockOf = (root: string) => path.join(root, ".git", "config.lock");
  let savedWait: string | undefined;
  beforeAll(() => {
    savedWait = process.env.MAESTRO_CONFIG_LOCK_WAIT_MS;
    process.env.MAESTRO_CONFIG_LOCK_WAIT_MS = "700";
  });
  afterAll(() => {
    if (savedWait === undefined) delete process.env.MAESTRO_CONFIG_LOCK_WAIT_MS;
    else process.env.MAESTRO_CONFIG_LOCK_WAIT_MS = savedWait;
  });
  function placeholder(root: string, content = "", mode = 0o444) {
    fs.writeFileSync(lockOf(root), content);
    fs.chmodSync(lockOf(root), mode);
  }
  /** Task 002 claimed by session B, the state the worktree and merge steps start from. */
  function claimed(root: string) {
    makeLiveSession(root, SESSION_A);
    makeLiveSession(root, SESSION_B);
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
    expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");
  }
  /** The stop names the running sandboxed command first and the rm last, and deletes nothing. */
  function expectStopText(stderr: string, root: string, why: string) {
    const first = stderr.indexOf("First: a sandboxed command still running");
    const rm = stderr.lastIndexOf(`  ! rm -f ${q(lockOf(root))}`);
    expect(stderr).toContain(why);
    expect(stderr).toContain("sandbox placeholder");
    expect(first).toBeGreaterThan(-1);
    expect(rm).toBeGreaterThan(first);
    expect(stderr).toContain("Nothing was changed and this command did not delete the file.");
    expect(stderr.trimEnd().endsWith(`! rm -f ${q(lockOf(root))}`)).toBe(true);
  }

  it.each([
    ["sync", ["sync"]],
    ["worktree from a local start point", ["worktree", "002-b.md"]],
  ])("%s writes no .git/config, so the placeholder does not stop it (388)", async (_name, args) => {
    const root = await installed();
    claimed(root);
    placeholder(root);
    const r = cli(root, args, SESSION_B);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stderr).not.toContain("stopped before any git step");
    expect(fs.existsSync(lockOf(root))).toBe(true);
    if (args[0] === "worktree") expect(fs.statSync(wtPathFor(root, "002")).isDirectory()).toBe(true);
  });

  it("a worktree that records an upstream is stopped: the running command first, the rm last, nothing deleted", async () => {
    const root = await installed();
    claimed(root);
    git(root, "update-ref", "refs/remotes/origin/task-002", "HEAD"); // pushed: the start point is its upstream
    placeholder(root);
    const started = Date.now();
    const r = cli(root, ["worktree", "002-b.md"], SESSION_B);
    expect(Date.now() - started).toBeGreaterThanOrEqual(650);
    expect(r.code).toBe(1);
    expectStopText(
      r.stderr,
      root,
      "worktree stopped before any git step: creating branch task-002 with its upstream origin/task-002 writes .git/config"
    );
    expect(fs.existsSync(wtPathFor(root, "002"))).toBe(false);
    expect(fs.existsSync(lockOf(root))).toBe(true);
  });

  it("a merge that deletes a branch with a config section is stopped the same way, and merges nothing", async () => {
    const { root, wt } = await withWorktree();
    fs.writeFileSync(path.join(wt, "work.txt"), "w\n");
    git(wt, "add", "-A");
    git(wt, "commit", "-q", "-m", "work");
    expect(cli(root, ["done", "002-b.md"], SESSION_B).code).toBe(0);
    git(root, "config", "branch.task-002.remote", "origin");
    const before = git(root, "rev-parse", "main");
    placeholder(root);
    const r = cli(root, ["merge", "002-b.md"], SESSION_B);
    expect(r.code).toBe(1);
    expectStopText(
      r.stderr,
      root,
      "merge stopped before any git step: deleting branch task-002 and its config section writes .git/config"
    );
    expect(git(root, "rev-parse", "main")).toBe(before);
    expect(fs.existsSync(lockOf(root))).toBe(true);
  });

  it("a non-empty lock, a writable empty lock, a /dev/null link and no lock are never reported (282)", async () => {
    const root = await installed();
    placeholder(root, "pid 123\n", 0o444);
    expect(cli(root, ["sync"], null).stderr).not.toContain("config.lock");
    fs.rmSync(lockOf(root), { force: true });
    placeholder(root, "", 0o644);
    expect(cli(root, ["sync"], null).stderr).not.toContain("config.lock");
    fs.rmSync(lockOf(root), { force: true });
    fs.symlinkSync("/dev/null", lockOf(root));
    const viaDevNull = cli(root, ["sync"], null);
    expect(viaDevNull.code).toBe(0);
    expect(viaDevNull.stderr).not.toContain("config.lock");
    fs.rmSync(lockOf(root), { force: true });
    expect(cli(root, ["sync"], null).code).toBe(0);
  });
});
