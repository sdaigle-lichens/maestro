// `447`: the plain `finish-worker` for a host worker whose task has a Docker launch record. The sandbox-exempt form
// always refuses that worker, so the plain form does not name it: it prints `! git` lines for the user, unforced, for
// what is left to remove. Real git, epic state, tracker and launch record under a temporary project and HOME, through
// the real plugin script; the printed lines are run by a real shell.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, finishWorker, type WorkerLaunchSettings } from "../../src/core/epics.js";
import { projectKeyFor } from "../../src/core/manager-approval.js";
import { launchRecordFile, launchesDir, writeLaunchRecord } from "../../src/core/merge-trust.js";
import { protectedCommandFor } from "../../src/core/protected-plugin.js";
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
let entries: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const hasBranch = () => git(main, "branch", "--list", "task-001") !== "";
const launches = () => launchesDir(home, pinnedEnv(home));

function run(...args: string[]) {
  const res = runScript([EPIC, ...args], { cwd: main, encoding: "utf8", env: pinnedEnv(home) });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
const plain = () => run(FINISH, "e1", "h1");
const userLines = (out: string) =>
  out
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("! "))
    .map((l) => l.slice(2));
const removeLine = () => `git -C '${main}' worktree remove '${wt}'`;
const deleteLine = () => `git -C '${main}' branch -d task-001`;

function expectUserLines(out: string, ...lines: string[]) {
  expect(userLines(out)).toEqual(lines);
  expect(out).not.toContain(`--project`);
  expect(out).toContain("the host launch record says docker");
  expect(out).not.toMatch(/worktree remove (--force|-f)|branch -D/);
}
function setTeardown(command: string) {
  fs.writeFileSync(
    path.join(main, ".claude", "maestro.json"),
    JSON.stringify({ landing: { worktree_teardown: command } })
  );
  git(main, "add", "-f", ".claude/maestro.json");
  git(main, "commit", "-q", "-m", "teardown");
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fw447m-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  // A space in the path: the printed lines must be quoted.
  main = path.join(tmp, "my repo");
  fs.mkdirSync(path.join(main, ".claude", "maestro-tasks"), { recursive: true });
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
  entries = path.join(main, ".git", "worktrees");
  fs.writeFileSync(
    path.join(main, ".claude", "maestro-tasks", "status.json"),
    JSON.stringify({ [TASK]: { status: "done", landing: MERGED } })
  );
  createEpic(main, "e1");
  addWorker(main, "e1", "h1", TASK, undefined, HOST);
  writeLaunchRecord(launches(), projectKeyFor(main), TASK, "docker");
});
afterEach(() => {
  if (fs.existsSync(entries)) fs.chmodSync(entries, 0o755);
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("plain finish-worker, host worker with no launch record (447)", () => {
  // Root ignores file modes, so the entry folder would stay writable.
  const asUser = it.skipIf(process.getuid?.() === 0);
  const exemptLines = (out: string) =>
    out
      .split("\n")
      .filter((l) => l.includes(`${FINISH} 'e1' 'h1'`))
      .map((l) => l.trim());

  beforeEach(() => {
    fs.rmSync(launchRecordFile(launches(), projectKeyFor(main), TASK));
    finishWorker(main, "e1", "h1", home);
  });

  it("a worktree with changes: the sandbox-exempt command is printed, not a git line, with '! ' while the exclusion is not in effect", () => {
    fs.writeFileSync(path.join(wt, "new.txt"), "n\n");
    const r = plain();
    expect(r.out).toContain("could not remove worktree");
    expect(r.out).toContain("sandbox-exempt finish-worker (git only, no --force)");
    expect(r.out).not.toMatch(/worktree remove|branch -d/);
    expect(r.out).not.toContain("the host launch record says docker");
    const lines = exemptLines(r.out);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.startsWith("! "))).toBe(true);
    expect(fs.existsSync(path.join(wt, "new.txt"))).toBe(true);
  });

  it("the same refusal once the exclusion is in effect: the exempt command is printed without '! '", () => {
    const value = protectedCommandFor(main, FINISH as never, "", { env: pinnedEnv(home) }).replace(/^! /, "");
    fs.writeFileSync(
      path.join(main, ".claude", "settings.local.json"),
      JSON.stringify({ sandbox: { excludedCommands: [`${value} *`] } })
    );
    fs.writeFileSync(path.join(wt, "new.txt"), "n\n");
    const r = plain();
    const lines = exemptLines(r.out);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some((l) => l.startsWith("! "))).toBe(false);
    expect(lines.every((l) => l.startsWith(value))).toBe(true);
    expect(fs.existsSync(path.join(wt, "new.txt"))).toBe(true);
  });

  it("no recorded runtime: the raw git lines are printed as before, and no exempt command", () => {
    const stateFile = path.join(main, ".claude", "epics", "e1", "state.json");
    const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    for (const w of state.workers) if (w.name === "h1") delete w.runtime;
    fs.writeFileSync(stateFile, JSON.stringify(state));
    fs.writeFileSync(path.join(wt, "new.txt"), "n\n");
    const r = plain();
    expect(r.out).toContain("to remove it yourself");
    expect(r.out).not.toContain("sandbox-exempt");
    expect(r.out).not.toContain(`${FINISH} 'e1' 'h1'`);
    expect(fs.existsSync(path.join(wt, "new.txt"))).toBe(true);
  });

  asUser("git's worktree entry cannot be written: the exempt command is printed and the worktree stays", () => {
    fs.chmodSync(entries, 0o555);
    const r = plain();
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("did not start removing worktree");
    expect(r.out).toContain("sandbox-exempt finish-worker");
    expect(r.out).not.toMatch(/worktree remove|branch -d/);
    expect(exemptLines(r.out).length).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(wt, "work.txt"))).toBe(true);
    fs.chmodSync(entries, 0o755);
  });

  asUser.each([
    ["false", "the worktree teardown already ran for it and failed (see above); "],
    ["true", "the worktree teardown already ran for it; "],
  ])("removal not started after the teardown `%s`: the note says so", (command, note) => {
    setTeardown(command);
    fs.chmodSync(entries, 0o555);
    const r = plain();
    expect(r.out).toContain(note);
    expect(r.out).toContain("did not start removing worktree");
    expect(exemptLines(r.out).length).toBeGreaterThan(0);
    fs.chmodSync(entries, 0o755);
  });

  it("the ref of the branch is locked: the sandbox-exempt branch command is printed", () => {
    git(main, "worktree", "remove", wt);
    const lock = path.join(main, ".git", "refs", "heads", "task-001.lock");
    fs.writeFileSync(lock, "");
    const r = plain();
    expect(r.out).toContain("kept branch task-001");
    expect(r.out).toContain("sandbox-exempt finish-worker (git branch -d only)");
    expect(r.out).not.toMatch(/branch -d task-001/);
    expect(exemptLines(r.out).length).toBeGreaterThan(0);
    fs.rmSync(lock);
  });
});

