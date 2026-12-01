// `200`: after a `git merge` of a newer main INSIDE the container (not a rebase), the commits the merge
// pulled in are main's, not the task's. A done report naming one must be refused and one naming the task's
// own commit must pass, even when the container's own view of main is stale. Real git repository.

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
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-200-guard-")));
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

const report = (root: string, sha: string, defaultRef?: string) =>
  checkReportCommit(realGit, root, {
    task: "001-a.md",
    body: `Outcome: done\nCommit: ${sha}\n`,
    trackerDone: false,
    defaultRef,
  });

/**
 * main = C0; the launch base B = C0 + B; the host's main moves on to H = B + H. The task started at B.
 * `ownFirst` gives it its own commit T1 before the merge (a true merge commit); otherwise the merge is a
 * fast-forward and the own commit T1 comes after it. The worker merges `origin/main` while it shows H; the
 * ref is then stale again at C0, the way a running container's view of the default branch can be.
 */
function mergedRepo(opts: { ownFirst: boolean }) {
  const root = path.join(tmp, "repo");
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  const c0 = commit(root, "app.txt", "v0\n");
  git(root, "switch", "-q", "-c", "host");
  const b = commit(root, "base.txt", "base\n");
  git(root, "switch", "-q", "-c", "task-001");
  let t1 = "";
  if (opts.ownFirst) t1 = commit(root, "task.txt", "task work\n");
  git(root, "switch", "-q", "host");
  const h = commit(root, "host.txt", "host moved on\n");
  git(root, "switch", "-q", "task-001");
  git(root, "update-ref", "refs/remotes/origin/main", h);
  git(root, "merge", "-q", "--no-edit", "origin/main");
  const merged = git(root, "rev-parse", "HEAD");
  if (!opts.ownFirst) t1 = commit(root, "task.txt", "task work\n");
  git(root, "switch", "-q", "main");
  git(root, "branch", "-q", "-D", "host");
  git(root, "update-ref", "refs/remotes/origin/main", c0);
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  return { root, c0, b, h, t1, merged };
}

describe("the done report after a merge of a newer main (200)", () => {
  for (const ownFirst of [true, false]) {
    const kind = ownFirst ? "a merge commit" : "a fast-forward";

    it(`refuses a commit pulled in by ${kind}, with the local main stale`, () => {
      const { root, b, h } = mergedRepo({ ownFirst });

      const v = report(root, h, b);

      expect(v.ok).toBe(false);
      if (v.ok) return;
      expect(v.missing).toBe("not-on-branch");
    });

    it(`accepts the task's own commit after ${kind}`, () => {
      const { root, b, t1 } = mergedRepo({ ownFirst });

      const v = report(root, t1, b);

      expect(v.ok).toBe(true);
      if (!v.ok) return;
      expect(v.sha).toBe(t1);
      expect(v.on).toBe("task-001");
    });
  }

  it("refuses the base's own commits too", () => {
    const { root, b } = mergedRepo({ ownFirst: true });

    expect(report(root, b, b).ok).toBe(false);
  });

  it("does not hide the task's own commits merged in from a side branch", () => {
    const root = path.join(tmp, "side");
    fs.mkdirSync(root, { recursive: true });
    git(root, "init", "-q", "-b", "main");
    const c0 = commit(root, "app.txt", "v0\n");
    git(root, "switch", "-q", "-c", "task-001");
    commit(root, "one.txt", "one\n");
    git(root, "switch", "-q", "-c", "side");
    const sideCommit = commit(root, "side.txt", "side\n");
    git(root, "switch", "-q", "task-001");
    commit(root, "two.txt", "two\n");
    git(root, "merge", "-q", "--no-edit", "side");
    git(root, "switch", "-q", "main");
    git(root, "update-ref", "refs/remotes/origin/main", c0);
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");

    const v = report(root, sideCommit, c0);

    expect(v.ok).toBe(true);
  });
});
