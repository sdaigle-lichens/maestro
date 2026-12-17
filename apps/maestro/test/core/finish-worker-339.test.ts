// `339` finish-worker: (a) a sandboxed run, where git's `.git/worktrees` is read-only, starts no `git worktree remove`
// and leaves the task worktree intact, naming the sandbox-exempt form; (b) the pinned, sandbox-exempt form removes a
// task folder holding only OS junk files (`.DS_Store`, `Thumbs.db`, `desktop.ini`) like a missing one, prunes the
// stale entry and deletes the merged branch, and refuses any other content. Real git, real epic state, real tracker
// and launch records under a temporary project and HOME; the plugin script is the real one.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, type WorkerLaunchSettings } from "../../src/core/epics.js";
import { projectKeyFor } from "../../src/core/manager-approval.js";
import { launchesDir, writeLaunchRecord } from "../../src/core/merge-trust.js";
import { worktreePathFor } from "../../src/core/worktree.js";
import { pinnedEnv } from "../helpers/env.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { runScript } from "../helpers/run-script.js";

const EPIC = path.join(PLUGIN_ROOT, "scripts", "maestro-epic.cjs");
const FINISH = ["finish", "worker"].join("-");
const TASK = "001-a.md";
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: false };
const MERGED = { result: "merged", sha: "abc123def456", at: "2026-12-12T10:00:00.000Z" };
const JUNK = [".DS_Store", "Thumbs.db", "desktop.ini"];

let tmp: string;
let home: string;
let main: string;
let wt: string;
let locked: string | null = null;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const env = () => pinnedEnv(home);
const hasBranch = () => git(main, "branch", "--list", "task-001") !== "";
const listing = () => git(main, "worktree", "list", "--porcelain");

function writeTracker(entry: Record<string, unknown>): void {
  fs.writeFileSync(path.join(main, ".claude", "maestro-tasks", "status.json"), JSON.stringify({ [TASK]: entry }));
}

/** The pinned, sandbox-exempt form: the protected copy, `--project <main>`. */
function pinned(...args: string[]) {
  const res = runScript([EPIC, "--project", main, FINISH, ...args], { cwd: main, encoding: "utf8", env: env() });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

/** A sandboxed run: the same script, no `--project` pin, so the sandbox's read-only folders apply. */
function sandboxed(...args: string[]) {
  const res = runScript([EPIC, FINISH, ...args], { cwd: main, encoding: "utf8", env: env() });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

/** Empties the task folder, keeping only the named entries (the folder's own `.git` file goes too). */
function leaveOnly(names: string[]): void {
  for (const n of fs.readdirSync(wt)) fs.rmSync(path.join(wt, n), { recursive: true, force: true });
  for (const n of names) fs.writeFileSync(path.join(wt, n), "os junk\n");
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fw339-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  main = path.join(tmp, "proj", "repo");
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

afterEach(() => {
  if (locked) fs.chmodSync(locked, 0o755);
  locked = null;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("sandboxed finish-worker with git's .git/worktrees read-only (339)", () => {
  it("starts no git worktree remove: the task worktree stays intact, and the exempt form is named", () => {
    locked = path.join(main, ".git", "worktrees");
    fs.chmodSync(locked, 0o555);
    const before = fs.readdirSync(wt).sort();
    const r = sandboxed("e1", "w1");
    expect(r.out).toContain("did not start removing worktree");
    expect(r.out).toContain("left intact");
    expect(r.out).toContain("--project");
    expect(r.out).toContain("finish-worker");
    expect(fs.readdirSync(wt).sort()).toEqual(before);
    expect(fs.existsSync(path.join(wt, "work.txt"))).toBe(true);
    expect(listing()).toContain(wt);
    expect(hasBranch()).toBe(true);
    expect(r.code).toBe(0);
  });
});

describe("exempt finish-worker and a task folder holding only OS junk (339)", () => {
  it("removes the junk files, prunes the stale entry and deletes the merged branch", () => {
    leaveOnly(JUNK);
    expect(listing()).toContain("prunable");
    const r = pinned("e1", "w1");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("OS junk");
    expect(fs.existsSync(wt)).toBe(false);
    expect(listing()).not.toContain(wt);
    expect(hasBranch()).toBe(false);
  });

  it("refuses a folder holding OS junk and any other file, and deletes nothing", () => {
    leaveOnly([...JUNK, "notes.txt"]);
    const r = pinned("e1", "w1");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("refused");
    for (const n of [...JUNK, "notes.txt"]) expect(fs.existsSync(path.join(wt, n))).toBe(true);
    expect(listing()).toContain(wt);
    expect(hasBranch()).toBe(true);
  });

  it("refuses a junk-named folder (not a file), and deletes nothing", () => {
    leaveOnly([]);
    fs.mkdirSync(path.join(wt, "Thumbs.db"));
    const r = pinned("e1", "w1");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("refused");
    expect(fs.existsSync(path.join(wt, "Thumbs.db"))).toBe(true);
    expect(hasBranch()).toBe(true);
  });
});
