// `365`: a `Merge request:` report and `approval-request --stop merge` are refused while the task worktree
// holds uncommitted changes that docker-merge would refuse over (the task's review brief included); the
// commit stop is not checked. The tolerated lines are docker-merge's own (`isToleratedWorktreeStatusLine`).
// Real git repository and worktree, the real epic CLI.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { checkTaskWorktreeCommitted, isToleratedWorktreeStatusLine } from "../../src/core/landing-guards.js";
import { createEpic } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const CLI = path.join(scripts, "maestro-epic.cjs");
const TASK = "365-merge-check.md";
const REVIEW = ".claude/maestro-tasks/365-merge-check.review.md";

let tmp: string;
let root: string;
let wt: string;
let sha: string;

function env() {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
  out.CLAUDE_PROJECT_DIR = root;
  delete out.MAESTRO_WORKER_RUNTIME;
  return out;
}

const git = (dir: string, ...args: string[]) => {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-C", dir, ...args], {
    encoding: "utf8",
    env: env(),
  });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

const runner = (cwd: string, args: string[]) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: env() });
  return { ok: r.status === 0, out: (r.stdout || "").trim() };
};

const cli = (args: string[]) => runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env() });

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-365-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), "# task\n");
  git(tmp, "init", "-q", "-b", "main", root);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  git(root, "update-ref", "refs/remotes/origin/main", "HEAD");
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  wt = path.join(tmp, "proj-task-365");
  git(root, "worktree", "add", "-q", "-b", "task-365", wt);
  fs.writeFileSync(path.join(wt, "work.txt"), "the task's work\n");
  git(wt, "add", "work.txt");
  git(wt, "commit", "-q", "-m", "task-365: work");
  sha = git(wt, "rev-parse", "HEAD");
  createEpic(root, "e365");
  setTaskEpic(root, [TASK], "e365");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const dirtyReview = () => fs.writeFileSync(path.join(wt, REVIEW), "# review brief\n");

describe("checkTaskWorktreeCommitted (365)", () => {
  it("refuses an uncommitted review brief in the task worktree, naming it", () => {
    dirtyReview();
    const v = checkTaskWorktreeCommitted(runner, root, { task: TASK, action: "report" });
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.kind).toBe("dirty");
    expect(v.paths).toEqual([REVIEW]);
    expect(v.message).toContain(REVIEW);
    expect(v.message).toMatch(/^report REFUSED/);
    expect(v.message).toContain("Commit these files on task-365 first");
  });

  it("names a modified tracked file too (a trimmed first status line keeps its path)", () => {
    fs.appendFileSync(path.join(wt, "work.txt"), "more\n");
    const v = checkTaskWorktreeCommitted(runner, root, { task: TASK, action: "approval-request" });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.paths).toEqual(["work.txt"]);
  });

  it("passes a clean worktree, and one whose only change is docker-merge's tolerated .claude/maestro.json", () => {
    expect(checkTaskWorktreeCommitted(runner, root, { task: TASK, action: "report" })).toEqual({
      ok: true,
      worktree: wt,
    });
    fs.writeFileSync(path.join(wt, ".claude", "maestro.json"), "{}");
    expect(git(wt, "status", "--porcelain").split("\n")).toEqual(["?? .claude/maestro.json"]);
    expect(checkTaskWorktreeCommitted(runner, root, { task: TASK, action: "report" }).ok).toBe(true);
  });

  it("passes a task branch with no worktree (merge has nothing to remove)", () => {
    git(root, "worktree", "remove", wt);
    expect(checkTaskWorktreeCommitted(runner, root, { task: TASK, action: "report" })).toEqual({
      ok: true,
      worktree: null,
    });
  });

  it("fails closed: unreadable worktree list, unreadable status, no task number", () => {
    const failing = () => ({ ok: false, out: "" });
    expect(checkTaskWorktreeCommitted(failing, root, { task: TASK, action: "report" }).ok).toBe(false);
    const statusFails = (cwd: string, args: string[]) =>
      args[0] === "status" ? { ok: false, out: "" } : runner(cwd, args);
    const v = checkTaskWorktreeCommitted(statusFails, root, { task: TASK, action: "report" });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.kind).toBe("unreadable");
    expect(checkTaskWorktreeCommitted(runner, root, { task: "notes.md", action: "report" }).ok).toBe(false);
  });
});

