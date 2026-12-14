// `314` through the REAL installed scripts (maestro-task-status.cjs, maestro-install.js, maestro-epic.cjs)
// against real git repos under a unique temp folder: a project whose default branch is `dev` and which
// also tracks a `dev/` folder. Before the fix, every `git diff <from> dev` the landing ran without a
// closing `--` died with "ambiguous argument 'dev': both revision and filename", so the rebase and the
// switch back to the default branch refused. Nothing is mocked; every spawn runs with a pinned HOME.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { resolveLandingSettings, snapshotCheckout } from "../../src/core/landing.js";
import type { GitRunner } from "../../src/core/landing-guards.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplateSync } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_SCRIPTS = path.join(findUpPluginRoot(here)!, "scripts");
const INSTALLER = path.join(PLUGIN_SCRIPTS, "maestro-install.js");
const TASK = "001-a.md";
const TASK_BODY = "# a\n\n## Acceptance criteria\n\n- it works\n\n## Blocked by\n\nNone\n";
const MGR = "sess-mgr-314";

let tmp: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-314-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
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

function write(root: string, rel: string, content: string) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};
/** The real runner the core guards take: reports a failure instead of throwing. */
const realGit: GitRunner = (cwd, args) => {
  try {
    return { ok: true, out: git(cwd, ...args) };
  } catch (err) {
    return { ok: false, out: String((err as { stderr?: unknown }).stderr ?? "") };
  }
};
const porcelain = (root: string) => git(root, "status", "--porcelain", "--untracked-files=all");

/** Runs an installed script from the main checkout, as the host session would. */
function cli(root: string, args: string[], script = "maestro-task-status.cjs", sessionId?: string) {
  const r = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    cwd: root,
    encoding: "utf8",
    env: pinnedEnv(home, {
      CLAUDE_PROJECT_DIR: root,
      ...(sessionId ? { CLAUDE_CODE_SESSION_ID: sessionId } : {}),
    }),
  });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  return { code: r.status ?? -1, out };
}

type TrackerEntry = { status: string; landing?: { result?: string; sha?: string } };
const tracker = (root: string) =>
  JSON.parse(read(root, ".claude/maestro-tasks/status.json")) as Record<string, TrackerEntry>;

const AMBIGUOUS = /ambiguous argument/;

/**
 * An installed project whose default branch (origin/HEAD) is `dev` and which tracks a `dev/` folder.
 * `extra` adds more tracked files to the first commit. `epic` links the task to an epic, as a worker's is.
 */
function devRepo(key: string, opts: { extra?: Record<string, string>; epic?: boolean } = {}): string {
  return fromTemplateSync(`dev-${key}`, path.join(tmp, "repo"), (root) => {
    git(root, "init", "-q", "-b", "dev");
    const r = runScript([INSTALLER, root], { encoding: "utf8", env: pinnedEnv(home) });
    if (r.status !== 0) throw new Error(`install failed: ${r.stdout}\n${r.stderr}`);
    write(root, "app.txt", "app\n");
    write(root, "dev/a.txt", "a\n");
    for (const [rel, content] of Object.entries(opts.extra ?? {})) write(root, rel, content);
    write(root, `.claude/maestro-tasks/${TASK}`, TASK_BODY);
    write(root, ".claude/maestro-tasks/002-b.md", "# b\n\n## Blocked by\n\n- 001-a.md\n");
    expect(cli(root, ["sync"]).code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/dev");
    if (opts.epic) {
      cli(root, ["create", "e1"], "maestro-epic.cjs", MGR);
      cli(root, ["link", "e1", TASK], "maestro-epic.cjs", MGR);
    }
  });
}

/** Task 001 committed on task-001 (it adds a file under `dev/`) in its own worktree, then marked done. */
function finished(root: string): string {
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "dev");
  write(wt, "dev/b.txt", "task\n");
  commitAll(wt, "task work");
  const done = cli(root, ["done", TASK]);
  expect(done.code, done.out).toBe(0);
  return wt;
}

/** The default branch moves on after the fork, inside `dev/`, so a rebase and a merge have work to do. */
function devMovesOn(root: string) {
  write(root, "dev/a.txt", "a, moved on\n");
  git(root, "add", "--", "dev/a.txt");
  git(root, "commit", "-q", "-m", "dev moves on");
}