describe("plain finish-worker, host worker with a Docker launch record (447)", () => {
  // Root ignores file modes, so the entry folder would stay writable.
  const asUser = it.skipIf(process.getuid?.() === 0);

  asUser("git's worktree entry cannot be written: both git lines, which work when the user runs them", () => {
    fs.chmodSync(entries, 0o555);
    const r = plain();
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("did not start removing worktree");
    expect(r.out).not.toContain("teardown");
    expectUserLines(r.out, removeLine(), deleteLine());
    expect(fs.existsSync(path.join(wt, "work.txt"))).toBe(true);
    // The exempt form still refuses and removes nothing.
    fs.chmodSync(entries, 0o755);
    const exempt = run("--project", main, FINISH, "e1", "h1");
    expect(exempt.code, exempt.out).toBe(1);
    expect(exempt.out).toContain("its task ran in a Docker worker");
    expect(fs.existsSync(wt)).toBe(true);
    for (const line of userLines(r.out)) execFileSync("sh", ["-c", line], { cwd: tmp, stdio: "pipe" });
    expect(fs.existsSync(wt)).toBe(false);
    expect(hasBranch()).toBe(false);
  });

  asUser.each([
    ["true", "the worktree teardown already ran for it; "],
    ["false", "the worktree teardown already ran for it and failed (see above); "],
  ])("removal not started after the teardown `%s`: the note says so", (command, note) => {
    setTeardown(command);
    fs.chmodSync(entries, 0o555);
    const r = plain();
    expect(r.out).toContain(note);
    expect(userLines(r.out).slice(-2)).toEqual([removeLine(), deleteLine()]);
  });

  it("a worktree with changes: both git lines, and the worktree stays", () => {
    fs.writeFileSync(path.join(wt, "new.txt"), "n\n");
    const r = plain();
    expect(r.out).toContain("could not remove worktree");
    expectUserLines(r.out, removeLine(), deleteLine());
    expect(fs.existsSync(path.join(wt, "new.txt"))).toBe(true);
  });

  it("only the branch is left: only the branch line", () => {
    git(main, "worktree", "remove", wt);
    // A lock on the ref keeps `git branch -d` from deleting it.
    const lock = path.join(main, ".git", "refs", "heads", "task-001.lock");
    fs.writeFileSync(lock, "");
    const r = plain();
    expect(r.out).toContain("kept branch task-001");
    expectUserLines(r.out, deleteLine());
    fs.rmSync(lock);
  });

  it("everything could be removed: no line for the user", () => {
    const r = plain();
    expect(r.out).toContain("deleted branch task-001");
    expect(userLines(r.out)).toEqual([]);
    expect(r.out).not.toContain("refuses this worker");
  });

  it.each(["none", "host"])(
    "a launch record that does not disagree (%s): the exempt command, no git line",
    (record) => {
      fs.rmSync(launchRecordFile(launches(), projectKeyFor(main), TASK));
      if (record === "host") writeLaunchRecord(launches(), projectKeyFor(main), TASK, "host");
      fs.writeFileSync(path.join(wt, "new.txt"), "n\n");
      const r = plain();
      expect(r.out).toContain(`${FINISH} 'e1' 'h1'`);
      expect(r.out).toContain("--project");
      expect(r.out).not.toContain("worktree remove");
    }
  );
});
