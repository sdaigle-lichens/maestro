// `330`: the sandbox-exempt `finish-worker` (the pinned `--project <main> finish-worker` form). It removes a merged
// worker's task worktree and deletes its branch with `git branch -d`, nothing else, and refuses a worker the epic
// does not record, a host worker not recorded as finished (`447`) and a task not recorded as merged. Real git,
// real epic state, real tracker and launch records under a temporary project and HOME; the plugin script is the real
// one, pinned.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, finishWorker, type WorkerLaunchSettings } from "../../src/core/epics.js";
import { projectKeyFor } from "../../src/core/manager-approval.js";
import { launchRecordFile, launchesDir, writeLaunchRecord } from "../../src/core/merge-trust.js";
import { EXCLUDED_IDS, protectedCommandFor } from "../../src/core/protected-plugin.js";
import { exemptFinishCheck } from "../../src/core/worker-delivery.js";
import { worktreePathFor } from "../../src/core/worktree.js";
import { pinnedEnv } from "../helpers/env.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { runScript } from "../helpers/run-script.js";

vi.setConfig({ testTimeout: 30_000 });

const EPIC = path.join(PLUGIN_ROOT, "scripts", "maestro-epic.cjs");
// Assembled at runtime: a protected subcommand word in a fixture (`guard-design`).
const FINISH = ["finish", "worker"].join("-");
const TASK = "001-a.md";
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: false };
const HOST: WorkerLaunchSettings = { runtime: "host", manager_approval: false };
const MERGED = { result: "merged", sha: "abc123def456", at: "2026-12-12T10:00:00.000Z" };

let tmp: string;
let home: string;
let main: string;
let wt: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const env = () => pinnedEnv(home);
const hasBranch = () => git(main, "branch", "--list", "task-001") !== "";

function writeTracker(entry: Record<string, unknown>): void {
  fs.writeFileSync(path.join(main, ".claude", "maestro-tasks", "status.json"), JSON.stringify({ [TASK]: entry }));
}