describe("landing on a default branch named like a tracked folder (314)", () => {
  it("merge-plan, rebase and merge all succeed", () => {
    const root = devRepo("plain");
    const wt = finished(root);
    devMovesOn(root);

    const plan = cli(root, ["merge-plan", TASK]);
    expect(plan.code, plan.out).toBe(0);
    expect(plan.out).not.toMatch(AMBIGUOUS);
    expect(plan.out.split("\n")[0]).toMatch(/^MERGE-PLAN READY\b/);

    const rebased = cli(root, ["rebase", TASK]);
    expect(rebased.code, rebased.out).toBe(0);
    expect(rebased.out).not.toMatch(AMBIGUOUS);
    // The branch now sits on top of dev, and the worktree carries both changes.
    expect(() => git(root, "merge-base", "--is-ancestor", "refs/heads/dev", "refs/heads/task-001")).not.toThrow();
    expect(read(wt, "dev/a.txt")).toBe("a, moved on\n");
    expect(read(wt, "dev/b.txt")).toBe("task\n");

    const merged = cli(root, ["merge", TASK]);
    expect(merged.code, merged.out).toBe(0);
    expect(merged.out).not.toMatch(AMBIGUOUS);
    expect(read(root, "dev/b.txt")).toBe("task\n");
    expect(git(root, "symbolic-ref", "--short", "HEAD")).toBe("dev");
    expect(tracker(root)[TASK]?.landing?.result).toBe("merged");
    expect(porcelain(root)).toBe("");
  });

  it("mark-merged records a task the user merged by hand", () => {
    const root = devRepo("plain");
    finished(root);
    devMovesOn(root);
    // The user lands it themselves; the bookkeeping `done` wrote is committed first.
    commitAll(root, "bookkeeping");
    git(root, "merge", "--no-ff", "-q", "-m", "hand merge", "refs/heads/task-001");
    const tip = git(root, "rev-parse", "refs/heads/task-001");

    const r = cli(root, ["mark-merged", TASK]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toMatch(AMBIGUOUS);
    expect(tracker(root)[TASK]?.landing).toMatchObject({ result: "merged", sha: tip });
    expect(tracker(root)["002-b.md"]?.status).toBe("ready");
  });

  it("switch-back returns the main checkout to dev", () => {
    const root = devRepo("plain");
    git(root, "switch", "-q", "-c", "side");
    write(root, "dev/a.txt", "side\n");
    commitAll(root, "side change in dev/");

    const r = cli(root, ["switch-back"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toMatch(AMBIGUOUS);
    expect(git(root, "symbolic-ref", "--short", "HEAD")).toBe("dev");
    expect(read(root, "dev/a.txt")).toBe("a\n");
  });

  it("worker-worktree prepares a host worker's worktree from dev", () => {
    const root = devRepo("epic", { epic: true });

    const r = cli(root, ["worker-worktree", TASK], "maestro-task-status.cjs", "sess-worker-314");
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toMatch(AMBIGUOUS);
    expect(r.out).toContain("is ready");
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-001`);
    expect(git(wt, "symbolic-ref", "--short", "HEAD")).toBe("task-001");
    expect(git(wt, "rev-parse", "HEAD")).toBe(git(root, "rev-parse", "refs/heads/dev"));
    expect(read(wt, "dev/a.txt")).toBe("a\n");
  });

  it("worker-worktree succeeds when a tracked folder is named like the task branch", () => {
    const root = devRepo("task-folder", { epic: true, extra: { "task-001/keep.txt": "k\n" } });

    const wtr = cli(root, ["worker-worktree", TASK], "maestro-task-status.cjs", "sess-worker-314");
    expect(wtr.code, wtr.out).toBe(0);
    expect(wtr.out).not.toMatch(AMBIGUOUS);
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-001`);
    expect(read(wt, "task-001/keep.txt")).toBe("k\n");
    expect(git(wt, "symbolic-ref", "--short", "HEAD")).toBe("task-001");
  });

  it("merge also succeeds when the repository tracks a top-level file named HEAD", () => {
    const root = devRepo("head-file", { extra: { HEAD: "not a ref\n" } });
    finished(root);
    devMovesOn(root);

    const merged = cli(root, ["merge", TASK]);
    expect(merged.code, merged.out).toBe(0);
    expect(merged.out).not.toMatch(AMBIGUOUS);
    expect(read(root, "dev/b.txt")).toBe("task\n");
    expect(tracker(root)[TASK]?.landing?.result).toBe("merged");
  });

  it("the failed-merge snapshot still lists changed tracked files when the repository tracks a file named HEAD", () => {
    const root = devRepo("head-file", { extra: { HEAD: "not a ref\n" } });
    write(root, "app.txt", "edited\n");
    write(root, "dev/a.txt", "edited\n");

    const snap = snapshotCheckout(realGit, root, "", resolveLandingSettings({}));
    expect([...snap.changed.keys()].sort()).toEqual(["app.txt", "dev/a.txt"]);
  });
});
