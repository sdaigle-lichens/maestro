// `416` through the INSTALLED command scripts: `maestro-epic.cjs finish-worker` cleans its task's channel folder
// in the same command and prints the one-line skill-gap notice only when an orphan report exists;
// `maestro-task-status.cjs gap-reports` lists and drops them. Real git, a real task worktree, real epic and
// tracker state under a temp project and HOME (the fixture of finish-worker-339.test.ts). Nothing mocked.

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
import { GAP_EXAMPLE_TEXT } from "../helpers/skill-gaps-contract.js";

const EPIC = path.join(PLUGIN_ROOT, "scripts", "maestro-epic.cjs");
const STATUS = path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs");
const FINISH = ["finish", "worker"].join("-");
const TASK = "001-a.md";
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: false };
const MERGED = { result: "merged", sha: "abc123def456", at: "2026-12-12T10:00:00.000Z" };
const GAP_BLOCK = "```json\n" + GAP_EXAMPLE_TEXT + "\n```\n";
const NOTICE = "unhandled skill-gap report";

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
const env = (extra: Record<string, string> = {}) => pinnedEnv(home, { CLAUDE_PROJECT_DIR: main, ...extra });
const chan = (...p: string[]) => path.join(main, ".claude", "channels", ...p);
const put = (f: string, body: string) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
};

