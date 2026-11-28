// `189`, real git: the permission model the container mount gives the main checkout's `.git`. The mount
// itself (worker-runtime.ts READONLY_PATHS/GIT_WRITABLE_PATHS) is pinned by pure tests; here the same
// layout is reproduced on a real repository with chmod: the `.git` root and its index and HEAD are
// read-only, the writable git subdirectories (objects, refs, logs, worktrees) stay writable. chmod stands
// in for the read-only bind mount only for this write check; the mount order is covered elsewhere.
// Skipped as root, which ignores permission bits.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { pinnedEnv } from "../helpers/env.js";

const IDENTITY = ["-c", "user.name=t", "-c", "user.email=t@t"];
const isRoot = typeof process.getuid === "function" && process.getuid() === 0;

let tmp: string;
let home: string;
let root: string;
let wt: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", [...IDENTITY, ...args], {
    cwd,
    encoding: "utf8",
    env: pinnedEnv(home, {}),
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Run git expecting it to fail: true when it was refused. */
function refused(cwd: string, ...args: string[]): boolean {
  try {
    git(cwd, ...args);
    return false;
  } catch {
    return true;
  }
}

/** The container's view of the main checkout's `.git`: root and its index and HEAD read-only. */
function lockMainGitRoot(): void {
  fs.chmodSync(path.join(root, ".git", "index"), 0o444);
  fs.chmodSync(path.join(root, ".git", "HEAD"), 0o444);
  fs.chmodSync(path.join(root, ".git"), 0o555);
}

function unlockMainGitRoot(): void {
  for (const p of [path.join(root, ".git"), path.join(root, ".git", "index"), path.join(root, ".git", "HEAD")]) {
    try {
      fs.chmodSync(p, 0o755);
    } catch {
      /* already gone */
    }
  }
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-189-gitw-")));
  home = path.join(tmp, "home");
  root = path.join(tmp, "p");
  wt = path.join(tmp, "p-task-189");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(root, "app.txt"), "v0\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  git(root, "worktree", "add", "-q", "--no-track", "-b", "task-189", wt);
});

afterEach(() => {
  unlockMainGitRoot();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe.skipIf(isRoot)("the main checkout's .git under the container's layout (189, real git)", () => {
  it("a commit in the task worktree still works while the main .git root is read-only", () => {
    const mainBefore = git(root, "rev-parse", "HEAD");
    lockMainGitRoot();
    fs.writeFileSync(path.join(wt, "task.txt"), "task work\n");

    git(wt, "add", "-A");
    git(wt, "commit", "-q", "-m", "task work");

    expect(git(wt, "rev-parse", "HEAD")).not.toBe(mainBefore);
    expect(git(root, "rev-parse", "HEAD")).toBe(mainBefore);
  });

  it("a new task worktree (--no-track) can be added under the read-only root, and committed in", () => {
    lockMainGitRoot();
    const wt2 = path.join(tmp, "p-task-190");

    git(root, "worktree", "add", "-q", "--no-track", "-b", "task-190", wt2);
    fs.writeFileSync(path.join(wt2, "second.txt"), "second\n");
    git(wt2, "add", "-A");
    git(wt2, "commit", "-q", "-m", "second task");

    expect(git(wt2, "log", "--oneline", "-1")).toContain("second task");
  });

  it("the main checkout's index cannot be rewritten from a stale view (reset and update-index are refused)", () => {
    const indexBefore = fs.readFileSync(path.join(root, ".git", "index"));
    lockMainGitRoot();

    expect(refused(root, "reset", "-q")).toBe(true);
    expect(
      refused(root, "update-index", "--add", "--cacheinfo", "100644,e69de29bb2d1d6434b8b29ae775ad8c2e48c5391,ghost.txt")
    ).toBe(true);

    expect(fs.readFileSync(path.join(root, ".git", "index")).equals(indexBefore)).toBe(true);
  });

  it("negative control: without the lock, the same reset rewrites the index, so the refusal above is the lock's doing", () => {
    expect(() => git(root, "reset", "-q")).not.toThrow();
  });

  it("the main checkout's HEAD cannot be repointed (symbolic-ref is refused, HEAD is unchanged)", () => {
    const headBefore = fs.readFileSync(path.join(root, ".git", "HEAD"), "utf8");
    lockMainGitRoot();

    expect(refused(root, "symbolic-ref", "HEAD", "refs/heads/task-189")).toBe(true);

    expect(fs.readFileSync(path.join(root, ".git", "HEAD"), "utf8")).toBe(headBefore);
  });
});