describe("the tolerated set is docker-merge's own (365)", () => {
  it("tolerates exactly the two untracked .claude lines, nothing under .claude/maestro-tasks/", () => {
    expect(isToleratedWorktreeStatusLine("?? .claude/maestro.json")).toBe(true);
    expect(isToleratedWorktreeStatusLine("?? .claude/")).toBe(true);
    expect(isToleratedWorktreeStatusLine(`?? ${REVIEW}`)).toBe(false);
    expect(isToleratedWorktreeStatusLine(" M .claude/maestro.json")).toBe(false);
  });

  it("maestro-task-status.cjs (merge and docker-merge, and merge-plan) filters with the same function and keeps no copy", () => {
    const src = fs.readFileSync(path.join(scripts, "maestro-task-status.cjs"), "utf8");
    expect(src.match(/!isToleratedWorktreeStatusLine\(l\)/g)?.length).toBe(2);
    expect(src).not.toMatch(/l !== "\?\? \.claude\//);
  });
});

describe("the epic CLI (365)", () => {
  const writeBody = () => {
    const f = path.join(tmp, "merge-request.md");
    fs.writeFileSync(f, `Merge request: ${TASK} at commit ${sha}\n`);
    return f;
  };

  it("a Merge request: report is refused while the review brief is uncommitted, naming it; nothing is written", () => {
    dirtyReview();
    const r = cli(["report", "--task", TASK, "--file", writeBody(), "--from", "w365"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("report REFUSED");
    expect(r.stderr).toContain(REVIEW);
    expect(
      fs.existsSync(path.join(root, ".claude", "epics", "e365", "inbox"))
        ? fs.readdirSync(path.join(root, ".claude", "epics", "e365", "inbox"))
        : []
    ).toEqual([]);
  });

  it("the same report passes once the worktree is clean", () => {
    const r = cli(["report", "--task", TASK, "--file", writeBody(), "--from", "w365"]);
    expect(r.stderr).not.toContain("REFUSED");
    expect(r.status).toBe(0);
  });

  it("approval-request --stop merge on a dirty task worktree is refused the same way", () => {
    dirtyReview();
    const r = cli(["approval-request", "--task", TASK, "--stop", "merge", "--commit", sha, "--from", "w365"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("approval-request REFUSED");
    expect(r.stderr).toContain(REVIEW);
  });

  it("approval-request --stop commit on a dirty task worktree is not refused by this check", () => {
    dirtyReview();
    const r = cli(["approval-request", "--task", TASK, "--stop", "commit", "--commit", sha, "--from", "w365"]);
    expect(r.stderr).not.toContain("REFUSED");
    expect(r.status).not.toBe(1);
  });
});

describe("the epic CLI, the remaining gaps (365)", () => {
  it("approval-request --stop merge --unreachable on a dirty task worktree is refused before the unreachable branch", () => {
    dirtyReview();
    const r = cli([
      "approval-request",
      "--task",
      TASK,
      "--stop",
      "merge",
      "--unreachable",
      "--commit",
      sha,
      "--from",
      "w365",
    ]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("approval-request REFUSED");
    expect(r.stderr).toContain(REVIEW);
    expect(r.stdout).not.toMatch(/FALLBACK|APPROVED/);
  });

  it("a non-merge done report on a dirty task worktree is not refused by the 365 check", () => {
    dirtyReview();
    const f = path.join(tmp, "done.md");
    fs.writeFileSync(f, `Outcome: done\nCommit: ${sha}\n`);
    const r = cli(["report", "--task", TASK, "--file", f, "--from", "w365"]);
    expect({ status: r.status, stderr: r.stderr }).toEqual({ status: 0, stderr: "" });
    expect(r.stderr).not.toContain("report REFUSED — the task worktree");
  });

  it("merge-plan on a dirty task worktree names the uncommitted review brief (docker-merge's own filter, behaviourally)", () => {
    dirtyReview();
    const r = runScript([path.join(scripts, "maestro-task-status.cjs"), "merge-plan", TASK], {
      cwd: root,
      encoding: "utf8",
      env: env(),
    });
    expect(r.stdout + r.stderr).toContain(REVIEW);
  });
});

describe("a real worktree whose only status line is '?? .claude/' (365)", () => {
  it("passes the check: the ignored-mode whole untracked .claude/ is tolerated", () => {
    // A task branch from an empty commit, so .claude/ is wholly untracked in its worktree.
    const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
    const base = git(root, "commit-tree", EMPTY_TREE, "-m", "366 base");
    git(root, "branch", "task-366", base);
    const wt366 = path.join(tmp, "proj-task-366");
    git(root, "worktree", "add", "-q", wt366, "task-366");
    fs.mkdirSync(path.join(wt366, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(wt366, ".claude", "notes.md"), "untracked\n");
    expect(git(wt366, "status", "--porcelain")).toBe("?? .claude/");
    const v = checkTaskWorktreeCommitted(runner, root, { task: "366-ignored-mode.md", action: "report" });
    expect(v).toEqual({ ok: true, worktree: wt366 });
  });
});
