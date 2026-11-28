// `189` through the INSTALLED epic CLI (.claude/scripts/maestro-epic.cjs) in a real repository with a real
// task worktree. Two things a containerized worker runs on the main checkout's git state:
//   - approval-check with no --commit judges the TASK WORKTREE's HEAD, never the main checkout's (stopCommit);
//   - report guards its named commit against MAESTRO_WORKER_BASE, the host's default commit (defaultRef).
// Each has a host control. Nothing mocked; HOME and the approvals root are temp directories.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { setupEpicRepo, git, TASK, CONTAINER, type EpicRepo } from "../helpers/worker-epic-189.js";

let tmp: string;
let repo: EpicRepo;

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-189-cli-")));
  repo = await setupEpicRepo(tmp);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const approve = (commit: string) =>
  repo.cli([
    "approve",
    "--task",
    TASK,
    "--stop",
    "commit",
    "--commit",
    commit,
    "--decision",
    "approved",
    "--suite",
    "green",
  ]);
const check = (extra: Record<string, string> = {}, more: string[] = []) =>
  repo.cli(["approval-check", "--task", TASK, "--stop", "commit", ...more], extra);

describe("approval-check in a container judges the task worktree's HEAD (189)", () => {
  it("with no --commit, a record for the task worktree's HEAD is APPROVED", () => {
    const a = approve(repo.taskHead);
    expect(a.status, a.stderr).toBe(0);

    const c = check(CONTAINER);

    expect(c.status, c.stdout + c.stderr).toBe(0);
    expect(c.stdout).toContain("APPROVED:");
  });

  it("with no --commit, a record for the main checkout's HEAD is NOT APPROVED (wrong-commit), though the stop is real", () => {
    const a = approve(repo.mainHead);
    expect(a.status, a.stderr).toBe(0);

    const c = check(CONTAINER);

    expect(c.status).toBe(2);
    expect(c.stdout).toContain("NOT APPROVED (wrong-commit)");
    expect(c.stdout).not.toContain("APPROVED:");
  });

  it("with no task worktree, a container's stop is NOT APPROVED even when the main HEAD has a record", () => {
    const a = approve(repo.mainHead);
    expect(a.status, a.stderr).toBe(0);
    fs.rmSync(repo.wt, { recursive: true, force: true });
    git(repo.home, repo.root, "worktree", "prune");

    const c = check(CONTAINER);

    expect(c.status).toBe(2);
    expect(c.stdout).toContain("NOT APPROVED");
    expect(c.stdout).not.toContain("APPROVED:");
  });

  it("an explicit --commit still wins over the worktree HEAD", () => {
    const a = approve(repo.mainHead);
    expect(a.status, a.stderr).toBe(0);

    const c = check(CONTAINER, ["--commit", repo.mainHead]);

    expect(c.status, c.stdout).toBe(0);
    expect(c.stdout).toContain("APPROVED:");
  });

  it("a record for the worktree's old HEAD stops counting once the worktree commits again", () => {
    const a = approve(repo.taskHead);
    expect(a.status, a.stderr).toBe(0);
    fs.writeFileSync(path.join(repo.wt, "more.txt"), "more\n");
    git(repo.home, repo.wt, "add", "-A");
    git(repo.home, repo.wt, "commit", "-q", "-m", "more");

    const c = check(CONTAINER);

    expect(c.status).toBe(2);
    expect(c.stdout).toContain("NOT APPROVED (wrong-commit)");
  });
});

describe("report in a container guards against the host's default commit (189)", () => {
  let base: string;
  let taskCommit: string;
  let body: string;

  beforeEach(() => {
    // B is the host's main at launch: the container's local main (repo.mainHead) is older and does not contain it.
    const tree = git(repo.home, repo.root, "rev-parse", "main^{tree}");
    base = git(repo.home, repo.root, "commit-tree", tree, "-p", repo.mainHead, "-m", "host work");
    git(repo.home, repo.root, "update-ref", "refs/remotes/origin/main", repo.mainHead);
    git(repo.home, repo.root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    // The task starts from B: B is an ancestor of the task branch, and the task adds its own commit.
    git(repo.home, repo.wt, "reset", "-q", "--hard", base);
    fs.writeFileSync(path.join(repo.wt, "task.txt"), "task work on the host's base\n");
    git(repo.home, repo.wt, "add", "-A");
    git(repo.home, repo.wt, "commit", "-q", "-m", "task on base");
    taskCommit = git(repo.home, repo.wt, "rev-parse", "HEAD");
    body = path.join(tmp, "report.md");
  });

  const report = (sha: string, extra: Record<string, string> = {}) => {
    fs.writeFileSync(body, `Outcome: done\nCommit: ${sha}\n`);
    return repo.cli(["report", "--task", TASK, "--file", body], extra);
  };

  it("in a container with MAESTRO_WORKER_BASE, a report naming the host's default commit is refused", () => {
    const r = report(base, { ...CONTAINER, MAESTRO_WORKER_BASE: base });

    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain(`commit ${base} is already on main`);
  });

  it("in a container with MAESTRO_WORKER_BASE, the task's own commit is accepted", () => {
    const r = report(taskCommit, { ...CONTAINER, MAESTRO_WORKER_BASE: base });

    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("written to");
  });

  it("on the host, MAESTRO_WORKER_BASE is ignored: the same base commit is not refused by the default-commit guard", () => {
    // Negative control: the host measures against its own main, not the launch commit. Accepted here
    // because the fixture's host main is still the old commit; the point is that the env value is not used.
    const r = report(base, { MAESTRO_WORKER_BASE: taskCommit });

    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("written to");
  });
});
