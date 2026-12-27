// `416` in-process rules of the finished-scope cleanup and the 14-day age-out, against the real
// src/core modules, a real git repository and real files under a temp folder. Every case that the
// hooks reach is also run through the installed scripts in finished-scopes-416-hooks.test.ts.
// MAESTRO_WORKER_RUNTIME is deleted for each case and restored after; the container case sets it itself.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  cleanFinishedScopes,
  dropGapReports,
  gapReportNotice,
  orphanGapReports,
} from "../../src/core/finished-scopes.js";
import { CHANNEL_AGE_CAP_MS, sweep } from "../../src/core/handoff-channels.js";
import { SESSION_WORKTREE_NAME, sessionsRoot } from "../../src/core/session-paths.js";
import { worktreePathFor } from "../../src/core/worktree.js";
import { GAP_EXAMPLE_TEXT } from "../helpers/skill-gaps-contract.js";

vi.setConfig({ testTimeout: 60_000 });

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const MERGED = { result: "merged", sha: "abc123def456", at: "2026-12-12T10:00:00.000Z" };
const GAP_BLOCK = "```json\n" + GAP_EXAMPLE_TEXT + "\n```\n";
const PLAIN = "plain message\n";

let tmp: string;
let proj: string;
let savedRuntime: string | undefined;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fs416-")));
  proj = path.join(tmp, "proj");
  fs.mkdirSync(path.join(proj, ".claude"), { recursive: true });
  savedRuntime = process.env.MAESTRO_WORKER_RUNTIME;
  delete process.env.MAESTRO_WORKER_RUNTIME;
});
afterEach(() => {
  if (savedRuntime === undefined) delete process.env.MAESTRO_WORKER_RUNTIME;
  else process.env.MAESTRO_WORKER_RUNTIME = savedRuntime;
  fs.rmSync(tmp, { recursive: true, force: true });
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

/** A real repository at proj with one commit, so a task branch can be created or left out. */
function initRepo(): void {
  git(proj, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(proj, "a.txt"), "one\n");
  git(proj, "add", "-A");
  git(proj, "commit", "-q", "-m", "first");
}

function put(file: string, body: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
}

function tracker(entries: Record<string, unknown> | string): void {
  const file = path.join(proj, ".claude", "maestro-tasks", "status.json");
  put(file, typeof entries === "string" ? entries : JSON.stringify(entries));
}

const chan = (...parts: string[]) => path.join(proj, ".claude", "channels", ...parts);

/** One finished-looking scope: a delivered message, a context part, a ledger, and an undelivered lane file. */
function seed(scope: string): string {
  const base = chan(scope);
  put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
  put(path.join(base, ".context", "part.md"), "context\n");
  put(path.join(base, "defect-classes.md"), "ledger\n");
  put(path.join(base, "test", "backend.1.md"), "UNDELIVERED\n");
  return base;
}

/** Back-dates every entry under `dir` (and `dir`) by `ms`; links are left alone. */
function age(dir: string, ms: number): void {
  const t = new Date(Date.now() - ms);
  const walk = (p: string) => {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) return;
    fs.utimesSync(p, t, t);
    if (st.isDirectory()) for (const n of fs.readdirSync(p)) walk(path.join(p, n));
  };
  walk(dir);
}

/** A live session of this project: its state and a log written just now (the liveness rule claims read). */
function liveSession(id: string, state: unknown, claudeDir = path.join(proj, ".claude")): string {
  const dir = path.join(sessionsRoot(claudeDir), id);
  put(path.join(dir, "session.json"), typeof state === "string" ? state : JSON.stringify(state));
  put(path.join(dir, "log.jsonl"), '{"kind":"tool_call"}\n');
  return dir;
}

const exists = (p: string) => fs.existsSync(p);
const DONE_MERGED = { status: "done", landing: MERGED };

describe("finished task scope: what is removed (416)", () => {
  it("removes delivered messages, context parts, the ledger and the emptied folders, and keeps the undelivered lane file", () => {
    initRepo();
    tracker({ "001-a.md": DONE_MERGED });
    const base = seed("task-001");
    age(base, 2 * DAY);
    const r = cleanFinishedScopes(proj);
    expect(r.skipped).toBeUndefined();
    expect(r.scopes).toEqual(["task-001"]);
    expect(exists(path.join(base, ".consumed"))).toBe(false);
    expect(exists(path.join(base, ".context"))).toBe(false);
    expect(exists(path.join(base, "defect-classes.md"))).toBe(false);
    expect(read(path.join(base, "test", "backend.1.md"))).toBe("UNDELIVERED\n");
    expect(r.kept).toEqual([path.join(base, "test", "backend.1.md")]);
  });

  it("removes a finished scope whose files are all delivered, folder included", () => {
    initRepo();
    tracker({ "002-b.md": DONE_MERGED });
    const base = chan("task-002");
    put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
    age(base, 2 * DAY);
    cleanFinishedScopes(proj);
    expect(exists(base)).toBe(false);
  });

  it("a merged landing record cleans the folder even while the task branch still exists", () => {
    initRepo();
    git(proj, "branch", "task-003");
    tracker({ "003-c.md": DONE_MERGED });
    const base = seed("task-003");
    const r = cleanFinishedScopes(proj);
    expect(r.scopes).toEqual(["task-003"]);
    expect(exists(path.join(base, ".consumed"))).toBe(false);
  });

  it("a done task with no landing and no branch is cleaned once its folder is idle for 24 hours", () => {
    initRepo();
    tracker({ "004-d.md": { status: "done" } });
    const base = seed("task-004");
    age(base, 2 * DAY);
    expect(cleanFinishedScopes(proj).scopes).toEqual(["task-004"]);
    expect(exists(path.join(base, ".consumed"))).toBe(false);
    expect(exists(path.join(base, "test", "backend.1.md"))).toBe(true);
  });

  it("a done task with no landing and no branch is kept while its folder is fresh", () => {
    initRepo();
    tracker({ "005-e.md": { status: "done" } });
    const base = seed("task-005");
    age(base, 2 * HOUR);
    expect(cleanFinishedScopes(proj).scopes).toEqual([]);
    expect(exists(base)).toBe(true);
  });

  it("a done task with no landing in a folder that is not a git checkout is cleaned once idle (no branch = idle rule)", () => {
    tracker({ "006-f.md": { status: "done" } });
    const base = seed("task-006");
    age(base, 2 * DAY);
    expect(cleanFinishedScopes(proj).scopes).toEqual(["task-006"]);
  });
});

describe("finished task scope: what is kept (416)", () => {
  it.each([
    ["not done (ready)", { status: "ready", landing: MERGED }],
    [
      "done but a merged landing is missing and the tracker entry is unmerged",
      { status: "done", unmerged: true, landing: MERGED },
    ],
    [
      "done with a pr-opened landing",
      {
        status: "done",
        landing: { result: "pr-opened", url: "https://x/1", head: "abc", at: "2026-12-12T10:00:00.000Z" },
      },
    ],
    [
      "done with a refused landing",
      { status: "done", landing: { result: "refused", reason: "conflict", at: "2026-12-12T10:00:00.000Z" } },
    ],
  ])("keeps everything when the task is %s", (_label, entry) => {
    initRepo();
    tracker({ "007-g.md": entry });
    const base = seed("task-007");
    age(base, 2 * DAY);
    const r = cleanFinishedScopes(proj);
    expect(r.scopes).toEqual([]);
    expect(exists(path.join(base, ".consumed", "test", "backend.1.md"))).toBe(true);
    expect(exists(path.join(base, "defect-classes.md"))).toBe(true);
  });

  it("keeps a done task with no landing while its local task-<NNN> branch exists, however idle (a loose ref)", () => {
    initRepo();
    git(proj, "branch", "task-008");
    tracker({ "008-h.md": { status: "done" } });
    const base = seed("task-008");
    age(base, 5 * DAY);
    expect(cleanFinishedScopes(proj).scopes).toEqual([]);
    expect(exists(base)).toBe(true);
  });

  it("keeps it when the branch is only in packed-refs", () => {
    initRepo();
    git(proj, "branch", "task-009");
    git(proj, "pack-refs", "--all");
    expect(exists(path.join(proj, ".git", "refs", "heads", "task-009"))).toBe(false);
    tracker({ "009-i.md": { status: "done" } });
    const base = seed("task-009");
    age(base, 5 * DAY);
    expect(cleanFinishedScopes(proj).scopes).toEqual([]);
    expect(exists(base)).toBe(true);
  });

  it("matches the branch name exactly: task-0045 does not hold task-004", () => {
    initRepo();
    git(proj, "branch", "task-0045");
    tracker({ "004-d.md": { status: "done" } });
    const base = seed("task-004");
    age(base, 5 * DAY);
    expect(cleanFinishedScopes(proj).scopes).toEqual(["task-004"]);
    expect(exists(path.join(base, ".consumed"))).toBe(false);
    expect(exists(path.join(base, "test", "backend.1.md"))).toBe(true);
  });

  it("keeps a done task whose .git is a file (a linked checkout it cannot read)", () => {
    tracker({ "010-j.md": { status: "done" } });
    put(path.join(proj, ".git"), "gitdir: /nowhere/at/all\n");
    const base = seed("task-010");
    age(base, 5 * DAY);
    expect(cleanFinishedScopes(proj).scopes).toEqual([]);
    expect(exists(base)).toBe(true);
  });

  it("keeps a done task when the repository uses the reftable format", () => {
    initRepo();
    put(path.join(proj, ".git", "reftable", "tables.list"), "");
    tracker({ "011-k.md": { status: "done" } });
    const base = seed("task-011");
    age(base, 5 * DAY);
    expect(cleanFinishedScopes(proj).scopes).toEqual([]);
    expect(exists(base)).toBe(true);
  });

  it("keeps a finished scope a live owner holds, and only the caller's own session is excluded when it is ending", () => {
    initRepo();
    tracker({ "012-l.md": DONE_MERGED });
    const base = seed("task-012");
    liveSession("sess-416-live", { active_task: "012-l.md" });
    expect(cleanFinishedScopes(proj).scopes).toEqual([]);
    expect(exists(base)).toBe(true);
    // The live owner is the caller and is ending: it no longer holds the scope.
    expect(cleanFinishedScopes(proj, { self: { id: "sess-416-live", ending: true } }).scopes).toEqual(["task-012"]);
  });

  it("a caller that is not ending still counts as the live owner of its scope", () => {
    initRepo();
    tracker({ "013-m.md": DONE_MERGED });
    const base = seed("task-013");
    liveSession("sess-416-self", { active_task: "013-m.md" });
    expect(cleanFinishedScopes(proj, { self: { id: "sess-416-self", ending: false } }).scopes).toEqual([]);
    expect(exists(base)).toBe(true);
  });

  it("ignoreWorkerOf: the stopped worker's session (its worktree pointer names the task) does not hold the scope", () => {
    initRepo();
    const wt = worktreePathFor(proj, "014-n.md");
    expect(wt).not.toBeNull();
    git(proj, "worktree", "add", "-q", "-b", "task-014", wt!, "main");
    tracker({ "014-n.md": DONE_MERGED });
    const base = seed("task-014");
    // The worker's state lives in its worktree; the main checkout's session folder holds only the pointer.
    liveSession("sess-416-worker", { active_task: "014-n.md" }, path.join(wt!, ".claude"));
    put(
      path.join(sessionsRoot(path.join(proj, ".claude")), "sess-416-worker", SESSION_WORKTREE_NAME),
      JSON.stringify({ path: wt })
    );
    expect(cleanFinishedScopes(proj).scopes).toEqual([]);
    expect(cleanFinishedScopes(proj, { onlyScope: "task-014", ignoreWorkerOf: "task-014" }).scopes).toEqual([
      "task-014",
    ]);
    expect(exists(path.join(base, ".consumed"))).toBe(false);
  });

  it("keeps the folder when the tracker cannot be read", () => {
    initRepo();
    tracker("{ not json");
    const base = seed("task-015");
    age(base, 5 * DAY);
    const r = cleanFinishedScopes(proj);
    expect(r.skipped).toBe("tracker-unreadable");
    expect(r.removed).toEqual([]);
    expect(exists(path.join(base, "defect-classes.md"))).toBe(true);
  });

  it("keeps the folder when a live session's state cannot be parsed (cannot tell = keep)", () => {
    initRepo();
    tracker({ "016-o.md": DONE_MERGED });
    const base = seed("task-016");
    liveSession("sess-416-broken", "{ broken");
    const r = cleanFinishedScopes(proj);
    expect(r.skipped).toBe("sessions-unreadable");
    expect(r.removed).toEqual([]);
    expect(exists(base)).toBe(true);
  });

  it("a skill-gap report in a finished scope survives the cleanup, which keeps every receiver lane file", () => {
    initRepo();
    tracker({ "017-p.md": DONE_MERGED });
    const base = seed("task-017");
    put(path.join(base, "scribe", "gap.md"), GAP_BLOCK);
    const r = cleanFinishedScopes(proj);
    expect(r.scopes).toEqual(["task-017"]);
    expect(read(path.join(base, "scribe", "gap.md"))).toContain("skill_gaps");
    expect(r.kept).toContain(path.join(base, "scribe", "gap.md"));
  });
});

describe("the 14-day age-out (416)", () => {
  it("removes a loose defect ledger in a scope that is not finished once it is older than the cap", () => {
    initRepo();
    const base = chan("task-020");
    put(path.join(base, "defect-classes.md"), "old ledger\n");
    put(path.join(base, "test", "backend.1.md"), "fresh\n");
    age(path.join(base, "defect-classes.md"), CHANNEL_AGE_CAP_MS + DAY);
    sweep(proj, {});
    expect(exists(path.join(base, "defect-classes.md"))).toBe(false);
    expect(exists(path.join(base, "test", "backend.1.md"))).toBe(true);
  });

  it("keeps a loose file younger than the cap", () => {
    initRepo();
    const base = chan("task-021");
    put(path.join(base, "defect-classes.md"), "fresh ledger\n");
    sweep(proj, {});
    expect(exists(path.join(base, "defect-classes.md"))).toBe(true);
  });

  it("removes an undelivered message in a lane older than the cap (the 14-day limit still applies)", () => {
    initRepo();
    const base = chan("task-022");
    put(path.join(base, "test", "old.md"), PLAIN);
    age(path.join(base, "test", "old.md"), CHANNEL_AGE_CAP_MS + DAY);
    sweep(proj, {});
    expect(exists(path.join(base, "test", "old.md"))).toBe(false);
  });

  it("never ages out an unhandled skill-gap report, but still ages out a non-gap scribe file", () => {
    initRepo();
    const base = chan("task-023");
    put(path.join(base, "scribe", "gap.md"), GAP_BLOCK);
    put(path.join(base, "scribe", "note.md"), PLAIN);
    age(path.join(base, "scribe", "gap.md"), 60 * DAY);
    age(path.join(base, "scribe", "note.md"), 60 * DAY);
    sweep(proj, {});
    expect(exists(path.join(base, "scribe", "gap.md"))).toBe(true);
    expect(exists(path.join(base, "scribe", "note.md"))).toBe(false);
  });

  it("a symbolic link loose in a scope folder is never followed or removed by the age-out", () => {
    initRepo();
    const outside = path.join(tmp, "outside.md");
    put(outside, "outside\n");
    const base = chan("task-024");
    put(path.join(base, "keep.txt"), "x\n");
    fs.symlinkSync(outside, path.join(base, "link.md"));
    age(outside, 60 * DAY);
    sweep(proj, {});
    expect(read(outside)).toBe("outside\n");
    expect(fs.lstatSync(path.join(base, "link.md")).isSymbolicLink()).toBe(true);
  });
});

describe("the base behaviour the leak came from (416)", () => {
  it("sweep alone, as on the base commit, keeps a finished scope's delivered messages after a resumable end", () => {
    initRepo();
    tracker({ "030-q.md": DONE_MERGED });
    const base = seed("task-030");
    sweep(proj, { scope: "task-030", reason: "prompt_input_exit" });
    expect(exists(path.join(base, ".consumed", "test", "backend.1.md"))).toBe(true);
    expect(exists(path.join(base, "defect-classes.md"))).toBe(true);
    // The change: the finished-scope cleanup, not the sweep, removes them.
    cleanFinishedScopes(proj, { self: { id: "sess-416-end", ending: true } });
    expect(exists(path.join(base, ".consumed"))).toBe(false);
  });
});

describe("skill-gap reports that outlive cleanup (416)", () => {
  it("lists a report whose scope no live session holds, and not one a live owner holds", () => {
    initRepo();
    put(chan("task-777", "scribe", "gap-a.md"), GAP_BLOCK);
    put(chan("task-778", "scribe", "gap-b.md"), GAP_BLOCK);
    tracker({ "778-y.md": { status: "ready" } });
    liveSession("sess-416-owner", { active_task: "778-y.md" });
    const orphans = orphanGapReports(proj);
    expect(orphans.map((r) => [r.scope, r.fileName])).toEqual([["task-777", "gap-a.md"]]);
  });

  it("the notice is one line with the count and the list command, and null with no orphan", () => {
    initRepo();
    expect(gapReportNotice(proj, "/abs/maestro-task-status.cjs")).toBeNull();
    put(chan("task-777", "scribe", "gap-a.md"), GAP_BLOCK);
    const one = gapReportNotice(proj, "/abs/maestro-task-status.cjs");
    expect(one).toBe(
      "Maestro channels: 1 unhandled skill-gap report waits for a scribe; list them: node /abs/maestro-task-status.cjs gap-reports"
    );
    put(chan("task-778", "scribe", "gap-b.md"), GAP_BLOCK);
    expect(gapReportNotice(proj, "/abs/maestro-task-status.cjs")).toMatch(
      /^Maestro channels: 2 unhandled skill-gap reports wait for a scribe;/
    );
  });

  it("dropping retires only a listed orphan report to its scope's .consumed/scribe, and skips any other path", () => {
    initRepo();
    const gap = chan("task-777", "scribe", "gap-a.md");
    const note = chan("task-777", "scribe", "note.md");
    put(gap, GAP_BLOCK);
    put(note, PLAIN);
    const dropped = dropGapReports(proj, [gap, note]);
    // The return is the lane path the report was retired from; the report itself moved to .consumed.
    expect(dropped).toEqual([gap]);
    expect(exists(gap)).toBe(false);
    expect(exists(chan("task-777", ".consumed", "scribe", "gap-a.md"))).toBe(true);
    expect(exists(note)).toBe(true);
    expect(gapReportNotice(proj, "/abs/maestro-task-status.cjs")).toBeNull();
  });
});

function read(p: string): string {
  return fs.readFileSync(p, "utf8");
}
