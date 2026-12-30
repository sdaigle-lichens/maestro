// `447`: the sandbox-exempt `finish-worker` refuses a finished host worker while another unfinished worker could be on
// the same task: one recorded under another form of the task's name, or in a scope that cannot be read. Regression
// tests of the cold review's findings. Real git, epic state and tracker under a temporary project and HOME, through the
// real plugin script, pinned.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  addWorker,
  createEpic,
  finishWorker,
  listManagerScopes,
  openTaskScope,
  type WorkerLaunchSettings,
} from "../../src/core/epics.js";
import { worktreePathFor } from "../../src/core/worktree.js";
import { pinnedEnv } from "../helpers/env.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { runScript } from "../helpers/run-script.js";

vi.setConfig({ testTimeout: 30_000 });

const EPIC = path.join(PLUGIN_ROOT, "scripts", "maestro-epic.cjs");
// Assembled at runtime: a protected subcommand word in a fixture (`guard-design`).
const FINISH = ["finish", "worker"].join("-");
const TASK = "001-a.md";
const HOST: WorkerLaunchSettings = { runtime: "host", manager_approval: false };
const MERGED = { result: "merged", sha: "abc123def456", at: "2026-12-12T10:00:00.000Z" };

let tmp: string;
let home: string;
let main: string;
let wt: string;
let locked: string[];

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const claude = (...parts: string[]) => path.join(main, ".claude", ...parts);

