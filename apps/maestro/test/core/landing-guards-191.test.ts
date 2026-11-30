// `191`: after a container rebases the task branch onto a host commit NEWER than the launch base
// (`MAESTRO_WORKER_BASE`), the commits it pulled in from main are not the task's own. A done report
// naming one of them must be refused; one naming the task's own commit must pass. Real git repository,
// real runner; nothing mocked.
//
// The container's view of main can be stale (a host ref replaced by rename stays old in a running
// container), so the rebase target is also read from the branch's reflog.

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
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-191-guard-")));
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

const TASK = "001-a.md";
const report = (root: string, sha: string, defaultRef?: string) =>
  checkReportCommit(realGit, root, {
    task: TASK,
    body: `Outcome: done\nCommit: ${sha}\n`,
    trackerDone: false,
    defaultRef,
  });

/**
 * main = C0; the launch base B = C0 + B; the host's main then moves on to H = B + H. The task started
 * at B, got its own commit T1, and the worker rebased it onto H, leaving H + T1'. `hostMainVisible`
 * says whether the container's local `main` already shows H (else it is stale at C0).
 */
function rebasedRepo(opts: { hostMainVisible: boolean }) {
  const root = path.join(tmp, "repo");
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  const c0 = commit(root, "app.txt", "v0\n");
  git(root, "switch", "-q", "-c", "host");
  const b = commit(root, "base.txt", "base\n");
  git(root, "switch", "-q", "-c", "task-001");
  const t1 = commit(root, "task.txt", "task work\n");
  git(root, "switch", "-q", "host");
  const h = commit(root, "host.txt", "host moved on\n");
  git(root, "switch", "-q", "task-001");
  git(root, "rebase", "-q", h);
  const t1Rebased = git(root, "rev-parse", "HEAD");
  git(root, "switch", "-q", "main");
  // The host-side branch is not a ref the container sees.
  git(root, "branch", "-q", "-D", "host");
  if (opts.hostMainVisible) git(root, "update-ref", "refs/heads/main", h);
  git(root, "update-ref", "refs/remotes/origin/main", c0);
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  return { root, c0, b, h, t1, t1Rebased };
}

describe("the done report after a rebase onto a newer main (191)", () => {
  it("refuses a commit pulled in from a main newer than the launch base, even when the local main is stale", () => {
    const { root, b, h } = rebasedRepo({ hostMainVisible: false });

    const v = report(root, h, b);

    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.missing).toBe("not-on-branch");
    expect(v.message).toContain(`commit ${h} is already on main (origin/HEAD)`);
  });

  it("refuses that commit when the local main already shows it", () => {
    const { root, b, h } = rebasedRepo({ hostMainVisible: true });

    expect(report(root, h, b).ok).toBe(false);
  });

  it("accepts the task's own rebased commit, stale main or not", () => {
    for (const hostMainVisible of [false, true]) {
      fs.rmSync(path.join(tmp, "repo"), { recursive: true, force: true });
      const { root, b, t1Rebased } = rebasedRepo({ hostMainVisible });

      const v = report(root, t1Rebased, b);

      expect(v.ok).toBe(true);
      if (!v.ok) return;
      expect(v.sha).toBe(t1Rebased);
      expect(v.on).toBe("task-001");
    }
  });

  it("refuses a report naming only the launch base's own commits too", () => {
    const { root, b } = rebasedRepo({ hostMainVisible: false });

    expect(report(root, b, b).ok).toBe(false);
  });

  it("a rebase of the task's own commits does not hide them: the earlier own commit still passes", () => {
    const root = path.join(tmp, "own");
    fs.mkdirSync(root, { recursive: true });
    git(root, "init", "-q", "-b", "main");
    const c0 = commit(root, "app.txt", "v0\n");
    git(root, "switch", "-q", "-c", "task-001");
    const t1 = commit(root, "one.txt", "one\n");
    commit(root, "two.txt", "two\n");
    // Replays the second commit onto the first: a "rebase (finish) ... onto <t1>" entry.
    git(root, "rebase", "-q", "--force-rebase", t1);
    git(root, "switch", "-q", "main");
    git(root, "update-ref", "refs/remotes/origin/main", c0);
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");

    const v = report(root, t1, c0);

    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.sha).toBe(t1);
  });
});
