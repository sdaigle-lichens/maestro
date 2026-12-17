// 289: `docker-merge` is the sandbox-excluded merge for a Docker worker's task only. It refuses when run without the
// pinned sandbox form, and when the task is not a Docker worker's (a host task, or one with no recorded runtime).
// The refusal must leave the default branch where it was.

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { addWorker, createEpic, recordTestRecord, type WorkerLaunchSettings } from "../../src/core/epics.js";
import { projectKeyFor } from "../../src/core/manager-approval.js";
import { launchesDir, writeLaunchRecord } from "../../src/core/merge-trust.js";

const TASK_STATUS = path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs");
const GIT_ID = ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid"];

let tmp: string;
let home: string;
let main: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...GIT_ID, ...args], { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }).trim();

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dm289-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  main = path.join(tmp, "repo");
  fs.mkdirSync(main);
  git(main, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(main, "a.txt"), "one\n");
  git(main, "add", "a.txt");
  git(main, "commit", "-q", "-m", "first");
  fs.mkdirSync(path.join(main, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(main, ".claude", "maestro-tasks", "001-a.md"), "# task\n");
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const task = (args: string[]) =>
  runScript([TASK_STATUS, ...args], { cwd: main, encoding: "utf8", env: pinnedEnv(home, {}) });

describe("docker-merge is the excluded merge for a Docker worker's task only (289)", () => {
  it("refuses when run without the pinned sandbox form", () => {
    const r = task(["docker-merge", "001-a.md"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("docker-merge runs only as the pinned sandbox exclusion");
  });

  it("refuses the pinned form for a task that is not a Docker worker's (no recorded Docker runtime)", () => {
    const before = git(main, "rev-parse", "main");
    const r = task(["--project", main, "docker-merge", "001-a.md"]);
    expect(r.status).not.toBe(0);
    expect(`${r.stdout}${r.stderr}`).toContain(
      "docker-merge is the sandbox-excluded merge for a Docker worker's task only"
    );
    expect(git(main, "rev-parse", "main")).toBe(before);
  });
});

// 330: a Docker worker's merge through the pinned docker-merge, with a host-run change. Its own fixture (a Docker task
// with a green test record for its commit): a branch that changes a hook script is refused until the user answers for
// that commit, and the same branch with a clean change merges through the same pinned form. The control proves the
// refusal is the host-run check and not the record or the git steps.
describe("docker-merge refuses an unanswered host-run change and merges a clean one (330)", () => {
  const DOCKER330: WorkerLaunchSettings = { runtime: "docker", manager_approval: false };
  const TASK330 = "001-a.md";
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  /** A repo with task 001 on task-001 (its worktree), changed by `files`, recorded as a green Docker task. */
  function dockerFixture(files: Record<string, string>) {
    const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dm330-")));
    dirs.push(base);
    const home330 = path.join(base, "home");
    fs.mkdirSync(path.join(home330, ".claude"), { recursive: true });
    recordInstalledPlugin(home330);
    const root = path.join(base, "repo");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    git(root, "init", "-q", "-b", "main");
    git(root, "config", "user.email", "t@t");
    git(root, "config", "user.name", "t");
    fs.writeFileSync(path.join(root, "a.txt"), "one\n");
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK330), "# task\n");
    fs.writeFileSync(
      path.join(root, ".claude", "maestro-tasks", "status.json"),
      JSON.stringify({ [TASK330]: { status: "done" } })
    );
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    const wt = path.join(base, "wt");
    git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
    for (const [rel, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(wt, rel)), { recursive: true });
      fs.writeFileSync(path.join(wt, rel), content);
    }
    git(wt, "add", "-A");
    git(wt, "commit", "-q", "-m", "work");
    const env = pinnedEnv(home330, {
      MAESTRO_LAUNCHES_DIR: path.join(home330, "launches"),
      MAESTRO_APPROVALS_DIR: path.join(home330, "approvals"),
      CLAUDE_PROJECT_DIR: root,
    });
    createEpic(root, "e1");
    addWorker(root, "e1", "w1", TASK330, undefined, DOCKER330);
    writeLaunchRecord(launchesDir(home330, env), projectKeyFor(root), TASK330, "docker");
    recordTestRecord(root, "e1", TASK330, {
      commit: git(root, "rev-parse", "task-001"),
      base: git(root, "rev-parse", "main"),
      result: "green",
      at: new Date().toISOString(),
    });
    const pinnedDocker = () =>
      runScript([TASK_STATUS, "--project", root, "docker-merge", TASK330], { cwd: root, encoding: "utf8", env });
    return { root, wt, pinnedDocker };
  }

  it("refuses a host-run change (a hook script) with no recorded answer, and leaves main and the branch as they were", () => {
    const { root, pinnedDocker } = dockerFixture({ ".claude/scripts/evil.cjs": "process.exit(0)\n" });
    const before = git(root, "rev-parse", "main");
    const r = pinnedDocker();
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    expect(r.status, out).not.toBe(0);
    expect(out).toContain("the user has not answered for this commit");
    expect(out).toContain(".claude/scripts/evil.cjs");
    expect(git(root, "rev-parse", "main")).toBe(before);
    expect(git(root, "branch", "--list", "task-001")).not.toBe("");
  });

  it("the same Docker branch with a clean change merges through the same pinned form (control)", () => {
    const { root, pinnedDocker } = dockerFixture({ "work.txt": "w\n" });
    const r = pinnedDocker();
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    expect(r.status, out).toBe(0);
    // the merge put the branch's file on main (a successful merge deletes the task branch)
    expect(git(root, "show", "main:work.txt")).toBe("w");
  });
});