function pinned(...args: string[]) {
  const res = runScript([EPIC, "--project", main, FINISH, ...args], { cwd: main, encoding: "utf8", env: env() });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fw330-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  main = path.join(tmp, "repo");
  fs.mkdirSync(path.join(main, ".claude", "maestro-tasks"), { recursive: true });
  git(main, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(main, "a.txt"), "one\n");
  fs.writeFileSync(path.join(main, ".gitignore"), ".claude/\n");
  git(main, "add", "-A");
  git(main, "commit", "-q", "-m", "first");
  wt = worktreePathFor(main, TASK)!;
  git(main, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  fs.writeFileSync(path.join(wt, "work.txt"), "w\n");
  git(wt, "add", "work.txt");
  git(wt, "commit", "-q", "-m", "work");
  git(main, "merge", "-q", "--no-ff", "-m", "land", "task-001");
  writeTracker({ status: "done", landing: MERGED });
  createEpic(main, "e1");
  addWorker(main, "e1", "w1", TASK, "wR:p3F", DOCKER);
  writeLaunchRecord(launchesDir(home, env()), projectKeyFor(main), TASK, "docker");
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("exemptFinishCheck (330)", () => {
  it("passes a recorded, merged Docker worker", () => {
    expect(exemptFinishCheck(main, "e1", "w1", env())).toEqual({ ok: true, task: TASK });
  });

  it("refuses a worker the epic does not record", () => {
    expect(exemptFinishCheck(main, "e1", "nobody", env())).toMatchObject({ ok: false, reason: "no-worker" });
  });

  it("refuses a worker recorded as a host worker until it is recorded as finished (447)", () => {
    // A host worker's task has no Docker launch record and no other worker still running.
    fs.rmSync(launchRecordFile(launchesDir(home, env()), projectKeyFor(main), TASK));
    finishWorker(main, "e1", "w1");
    addWorker(main, "e1", "h1", TASK, undefined, HOST);
    expect(exemptFinishCheck(main, "e1", "h1", env())).toMatchObject({ ok: false, reason: "not-finished" });
    finishWorker(main, "e1", "h1");
    expect(exemptFinishCheck(main, "e1", "h1", env())).toEqual({ ok: true, task: TASK });
  });

  it("refuses when the host's launch record says the task ran on the host", () => {
    fs.rmSync(launchRecordFile(launchesDir(home, env()), projectKeyFor(main), TASK));
    writeLaunchRecord(launchesDir(home, env()), projectKeyFor(main), TASK, "host");
    expect(exemptFinishCheck(main, "e1", "w1", env())).toMatchObject({ ok: false, reason: "host-worker" });
  });

  it("refuses when the launch record cannot be read", () => {
    fs.writeFileSync(launchRecordFile(launchesDir(home, env()), projectKeyFor(main), TASK), "{not json");
    expect(exemptFinishCheck(main, "e1", "w1", env())).toMatchObject({ ok: false, reason: "unreadable-launch" });
  });

  it.each([
    ["not landed", { status: "done" }],
    ["a PR, not a merge", { status: "done", landing: { ...MERGED, result: "pr-opened" } }],
    ["marked unmerged", { status: "done", landing: MERGED, unmerged: true }],
  ])("refuses a task %s", (_label, entry) => {
    writeTracker(entry);
    expect(exemptFinishCheck(main, "e1", "w1", env())).toMatchObject({ ok: false, reason: "not-merged" });
  });
});

describe("the pinned finish-worker is git only (330)", () => {
  it("removes the merged task worktree and deletes its branch, and nothing else", () => {
    const state = fs.readFileSync(path.join(main, ".claude", "epics", "e1", "state.json"), "utf8");
    const head = git(main, "rev-parse", "HEAD");
    const r = pinned("e1", "w1");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(`removed worktree ${wt}`);
    expect(r.out).toContain("deleted branch task-001");
    expect(fs.existsSync(wt)).toBe(false);
    expect(hasBranch()).toBe(false);
    // No state change, no commit: the sandboxed finish-worker owns those.
    expect(fs.readFileSync(path.join(main, ".claude", "epics", "e1", "state.json"), "utf8")).toBe(state);
    expect(git(main, "rev-parse", "HEAD")).toBe(head);
    // A second run finds nothing to do.
    const again = pinned("e1", "w1");
    expect(again.code, again.out).toBe(0);
    expect(again.out).toContain("already gone");
  });

  it("never runs the project's worktree teardown", () => {
    const sentinel = path.join(tmp, "teardown-ran");
    fs.writeFileSync(
      path.join(main, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, landing: { worktree_teardown: `touch ${sentinel}` } })
    );
    const r = pinned("e1", "w1");
    expect(r.code, r.out).toBe(0);
    expect(fs.existsSync(sentinel)).toBe(false);
  });

  it.each([
    ["an unrecorded worker", () => ["e1", "nobody"]],
    [
      "a host worker",
      () => {
        addWorker(main, "e1", "h1", TASK, undefined, HOST);
        return ["e1", "h1"];
      },
    ],
    [
      "a task not recorded as merged",
      () => {
        writeTracker({ status: "done" });
        return ["e1", "w1"];
      },
    ],
  ])("refuses %s and leaves the worktree and branch", (_label, setup) => {
    const r = pinned(...(setup as () => string[])());
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("refused: finish-worker (sandbox-exempt)");
    expect(fs.existsSync(wt)).toBe(true);
    expect(hasBranch()).toBe(true);
  });

  it("refuses a branch git does not see merged, even when the tracker says merged", () => {
    git(main, "reset", "-q", "--hard", "HEAD~1");
    const r = pinned("e1", "w1");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("is not merged into the main checkout's HEAD");
    expect(fs.existsSync(wt)).toBe(true);
    expect(hasBranch()).toBe(true);
  });

  it("refuses a worktree with changes, never forcing", () => {
    fs.writeFileSync(path.join(wt, "work.txt"), "changed\n");
    const r = pinned("e1", "w1");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("nothing was forced");
    expect(fs.readFileSync(path.join(wt, "work.txt"), "utf8")).toBe("changed\n");
    expect(hasBranch()).toBe(true);
  });

  it("refuses when run from the task worktree", () => {
    const res = runScript([EPIC, "--project", wt, FINISH, "e1", "w1"], { cwd: wt, encoding: "utf8", env: env() });
    expect(res.status).not.toBe(0);
    expect(fs.existsSync(wt)).toBe(true);
    expect(hasBranch()).toBe(true);
  });
});

describe("finish-worker is a pinned sandbox exclusion (330)", () => {
  it("is an excluded id whose command names the installed plugin's epic script", () => {
    expect(EXCLUDED_IDS).toContain(FINISH);
    const text = protectedCommandFor(main, FINISH as never, "e1 w1", { env: env() });
    expect(text).toBe(
      `! node ${path.join(PLUGIN_ROOT, "scripts", "maestro-epic.cjs")} --project ${main} ${FINISH} e1 w1`
    );
  });

  it("prints plain once main's settings.local.json holds the exclusion", () => {
    const value = protectedCommandFor(main, FINISH as never, "", { env: env() }).replace(/^! /, "");
    fs.writeFileSync(
      path.join(main, ".claude", "settings.local.json"),
      JSON.stringify({ sandbox: { excludedCommands: [`${value} *`] } })
    );
    expect(protectedCommandFor(main, FINISH as never, "e1 w1", { env: env() })).toBe(`${value} e1 w1`);
  });
});

describe("a normal finish-worker prints the sandbox-exempt command when its cleanup fails (330)", () => {
  it("a Docker worker whose worktree has changes: the exempt finish-worker is printed, not the raw git fallback", () => {
    fs.writeFileSync(path.join(wt, "work.txt"), "changed\n");
    const r = runScript([EPIC, "finish-worker", "e1", "w1"], {
      cwd: main,
      encoding: "utf8",
      env: { ...env(), CLAUDE_PROJECT_DIR: main },
    });
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    expect(out).toContain("could not remove worktree");
    expect(out).toContain("sandbox-exempt finish-worker (git only, no --force)");
    expect(out).toContain(`--project ${main} finish-worker`);
    expect(out).not.toContain("to remove it yourself");
    expect(out).not.toContain("teardown");
    expect(fs.existsSync(wt)).toBe(true);
    expect(hasBranch()).toBe(true);
    expect(fs.readFileSync(path.join(wt, "work.txt"), "utf8")).toBe("changed\n");
  });
});

describe("the sandbox-exempt finish-worker for a host worker with no launch record (447)", () => {
  const stateFile = () => path.join(main, ".claude", "epics", "e1", "state.json");
  const workerRecord = (name: string) =>
    (JSON.parse(fs.readFileSync(stateFile(), "utf8")).workers as Array<Record<string, unknown>>).find(
      (w) => w.name === name
    );

  // Only the Docker launcher writes a launch record, so a host worker's task has none. The Docker
  // worker of the outer setup is finished too, so it cannot count as another unfinished worker.
  beforeEach(() => {
    fs.rmSync(launchRecordFile(launchesDir(home, env()), projectKeyFor(main), TASK));
    finishWorker(main, "e1", "w1", home);
    addWorker(main, "e1", "h1", TASK, undefined, HOST);
    finishWorker(main, "e1", "h1", home);
  });

  it("removes the merged worktree and deletes the branch, runs no teardown and changes no epic record", () => {
    const sentinel = path.join(tmp, "teardown-ran");
    fs.writeFileSync(
      path.join(main, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, landing: { worktree_teardown: `touch ${sentinel}` } })
    );
    const state = fs.readFileSync(stateFile(), "utf8");
    const head = git(main, "rev-parse", "HEAD");
    const r = pinned("e1", "h1");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(`removed worktree ${wt}`);
    expect(r.out).toContain("deleted branch task-001");
    expect(fs.existsSync(wt)).toBe(false);
    expect(hasBranch()).toBe(false);
    expect(fs.existsSync(sentinel)).toBe(false);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(state);
    expect(git(main, "rev-parse", "HEAD")).toBe(head);
  });

  it("refuses a host worker not recorded as finished, removes nothing, and says to stop the session and run the plain form first", () => {
    addWorker(main, "e1", "h2", TASK, undefined, HOST);
    const r = pinned("e1", "h2");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("refused: finish-worker (sandbox-exempt)");
    expect(r.out).toContain('host worker "h2" is not recorded as finished');
    expect(r.out).toContain("Ask the user to stop its session");
    expect(r.out).toContain("run the plain finish-worker first");
    expect(fs.existsSync(wt)).toBe(true);
    expect(hasBranch()).toBe(true);
  });

  it("a host worker relaunched under the same name is refused until it is finished again", () => {
    addWorker(main, "e1", "h1", TASK, undefined, HOST);
    expect(workerRecord("h1")).toMatchObject({ task: TASK, runtime: "host" });
    expect(workerRecord("h1")?.finished_at).toBeUndefined();
    const refused = pinned("e1", "h1");
    expect(refused.code).not.toBe(0);
    expect(refused.out).toContain('host worker "h1" is not recorded as finished');
    expect(fs.existsSync(wt)).toBe(true);
    expect(hasBranch()).toBe(true);
    finishWorker(main, "e1", "h1", home);
    const r = pinned("e1", "h1");
    expect(r.code, r.out).toBe(0);
    expect(hasBranch()).toBe(false);
  });

  it("a worker recorded with no runtime is refused, and removes nothing", () => {
    const state = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    for (const w of state.workers) if (w.name === "h1") delete w.runtime;
    fs.writeFileSync(stateFile(), JSON.stringify(state));
    expect(exemptFinishCheck(main, "e1", "h1", env())).toMatchObject({ ok: false, reason: "no-runtime" });
    const r = pinned("e1", "h1");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain('worker "h1" is recorded with no runtime');
    expect(fs.existsSync(wt)).toBe(true);
    expect(hasBranch()).toBe(true);
  });

  it.each([
    ["a task not recorded as merged", () => writeTracker({ status: "done" }), "is not recorded as merged"],
    [
      "a branch not merged into HEAD",
      () => git(main, "reset", "-q", "--hard", "HEAD~1"),
      "is not merged into the main checkout's HEAD",
    ],
    ["a worktree with changes", () => fs.writeFileSync(path.join(wt, "work.txt"), "changed\n"), "nothing was forced"],
    [
      "a worktree that is not the task's own",
      () => {
        fs.rmSync(wt, { recursive: true, force: true });
        const target = path.join(tmp, "link-target");
        fs.mkdirSync(target, { recursive: true });
        fs.symlinkSync(target, wt);
      },
      "not the task's own verified worktree",
    ],
    [
      "an unreadable launch record",
      () => fs.writeFileSync(launchRecordFile(launchesDir(home, env()), projectKeyFor(main), TASK), "{not json"),
      "",
    ],
    [
      "a launch record that says the task ran in Docker",
      () => writeLaunchRecord(launchesDir(home, env()), projectKeyFor(main), TASK, "docker"),
      "its task ran in a Docker worker",
    ],
  ])("refuses a host worker with %s, and removes nothing", (_label, mutate, text) => {
    mutate();
    const r = pinned("e1", "h1");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("refused: finish-worker (sandbox-exempt)");
    if (text) expect(r.out).toContain(text);
    expect(fs.lstatSync(wt, { throwIfNoEntry: false })).toBeDefined();
    expect(hasBranch()).toBe(true);
  });

  it("refuses a host worker run from its task worktree", () => {
    const res = runScript([EPIC, "--project", wt, FINISH, "e1", "h1"], { cwd: wt, encoding: "utf8", env: env() });
    expect(res.status).not.toBe(0);
    expect(fs.existsSync(wt)).toBe(true);
    expect(hasBranch()).toBe(true);
  });
});