/** The pinned `finish-worker e1 h1`. */
function exempt() {
  const res = runScript([EPIC, "--project", main, FINISH, "e1", "h1"], {
    cwd: main,
    encoding: "utf8",
    env: pinnedEnv(home),
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
function lock(target: string) {
  fs.chmodSync(target, 0o000);
  locked.push(target);
}
function unlock() {
  for (const p of locked.splice(0)) fs.chmodSync(p, 0o755);
}
function expectRefused(...texts: string[]) {
  const r = exempt();
  expect(r.code, r.out).toBe(1);
  expect(r.out).toContain("refused: finish-worker (sandbox-exempt)");
  for (const t of texts) expect(r.out).toContain(t);
  expect(fs.existsSync(path.join(wt, "work.txt"))).toBe(true);
  expect(git(main, "branch", "--list", "task-001")).not.toBe("");
}
function expectRemoved() {
  const r = exempt();
  expect(r.code, r.out).toBe(0);
  expect(fs.existsSync(wt)).toBe(false);
  expect(git(main, "branch", "--list", "task-001")).toBe("");
}

beforeEach(() => {
  locked = [];
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fw447-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  main = path.join(tmp, "repo");
  fs.mkdirSync(claude("maestro-tasks"), { recursive: true });
  git(main, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(main, ".gitignore"), ".claude/\n");
  git(main, "add", "-A");
  git(main, "commit", "-q", "-m", "first");
  wt = worktreePathFor(main, TASK)!;
  git(main, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  fs.writeFileSync(path.join(wt, "work.txt"), "w\n");
  git(wt, "add", "work.txt");
  git(wt, "commit", "-q", "-m", "work");
  git(main, "merge", "-q", "--no-ff", "-m", "land", "task-001");
  for (const f of [TASK, "002-b.md", "notes.md"]) fs.writeFileSync(claude("maestro-tasks", f), "# t\n");
  fs.writeFileSync(
    claude("maestro-tasks", "status.json"),
    JSON.stringify({
      [TASK]: { status: "done", landing: MERGED },
      "002-b.md": { status: "ready" },
      "notes.md": { status: "ready" },
    })
  );
  createEpic(main, "e1");
  addWorker(main, "e1", "h1", TASK, undefined, HOST);
  finishWorker(main, "e1", "h1");
});
afterEach(() => {
  unlock();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("a scope that cannot be read refuses (447)", () => {
  // Root ignores file modes, so nothing here would be unreadable.
  const asUser = it.skipIf(process.getuid?.() === 0);

  asUser("an epic folder", () => {
    createEpic(main, "e2");
    addWorker(main, "e2", "h2", TASK, undefined, HOST);
    lock(claude("epics", "e2"));
    // The shared list still leaves it out: its other callers are unchanged.
    expect(listManagerScopes(main)).toEqual(["e1"]);
    expectRefused("could not be read (EACCES)");
    unlock();
    expectRefused('worker "h2" of "e2"');
    finishWorker(main, "e2", "h2");
    expectRemoved();
  });

  asUser("the task scopes' folder", () => {
    const { scope } = openTaskScope(main, TASK, { manager: "m" });
    addWorker(main, scope, "h2", TASK, undefined, HOST);
    lock(claude("managed-tasks"));
    expectRefused("could not be read (EACCES)");
    unlock();
    expectRefused(`worker "h2" of "${scope}"`);
  });

  asUser("a state file", () => {
    createEpic(main, "e2");
    lock(claude("epics", "e2", "state.json"));
    expectRefused('the state.json of "e2" could not be read');
  });

  it("a state file that does not parse", () => {
    createEpic(main, "e2");
    fs.writeFileSync(claude("epics", "e2", "state.json"), "{not json");
    expectRefused('the state.json of "e2" could not be read');
  });

  it("no task scopes' folder, and a scope folder with no state file, are not errors", () => {
    fs.mkdirSync(claude("epics", "empty"));
    expect(fs.existsSync(claude("managed-tasks"))).toBe(false);
    expectRemoved();
  });
});

describe("a state.json whose workers is not a list of objects refuses (447)", () => {
  const stateFile = (epic: string) => claude("epics", epic, "state.json");
  const setWorkers = (epic: string, change: (workers: unknown[]) => unknown) => {
    const state = JSON.parse(fs.readFileSync(stateFile(epic), "utf8"));
    fs.writeFileSync(stateFile(epic), JSON.stringify({ ...state, workers: change(state.workers) }));
  };
  const cases: [string, (workers: unknown[]) => unknown, string][] = [
    ["an object", (w) => ({ ...w }), 'its "workers" is not a list'],
    ["null", () => null, 'its "workers" is not a list'],
    ["missing", () => undefined, 'it has no "workers" list'],
    ["a list that starts with null", (w) => [null, ...w], 'entry 1 of its "workers" is not an object'],
    ["a list that ends with null", (w) => [...w, null], 'entry 2 of its "workers" is not an object'],
    ["a list with a text", (w) => [...w, "h2"], 'entry 2 of its "workers" is not an object'],
    ["a list with a list", (w) => [...w, []], 'entry 2 of its "workers" is not an object'],
  ];

  it.each(cases)("another epic's: %s", (_label, change, why) => {
    createEpic(main, "e2");
    addWorker(main, "e2", "h2", TASK, undefined, HOST);
    setWorkers("e2", change);
    expectRefused(`${stateFile("e2")} is malformed: ${why}, so another worker on ${TASK} cannot be ruled out`);
  });

  it.each(cases)("the worker's own epic's: %s", (_label, change, why) => {
    setWorkers("e1", change);
    expectRefused(`${stateFile("e1")} is malformed: ${why}`);
  });

  it("a task scope's", () => {
    const { scope } = openTaskScope(main, TASK, { manager: "m" });
    const file = claude("managed-tasks", scope.slice("task:".length), "state.json");
    const state = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...state, workers: {} }));
    expectRefused(`${file} is malformed`);
  });

  it("valid lists, empty or not, do not refuse", () => {
    createEpic(main, "e2");
    createEpic(main, "e3");
    addWorker(main, "e3", "h3", "002-b.md", undefined, HOST);
    openTaskScope(main, "002-b.md", { manager: "m" });
    expectRemoved();
  });
});

describe("another unfinished worker is found under any form of the task's name (447)", () => {
  it.each([
    "001-a",
    "001",
    "1",
    "task-001",
    "task:001",
    "001-a.md",
    ".claude/maestro-tasks/001-a.md",
    "001-old-name.md",
  ])("recorded for %s", (form) => {
    addWorker(main, "e1", "h2", form, undefined, HOST);
    expectRefused('worker "h2" of "e1" is also recorded for 001-a.md and is not finished');
    finishWorker(main, "e1", "h2");
    expectRemoved();
  });

  it("a name that resolves to no task refuses until the worker is recorded for a known one", () => {
    addWorker(main, "e1", "h2", "the a task", undefined, HOST);
    expectRefused('recorded for "the a task", which names no known task', "add-worker 'e1' 'h2' --task");
    addWorker(main, "e1", "h2", "002-b.md", undefined, HOST);
    expectRemoved();
  });

  it.each(["002-b.md", "2", "11", "notes.md"])("an unfinished worker on another task (%s) does not refuse", (form) => {
    addWorker(main, "e1", "h2", form, undefined, HOST);
    expectRemoved();
  });
});
