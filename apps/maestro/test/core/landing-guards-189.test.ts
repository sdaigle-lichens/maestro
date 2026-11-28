// `189`: checkReportCommit measures a containerized worker's task branch against the host's default-branch
// commit (`defaultRef`, from MAESTRO_WORKER_BASE), not against the container's own, possibly stale,
// local ref. Real git repository, real runner; nothing mocked.
//
// The hazard: the task started from commit B (the host's main at launch). The container's local main is
// older (C0), so B is NOT an ancestor of it. Measured against that stale ref, B looks like the task's own
// work and a report naming it passes. With the host's commit passed as `defaultRef`, B is what the branch
// started from and the report is refused.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { checkReportCommit, type GitRunner } from "../../src/core/landing-guards.js";
import { pinnedEnv } from "../helpers/env.js";

let tmp: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-189-guard-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const IDENTITY = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
};

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    env: pinnedEnv(home, IDENTITY),
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** The real runner the core guards take: reports failure instead of throwing. */
const realGit: GitRunner = (cwd, args) => {
  try {
    return { ok: true, out: git(cwd, ...args) };
  } catch (err) {
    return { ok: false, out: String((err as { stderr?: unknown }).stderr ?? "") };
  }
};

function commit(root: string, file: string, text: string): string {
  fs.writeFileSync(path.join(root, file), text);
  git(root, "add", file);
  git(root, "commit", "-q", "-m", `commit ${file}`);
  return git(root, "rev-parse", "HEAD");
}

/**
 * C0 on `main` (the container's stale local default), B on `advance` (the host's main at launch), and
 * task-001 = B + T1. Local `main` stays at C0, and origin/HEAD points at it.
 */
function staleContainerRepo(opts: { originHead?: boolean } = {}) {
  const root = path.join(tmp, "repo");
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  const c0 = commit(root, "app.txt", "v0\n");
  git(root, "switch", "-q", "-c", "advance");
  const b = commit(root, "host.txt", "host work\n");
  git(root, "switch", "-q", "-c", "task-001");
  const t1 = commit(root, "task.txt", "task work\n");
  git(root, "switch", "-q", "main");
  git(root, "update-ref", "refs/remotes/origin/main", c0);
  if (opts.originHead !== false) git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  return { root, c0, b, t1 };
}

const TASK = "001-a.md";
const report = (root: string, sha: string, defaultRef?: string) =>
  checkReportCommit(realGit, root, {
    task: TASK,
    body: `Outcome: done\nCommit: ${sha}\n`,
    trackerDone: false,
    defaultRef,
  });

describe("the done report against the host's default commit (189)", () => {
  it("negative control: without the host's commit, a stale local main lets the base commit through as the task's work", () => {
    const { root, b } = staleContainerRepo();
    // This is the pre-fix measurement. It documents why the launcher's commit is passed at all.
    const v = report(root, b);
    expect(v.ok).toBe(true);
  });

  it("with the host's commit as defaultRef, a report naming the base commit is refused as already on the default branch", () => {
    const { root, b } = staleContainerRepo();

    const v = report(root, b, b);

    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.missing).toBe("not-on-branch");
    expect(v.message).toContain(`commit ${b} is already on main (origin/HEAD)`);
    expect(v.message).toContain("it is what task-001 started from");
  });

  it("with the host's commit as defaultRef, a report naming the task's own commit is accepted on the task branch", () => {
    const { root, b, t1 } = staleContainerRepo();

    const v = report(root, t1, b);

    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.checked).toBe(true);
    expect(v.sha).toBe(t1);
    expect(v.on).toBe("task-001");
  });

  it("once local main has caught up to the base, the task's commit still passes and the base is still refused", () => {
    const { root, b, t1 } = staleContainerRepo();
    // Local main catches up to the base; the host's commit is still the base, so B stays refused and T1 passes.
    git(root, "update-ref", "refs/heads/main", b);

    expect(report(root, t1, b).ok).toBe(true);
    const refusedBase = report(root, b, b);
    expect(refusedBase.ok).toBe(false);
  });

  it("with origin/HEAD unset, a defaultRef does not make the default branch exist: the report is still refused with the set-head fix", () => {
    const { root, t1, b } = staleContainerRepo({ originHead: false });

    const v = report(root, t1, b);

    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.missing).toBe("not-on-branch");
    expect(v.message).toContain("git remote set-head origin --auto");
  });

  it("an unreadable defaultRef accepts neither the base commit nor the task's commit", () => {
    const { root, b, t1 } = staleContainerRepo();
    const unknown = "0123456789abcdef0123456789abcdef01234567";

    const onBase = report(root, b, unknown);
    expect(onBase.ok).toBe(false);
    // The task commit is not on the default branch either way, so the message rule refuses it too.
    const onTask = report(root, t1, unknown);
    expect(onTask.ok).toBe(false);
  });
});