/** The pinned, sandbox-exempt form of finish-worker (finish-worker-339). */
function finish() {
  const res = runScript([EPIC, "--project", main, FINISH, "e1", "w1"], { cwd: main, encoding: "utf8", env: env() });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
/** The unpinned form: the plain command a sandbox-free run uses (removes git's worktree, then cleans channels). */
function sandboxed() {
  const res = runScript([EPIC, FINISH, "e1", "w1"], { cwd: main, encoding: "utf8", env: env() });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
function status(...args: string[]) {
  const res = runScript([STATUS, ...args], { cwd: main, encoding: "utf8", env: env() });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cli416-")));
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
  fs.writeFileSync(
    path.join(main, ".claude", "maestro-tasks", "status.json"),
    JSON.stringify({ [TASK]: { status: "done", landing: MERGED } })
  );
  createEpic(main, "e1");
  addWorker(main, "e1", "w1", TASK, "wR:p3F", DOCKER);
  writeLaunchRecord(launchesDir(home, env()), projectKeyFor(main), TASK, "docker");
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("finish-worker cleans the finished task's channel folder in the same command (416)", () => {
  it("removes the task's delivered messages, context and ledger, keeps its undelivered lane file", () => {
    const base = chan("task-001");
    put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
    put(path.join(base, ".context", "part.md"), "context\n");
    put(path.join(base, "defect-classes.md"), "ledger\n");
    put(path.join(base, "test", "backend.1.md"), "UNDELIVERED\n");
    const r = sandboxed();
    expect(r.code, r.out).toBe(0);
    expect(fs.existsSync(path.join(base, ".consumed"))).toBe(false);
    expect(fs.existsSync(path.join(base, "defect-classes.md"))).toBe(false);
    expect(fs.existsSync(path.join(base, "test", "backend.1.md"))).toBe(true);
  });

  it("prints the one-line notice when an orphan skill-gap report exists", () => {
    put(chan("task-777", "scribe", "gap.md"), GAP_BLOCK);
    const r = sandboxed();
    expect(r.code, r.out).toBe(0);
    const lines = r.out.split("\n").filter((l) => l.includes(NOTICE));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(
      /^Maestro channels: 1 unhandled skill-gap report waits for a scribe; list them: node .*maestro-task-status\.cjs gap-reports$/
    );
  });

  it("prints no notice when there is no orphan skill-gap report", () => {
    const r = sandboxed();
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain("Maestro channels:");
  });
});

describe("the pinned, sandbox-exempt finish-worker stays git only and removes no channel file (330, 416)", () => {
  // The pinned form runs outside the sandbox, and .claude/channels/ is worker-writable: it leaves the folder to
  // the next SessionStart or SessionEnd hook (cold review round 3).
  it("keeps the finished task's delivered folder contents through the pinned form", () => {
    const base = chan("task-001");
    put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
    const r = finish();
    expect(r.code, r.out).toBe(0);
    expect(fs.existsSync(path.join(base, ".consumed", "test", "backend.1.md"))).toBe(true);
  });
});

describe("the pinned, sandbox-exempt finish-worker prints the notice, and nothing else, on exit 0 (416, cold review round 4)", () => {
  it("prints exactly one notice line when an orphan report exists, and keeps the finished task's folder", () => {
    const base = chan("task-001");
    put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
    put(chan("task-777", "scribe", "gap.md"), GAP_BLOCK);
    const r = finish();
    expect(r.code, r.out).toBe(0);
    expect(r.out.split("\n").filter((l) => l.includes(NOTICE))).toHaveLength(1);
    expect(fs.existsSync(path.join(base, ".consumed", "test", "backend.1.md"))).toBe(true);
  });

  it("refused (the landing is not recorded as merged): exit 1, folder kept, no notice", () => {
    fs.writeFileSync(
      path.join(main, ".claude", "maestro-tasks", "status.json"),
      JSON.stringify({ [TASK]: { status: "done" } })
    );
    const base = chan("task-001");
    put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
    put(chan("task-777", "scribe", "gap.md"), GAP_BLOCK);
    const r = finish();
    expect(r.code).toBe(1);
    expect(r.out).toContain("refused");
    expect(r.out).not.toContain(NOTICE);
    expect(fs.existsSync(path.join(base, ".consumed", "test", "backend.1.md"))).toBe(true);
  });

  it("branch already gone: exit 0 with 'nothing to remove', the folder kept, the notice printed", () => {
    git(main, "worktree", "remove", "--force", wt);
    git(main, "branch", "-D", "task-001");
    const base = chan("task-001");
    put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
    put(chan("task-777", "scribe", "gap.md"), GAP_BLOCK);
    const r = finish();
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("already gone");
    expect(r.out.split("\n").filter((l) => l.includes(NOTICE))).toHaveLength(1);
    expect(fs.existsSync(path.join(base, ".consumed", "test", "backend.1.md"))).toBe(true);
  });
});

describe("maestro-task-status.cjs gap-reports lists and drops orphan reports (416)", () => {
  it("prints the none line with no report, and lists then drops a named orphan report", () => {
    const none = status("gap-reports");
    expect(none.code).toBe(0);
    expect(none.out).toContain("Maestro channels: no unhandled skill-gap report.");
    const gap = chan("task-777", "scribe", "gap.md");
    put(gap, GAP_BLOCK);
    const listed = status("gap-reports");
    expect(listed.code).toBe(0);
    expect(listed.out).toContain("1 unhandled skill-gap report(s):");
    expect(listed.out).toContain(gap);
    expect(listed.out).toContain("gap-reports --drop <path>");
    const dropped = status("gap-reports", "--drop", gap);
    expect(dropped.code, dropped.out).toBe(0);
    expect(dropped.out).toContain("dropped 1 skill-gap report(s)");
    expect(fs.existsSync(gap)).toBe(false);
    expect(fs.existsSync(chan("task-777", ".consumed", "scribe", "gap.md"))).toBe(true);
    expect(status("gap-reports").out).toContain("no unhandled skill-gap report");
  });

  it("refuses to drop a path that is not an orphan report (exit 1, the file is left alone)", () => {
    const note = chan("task-777", "scribe", "note.md");
    put(note, "plain\n");
    const r = status("gap-reports", "--drop", note);
    expect(r.code).toBe(1);
    expect(r.out).toContain("left alone");
    expect(fs.existsSync(note)).toBe(true);
  });

  it("refuses to drop a path outside .claude/channels (exit 1, the file is left alone)", () => {
    const outsideFile = path.join(tmp, "outside-note.md");
    fs.writeFileSync(outsideFile, GAP_BLOCK);
    const r = status("gap-reports", "--drop", outsideFile);
    expect(r.code).toBe(1);
    expect(fs.readFileSync(outsideFile, "utf8")).toBe(GAP_BLOCK);
  });

  // `418`: file names repeat across scopes, so the report compares full paths.
  it("two same-named paths, one valid and one not: drops the valid one, names only the other, exits 1", () => {
    const good = chan("task-777", "scribe", "reviewer.2.md");
    const bad = chan("task-778", "scribe", "reviewer.2.md");
    put(bad, "plain\n");
    for (const order of [
      [good, bad],
      [bad, good],
    ]) {
      put(good, GAP_BLOCK);
      const r = status("gap-reports", "--drop", ...order);
      expect(r.code, r.out).toBe(1);
      expect(r.out).toBe(
        `Maestro channels: dropped 1 skill-gap report(s); not an unhandled gap report, left alone: ${bad}\n`
      );
      expect(fs.existsSync(good)).toBe(false);
      expect(fs.readFileSync(bad, "utf8")).toBe("plain\n");
    }
  });

  it("two same-named valid paths, one given relative: drops both, exits 0", () => {
    const one = chan("task-777", "scribe", "reviewer.2.md");
    const two = chan("task-778", "scribe", "reviewer.2.md");
    put(one, GAP_BLOCK);
    put(two, GAP_BLOCK);
    const r = status("gap-reports", "--drop", one, path.relative(main, two));
    expect(r.code, r.out).toBe(0);
    expect(r.out).toBe("Maestro channels: dropped 2 skill-gap report(s)\n");
    expect(fs.existsSync(one) || fs.existsSync(two)).toBe(false);
  });

  it("the same valid path named twice counts once and exits 0", () => {
    const gap = chan("task-777", "scribe", "reviewer.2.md");
    put(gap, GAP_BLOCK);
    const r = status("gap-reports", "--drop", gap, gap);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toBe("Maestro channels: dropped 1 skill-gap report(s)\n");
  });

  // `418`: a link on the way to the delivered folder through the real command: nothing moves, nothing is written outside.
  for (const [label, rel] of [
    ["the scope's .consumed", [".consumed"]],
    ["the scope's .consumed/scribe", [".consumed", "scribe"]],
  ] as const) {
    it(`${label} is a link: the report is left alone, named as left alone, exit 1, nothing written outside`, () => {
      const gap = chan("task-777", "scribe", "gap.md");
      put(gap, GAP_BLOCK);
      const outsideDir = path.join(tmp, "outside");
      fs.mkdirSync(outsideDir, { recursive: true });
      fs.mkdirSync(chan("task-777", ...rel.slice(0, -1)), { recursive: true });
      fs.symlinkSync(outsideDir, chan("task-777", ...rel));
      const r = status("gap-reports", "--drop", gap);
      expect(r.code, r.out).toBe(1);
      expect(r.out).toBe(
        `Maestro channels: dropped 0 skill-gap report(s); not an unhandled gap report, left alone: ${gap}\n`
      );
      expect(fs.readFileSync(gap, "utf8")).toBe(GAP_BLOCK);
      expect(fs.readdirSync(outsideDir)).toEqual([]);
    });
  }

  // `418`: the same call again after a drop names the path as left alone (the consumers table's repeat branch).
  it("the same drop repeated after it succeeded: dropped 0, the path named as left alone, exit 1", () => {
    const gap = chan("task-777", "scribe", "gap.md");
    put(gap, GAP_BLOCK);
    expect(status("gap-reports", "--drop", gap).code).toBe(0);
    const again = status("gap-reports", "--drop", gap);
    expect(again.code, again.out).toBe(1);
    expect(again.out).toBe(
      `Maestro channels: dropped 0 skill-gap report(s); not an unhandled gap report, left alone: ${gap}\n`
    );
  });

  // `418`: the consumers table prints the paths as given, so a relative left-alone path is named as typed.
  it("a left-alone path given relative is named as typed, exit 1", () => {
    const note = chan("task-777", "scribe", "note.md");
    put(note, "plain\n");
    const rel = path.relative(main, note);
    const r = status("gap-reports", "--drop", rel);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toBe(
      `Maestro channels: dropped 0 skill-gap report(s); not an unhandled gap report, left alone: ${rel}\n`
    );
    expect(fs.readFileSync(note, "utf8")).toBe("plain\n");
  });

  it("exits 1 for --drop with no path", () => {
    expect(status("gap-reports", "--drop").code).toBe(1);
  });
});
