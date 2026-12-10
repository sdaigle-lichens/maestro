// `191`: a containerized worker cannot move the host's branch refs other than its own task branch.
// Two layers: the `reference-transaction` hook (real git runs the real hook script here) and the
// read-only mounts for packed-refs and the default branch's ref file (the mount list, pure). The live
// Docker check is the user's; see the task's report.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  REF_GUARD_LOCK_NOTE,
  REF_GUARD_MARKER,
  REF_GUARD_READONLY_PATHS,
  WORKER_BRANCH_ENV,
  WORKER_RUNTIME_ENV,
  installRefGuard,
  refGuardScript,
  workerMounts,
  workerRunArgs,
} from "../../src/core/worker-runtime.js";
import { pinnedEnv } from "../helpers/env.js";

let tmp: string;
let home: string;
let repo: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-191-refs-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  repo = path.join(tmp, "repo");
  fs.mkdirSync(repo);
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

const WORKER = { [WORKER_RUNTIME_ENV]: "docker", [WORKER_BRANCH_ENV]: "task-191" };

function git(extraEnv: Record<string, string>, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd: repo,
    encoding: "utf8",
    env: pinnedEnv(home, { ...IDENTITY, ...extraEnv }),
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Runs git and returns its failure text, or null when it succeeded. */
function failure(extraEnv: Record<string, string>, ...args: string[]): string | null {
  try {
    git(extraEnv, ...args);
    return null;
  } catch (err) {
    return String((err as { stderr?: unknown }).stderr ?? err);
  }
}

function commit(file: string, text: string): string {
  fs.writeFileSync(path.join(repo, file), text);
  git({}, "add", file);
  git({}, "commit", "-q", "-m", `commit ${file}`);
  return git({}, "rev-parse", "HEAD");
}

/** main = C0 + M1; the worker's task-191 branches off C0 and is checked out. */
function guardedRepo() {
  git({}, "init", "-q", "-b", "main");
  const c0 = commit("a.txt", "v0\n");
  git({}, "switch", "-q", "-c", "task-191");
  git({}, "switch", "-q", "main");
  const m1 = commit("host.txt", "host\n");
  git({}, "branch", "other", c0);
  git({}, "switch", "-q", "task-191");
  const installed = installRefGuard(path.join(repo, ".git", "hooks"));
  expect(installed.ok).toBe(true);
  return { c0, m1 };
}

describe("the reference-transaction guard in a worker container (191)", () => {
  it("rejects moving main with git branch -f and git update-ref, and main stays where it was", () => {
    const { c0, m1 } = guardedRepo();

    const branchF = failure(WORKER, "branch", "-f", "main", c0);
    const updateRef = failure(WORKER, "update-ref", "refs/heads/main", c0);

    expect(branchF).toContain("refusing to update refs/heads/main from a worker container");
    expect(branchF).toContain("only task-191 may move here");
    expect(updateRef).toContain("refusing to update refs/heads/main");
    expect(git({}, "rev-parse", "main")).toBe(m1);
  });

  it("rejects another branch, a new branch, a tag and a deletion", () => {
    const { c0 } = guardedRepo();

    expect(failure(WORKER, "branch", "-f", "other", git({}, "rev-parse", "HEAD"))).toContain(
      "refusing to update refs/heads/other"
    );
    expect(failure(WORKER, "branch", "scratch", c0)).toContain("refusing to update refs/heads/scratch");
    expect(failure(WORKER, "tag", "v1")).toContain("refusing to update refs/tags/v1");
    expect(failure(WORKER, "branch", "-D", "other")).toContain("refusing to update refs/heads/other");
    expect(git({}, "rev-parse", "other")).toBe(c0);
  });

  it("lets the worker commit on its own branch and rebase it onto main", () => {
    const { m1 } = guardedRepo();

    expect(failure(WORKER, "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "work")).toBeNull();
    expect(failure(WORKER, "rebase", "-q", "main")).toBeNull();

    expect(git({}, "merge-base", "main", "task-191")).toBe(m1);
    expect(git({}, "rev-parse", "main")).toBe(m1);
  });

  it("lets the worker's own branch be moved with update-ref, and a stash be made", () => {
    guardedRepo();
    const head = git({}, "rev-parse", "HEAD");
    fs.writeFileSync(path.join(repo, "a.txt"), "changed\n");

    expect(failure(WORKER, "update-ref", "refs/heads/task-191", head)).toBeNull();
    expect(failure(WORKER, "stash", "-q")).toBeNull();
  });

  it("removes the pseudo-refs git could not delete while packed-refs cannot be locked (199)", () => {
    guardedRepo();
    const sh = (cmd: string) => execFileSync("sh", ["-c", cmd], { cwd: repo, encoding: "utf8" });
    // The container mounts packed-refs read-only, so git cannot take packed-refs.lock; a directory in its
    // place makes the same lock attempt fail here.
    sh("mkdir .git/packed-refs.lock; git rev-parse HEAD > .git/CHERRY_PICK_HEAD");

    const out = failure(WORKER, "reset", "-q", "--hard", "HEAD");

    expect(out === null || out.includes("packed-refs.lock")).toBe(true);
    expect(sh("ls .git").split("\n")).not.toContain("CHERRY_PICK_HEAD");
    expect(git({}, "status", "--porcelain=v1", "-b")).not.toContain("cherry");
  });

  it("leaves no REBASE_HEAD or CHERRY_PICK_HEAD after a real rebase while packed-refs cannot be locked (199)", () => {
    const { m1 } = guardedRepo();
    const sh = (cmd: string) => execFileSync("sh", ["-c", cmd], { cwd: repo, encoding: "utf8" });
    sh("mkdir .git/packed-refs.lock");

    expect(failure(WORKER, "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "work")).toBeNull();
    failure(WORKER, "rebase", "-q", "main");

    const left = sh("ls .git").split("\n");
    expect(left).not.toContain("REBASE_HEAD");
    expect(left).not.toContain("CHERRY_PICK_HEAD");
    expect(git({}, "merge-base", "main", "task-191")).toBe(m1);
    expect(git({}, "status", "--porcelain=v1", "-b")).not.toContain("cherry");
  }, 30_000);

  it("leaves those pseudo-refs alone outside a worker container (199)", () => {
    guardedRepo();
    const sh = (cmd: string) => execFileSync("sh", ["-c", cmd], { cwd: repo, encoding: "utf8" });
    sh("mkdir .git/packed-refs.lock; git rev-parse HEAD > .git/REBASE_HEAD");

    failure({}, "reset", "-q", "--hard", "HEAD");

    expect(sh("ls .git").split("\n")).toContain("REBASE_HEAD");
  });

  it("names the harmless packed-refs.lock error in the launcher note (199)", () => {
    expect(REF_GUARD_LOCK_NOTE).toContain("packed-refs.lock");
    expect(REF_GUARD_LOCK_NOTE).toContain("harmless");
    expect(REF_GUARD_LOCK_NOTE).not.toContain("\n");
  });

  it("does nothing outside a worker container: the host can move any branch", () => {
    const { c0 } = guardedRepo();

    expect(failure({}, "branch", "-f", "main", c0)).toBeNull();
    expect(failure({ [WORKER_RUNTIME_ENV]: "host" }, "branch", "-f", "other", c0)).toBeNull();
    expect(git({}, "rev-parse", "main")).toBe(c0);
  });

  it("with no own branch named, a worker moves nothing but HEAD", () => {
    guardedRepo();
    const env = { [WORKER_RUNTIME_ENV]: "docker" };

    const msg = failure(env, "update-ref", "refs/heads/task-191", git({}, "rev-parse", "main"));

    expect(msg).toContain("this worker has no task branch of its own to move");
    expect(failure(env, "switch", "-q", "--detach")).toBeNull();
  });
});

describe("installing the guard (191)", () => {
  it("writes an executable hook that carries the marker, and a second install changes nothing", () => {
    const hooks = path.join(repo, ".git", "hooks");
    git({}, "init", "-q");

    const first = installRefGuard(hooks);
    const second = installRefGuard(hooks);

    expect(first).toEqual({ ok: true, path: path.join(hooks, "reference-transaction"), changed: true });
    expect(second).toEqual({ ok: true, path: path.join(hooks, "reference-transaction"), changed: false });
    const file = path.join(hooks, "reference-transaction");
    expect(fs.readFileSync(file, "utf8")).toBe(refGuardScript());
    expect(refGuardScript()).toContain(REF_GUARD_MARKER);
    expect(fs.statSync(file).mode & 0o111).toBeTruthy();
  });

  it("refreshes a guard written by an older version", () => {
    const hooks = path.join(repo, ".git", "hooks");
    fs.mkdirSync(hooks, { recursive: true });
    fs.writeFileSync(path.join(hooks, "reference-transaction"), `#!/bin/sh\n${REF_GUARD_MARKER}\nexit 0\n`);

    expect(installRefGuard(hooks)).toMatchObject({ ok: true, changed: true });
    expect(fs.readFileSync(path.join(hooks, "reference-transaction"), "utf8")).toBe(refGuardScript());
  });

  it("never overwrites a reference-transaction hook the project wrote, and says what that means", () => {
    const hooks = path.join(repo, ".git", "hooks");
    fs.mkdirSync(hooks, { recursive: true });
    const mine = "#!/bin/sh\necho mine\n";
    fs.writeFileSync(path.join(hooks, "reference-transaction"), mine);

    const r = installRefGuard(hooks);

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.message).toContain("a worker container is NOT stopped from moving branches other than its own");
    expect(r.message).toContain("still mounted read-only");
    expect(fs.readFileSync(path.join(hooks, "reference-transaction"), "utf8")).toBe(mine);
  });
});

describe("the read-only ref files in the mount list (191)", () => {
  const root = "/home/u/gits/proj";
  const wt = "/home/u/gits/proj-task-191";
  const abs = (rel: string) => path.join(root, rel);
  const mounts = (exists: (p: string) => boolean, defaultBranch: string | null | undefined = "main") =>
    workerMounts({
      repoRoot: root,
      worktreePath: wt,
      filteredSettingsLocal: null,
      exists,
      defaultBranch,
      worktreeAdmin: abs(".git/worktrees/task-191"),
    });
  const all = () => true;

  it("mounts packed-refs and the default branch's ref file read-only, after the writable refs directory", () => {
    const m = mounts(all);
    const refsDir = m.findIndex((x) => x.target === abs(".git/refs") && !x.readonly);
    for (const rel of [...REF_GUARD_READONLY_PATHS, ".git/refs/heads/main"]) {
      const i = m.findIndex((x) => x.target === abs(rel));
      expect(i, rel).toBeGreaterThan(refsDir);
      expect(m[i]!.readonly, rel).toBe(true);
      expect(m[i]!.source, rel).toBe(abs(rel));
    }
  });

  it("follows a default branch with a slash in its name", () => {
    expect(mounts(all, "release/1.x").some((x) => x.target === abs(".git/refs/heads/release/1.x") && x.readonly)).toBe(
      true
    );
  });

  it("skips a ref file that does not exist (no packed-refs, or the branch is only packed)", () => {
    const m = mounts((p) => p !== abs(".git/packed-refs") && p !== abs(".git/refs/heads/main"));
    expect(m.some((x) => x.target === abs(".git/packed-refs"))).toBe(false);
    expect(m.some((x) => x.target === abs(".git/refs/heads/main"))).toBe(false);
  });

  it("mounts no ref file for an unknown default branch or a name that climbs out of refs/heads", () => {
    for (const bad of [null, "", "../../config", "a//b"]) {
      const m = mounts(all, bad);
      expect(
        m.filter((x) => x.target.startsWith(abs(".git/refs/heads/"))),
        String(bad)
      ).toEqual([]);
    }
  });

  it("puts the task worktree after them and never makes the ref files writable", () => {
    const m = mounts(all);
    expect(m[m.length - 1]).toEqual({ source: wt, target: wt, readonly: false });
    expect(m.filter((x) => x.target.startsWith(abs(".git/refs/heads/")) && !x.readonly)).toEqual([]);
  });
});

describe("docker run arguments for the guard (191)", () => {
  it("names the worker's own task branch for the hook", () => {
    const a = workerRunArgs({
      tag: "img:1",
      name: "e1-191",
      taskRel: ".claude/maestro-tasks/191-x.md",
      repoRoot: "/r",
      mounts: [],
    });
    expect(a).toContain(`${WORKER_BRANCH_ENV}=task-191`);
  });

  it("names no branch for a task file with no number, so the hook lets nothing but HEAD move", () => {
    const a = workerRunArgs({
      tag: "img:1",
      name: "e1",
      taskRel: ".claude/maestro-tasks/notes.md",
      repoRoot: "/r",
      mounts: [],
    });
    expect(a.some((x) => x.startsWith(`${WORKER_BRANCH_ENV}=`))).toBe(false);
  });
});