describe("the sandbox-exempt finish-worker prunes a stale worktree entry at the task's path (331)", () => {
  const listing = () => git(main, "worktree", "list", "--porcelain");

  it("a worktree whose folder is gone, listed prunable at the task's path: the entry is pruned and the merged branch deleted", () => {
    fs.rmSync(wt, { recursive: true, force: true });
    expect(listing()).toContain("prunable");
    const r = pinned("e1", "w1");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(`pruned the stale worktree entry ${wt}`);
    expect(r.out).toContain("deleted branch task-001");
    expect(listing()).not.toContain(wt);
    expect(hasBranch()).toBe(false);
  });

  it("a prunable entry at another path (folder gone) is refused and nothing is pruned", () => {
    git(main, "worktree", "remove", "--force", wt);
    const elsewhere = path.join(tmp, "elsewhere");
    git(main, "worktree", "add", "-q", elsewhere, "task-001");
    fs.rmSync(elsewhere, { recursive: true, force: true });
    expect(listing()).toContain("prunable");
    const r = pinned("e1", "w1");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("refused: finish-worker (sandbox-exempt)");
    expect(r.out).toContain("not the task's own verified worktree");
    expect(listing()).toContain(elsewhere);
    expect(hasBranch()).toBe(true);
  });

  it("a branch not merged is refused before the stale entry is touched", () => {
    fs.rmSync(wt, { recursive: true, force: true });
    git(main, "reset", "-q", "--hard", "HEAD~1");
    const r = pinned("e1", "w1");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("is not merged into the main checkout's HEAD");
    expect(listing()).toContain(wt);
    expect(hasBranch()).toBe(true);
  });

  it("a symlink left at the task's path is refused, not pruned", () => {
    fs.rmSync(wt, { recursive: true, force: true });
    const target = path.join(tmp, "link-target");
    fs.mkdirSync(target, { recursive: true });
    fs.symlinkSync(target, wt);
    const r = pinned("e1", "w1");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("not the task's own verified worktree");
    expect(hasBranch()).toBe(true);
  });
});
