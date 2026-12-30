// `074` through the REAL installed CLI and hook: a session that claims a task while ANOTHER live
// session holds a claim works in a sibling git worktree. Real git repos under os.tmpdir(), the
// installed maestro-task-status.cjs / maestro-inject-agent-context.cjs spawned with HOME pinned and
// CLAUDE_CODE_SESSION_ID always set or deleted (never inherited) — see test-maestro's
// references/hook-script-tests.md. Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { sessionPathsFor, readWorktreePointer } from "../../src/core/session-paths.js";
import { sweepStaleSessions } from "../../src/core/session-sweep.js";
import { listTasks, tasksDirFor, setTaskEpic } from "../../src/core/tasks.js";
import {
  mainCheckoutRoot,
  isLinkedWorktree,
  taskNumber,
  worktreeBranchFor,
  worktreePathFor,
  freeformBranchFor,
  freeformWorktreePathFor,
  isFreeformBranch,
} from "../../src/core/worktree.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

const SESSION_A = "sess-aaa-111";
const SESSION_B = "sess-bbb-222";
const SESSION_C = "sess-ccc-333";
const SESSION_D = "sess-ddd-444";

let tmp: string;
let REPORTS_DB: string;
let PROJECT_TAGS_DB: string;
let HANDOFFS_DB: string;

beforeEach(() => {
  // realpath: git reports resolved paths, and os.tmpdir() may be a symlink on some hosts.
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-074-")));
  REPORTS_DB = path.join(tmp, "report-defaults.sqlite");
  PROJECT_TAGS_DB = path.join(tmp, "project-tags.sqlite");
  HANDOFFS_DB = path.join(tmp, "handoff-defaults.sqlite");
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

/** A committed repo with the Maestro install committed (so it travels into a worktree) and a tasks dir. */
async function installed(name = "repo"): Promise<string> {
  return fromTemplate("installed", path.join(tmp, name), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(root, PLUGIN_ROOT, REPORTS_DB, PROJECT_TAGS_DB, HANDOFFS_DB);
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    writeTask(root, "001-a.md", "A");
    writeTask(root, "002-b.md", "B");
    writeTask(root, "003-c.md", "C");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"); // `182`: the default branch comes only from origin/HEAD
  });
}

function hookEnv(projectDir: string, sessionId: string | null): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: projectDir,
    HOME: tmp,
    // `merge` creates a merge commit; HOME is pinned, so give git an identity.
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  delete env.MAESTRO_WORKER_RUNTIME; // a test run inside a worker container must not change host cases
  if (sessionId === null) delete env.CLAUDE_CODE_SESSION_ID;
  else env.CLAUDE_CODE_SESSION_ID = sessionId;
  return env;
}

/** Run the installed CLI out of `dir` (a main checkout or a worktree). */
function cli(dir: string, args: string[], sessionId: string | null, extra: Record<string, string> = {}) {
  const res = runScript([path.join(dir, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    encoding: "utf8",
    env: { ...hookEnv(dir, sessionId), ...extra },
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const tasksDir = (root: string) => path.join(root, ".claude", "maestro-tasks");
const claimPath = (root: string, f: string) => path.join(tasksDir(root), "claims", `${f}.json`);
const sessionDir = (root: string, id: string) => path.join(root, ".claude", "maestro_sessions", id);

function writeTask(root: string, filename: string, title: string) {
  fs.mkdirSync(tasksDir(root), { recursive: true });
  fs.writeFileSync(path.join(tasksDir(root), filename), `# ${title}\n\n## Blocked by\n\nNone\n`);
}

function makeLiveSession(root: string, id: string) {
  fs.mkdirSync(sessionDir(root, id), { recursive: true });
  fs.writeFileSync(path.join(sessionDir(root, id), "log.jsonl"), '{"kind":"tool_call"}\n');
}

/** Session A is live and holds 001; B (a second session) is live. Returns the repo. */
async function twoSessions(): Promise<string> {
  const root = await installed();
  makeLiveSession(root, SESSION_A);
  makeLiveSession(root, SESSION_B);
  expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
  return root;
}

const freeformBranch = (id: string) => freeformBranchFor(id)!;
const freeformWtPath = (root: string, id: string) => freeformWorktreePathFor(root, id)!;
const wtPathFor = (root: string, n: string) => path.join(path.dirname(root), `${path.basename(root)}-task-${n}`);

describe("worktree naming and root resolution (pure)", () => {
  it("derives task-NNN branch and a sibling path, null without a number", () => {
    expect(taskNumber("074-foo.md")).toBe("074");
    expect(worktreeBranchFor("074-foo.md")).toBe("task-074");
    expect(worktreePathFor("/x/repo", "074-foo.md")).toBe("/x/repo-task-074");
    expect(worktreeBranchFor("notes.md")).toBeNull();
    expect(worktreePathFor("/x/repo", "notes.md")).toBeNull();
  });

  it("derives a freeform branch and sibling path from a short session id (103)", () => {
    expect(freeformBranchFor("1A2b3c4d-9999-aaaa")).toBe("freeform-1a2b3c4d");
    expect(freeformWorktreePathFor("/x/repo", "1a2b3c4d-9999")).toBe("/x/repo-freeform-1a2b3c4d");
    expect(freeformBranchFor("---")).toBeNull();
    expect(freeformWorktreePathFor("/x/repo", "---")).toBeNull();
    expect(isFreeformBranch("freeform-1a2b3c4d")).toBe(true);
    expect(isFreeformBranch("task-001")).toBe(false);
    expect(isFreeformBranch("001-a.md")).toBe(false);
  });

  it("mainCheckoutRoot returns the dir for a main checkout / non-git dir, the main for a linked worktree", async () => {
    const root = await installed();
    const plain = path.join(tmp, "plain");
    fs.mkdirSync(plain);
    expect(mainCheckoutRoot(root)).toBe(root);
    expect(mainCheckoutRoot(plain)).toBe(plain);
    const wt = wtPathFor(root, "009");
    git(root, "worktree", "add", "-q", "-b", "task-009", wt);
    expect(mainCheckoutRoot(wt)).toBe(root);
    expect(isLinkedWorktree(wt)).toBe(true);
    expect(isLinkedWorktree(root)).toBe(false);
  });
});

describe("maestro-task-status.cjs worktree (074)", () => {
  it("solo session: its own worktree is created on the task branch, with its session state moved there (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).code).toBe(0);

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);

    const wt = wtPathFor(root, "001");
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("works in its own worktree");
    expect(run.stdout).not.toContain("no worktree needed");
    expect(run.stdout).toContain(wt);
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-001");
    expect(fs.existsSync(path.join(wt, ".claude", "maestro.json"))).toBe(true);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({ path: wt, branch: "task-001" });
  });

  it("a dead foreign claim does not block: the session still gets its own worktree (426)", async () => {
    const root = await twoSessions();
    const stale = new Date(Date.now() - 20 * 60 * 1000);
    fs.utimesSync(path.join(sessionDir(root, SESSION_A), "log.jsonl"), stale, stale);
    expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");

    const run = cli(root, ["worktree", "002-b.md"], SESSION_B);

    expect(run.stdout).toContain("works in its own worktree");
    expect(run.stdout).not.toContain("REFUSED");
    expect(fs.existsSync(wtPathFor(root, "002"))).toBe(true);
  });

  it("live foreign claim: creates sibling worktree on task-NNN with the install and its own state", async () => {
    const root = await twoSessions();
    expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");

    const run = cli(root, ["worktree", "002-b.md"], SESSION_B);

    const wt = wtPathFor(root, "002");
    expect(run.code).toBe(0);
    expect(run.stdout).toContain(wt);
    expect(run.stdout).toContain("task-002");
    expect(path.dirname(wt)).toBe(path.dirname(root)); // sibling
    expect(fs.statSync(wt).isDirectory()).toBe(true);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-002");
    expect(fs.existsSync(path.join(wt, ".claude", "scripts", "maestro-task-status.cjs"))).toBe(true);
    expect(fs.existsSync(path.join(wt, ".claude", "maestro.json"))).toBe(true);
    // The session's state moved into the worktree; main keeps only the pointer.
    expect(fs.existsSync(path.join(sessionDir(wt, SESSION_B), "session.json"))).toBe(true);
    expect(fs.readdirSync(sessionDir(root, SESSION_B))).toEqual(["worktree.json"]);
    const ptr = readWorktreePointer(path.join(root, ".claude"), SESSION_B);
    expect(ptr).toMatchObject({ path: wt, branch: "task-002", main_root: root, task: "002-b.md" });
    expect(sessionPathsFor(path.join(root, ".claude"), SESSION_B)!.dir).toBe(sessionDir(wt, SESSION_B));
    // Session A (no worktree) is unaffected.
    expect(sessionPathsFor(path.join(root, ".claude"), SESSION_A)!.dir).toBe(sessionDir(root, SESSION_A));
  });

  it("is idempotent: a second call reports the existing worktree and creates nothing new", async () => {
    const root = await twoSessions();
    cli(root, ["claim", "002-b.md"], SESSION_B);
    cli(root, ["worktree", "002-b.md"], SESSION_B);

    const again = cli(root, ["worktree", "002-b.md"], SESSION_B);

    expect(again.code).toBe(0);
    expect(again.stdout).toContain("already works in worktree");
  });

  it("edits in the worktree do not appear in the main checkout's working tree", async () => {
    const root = await twoSessions();
    cli(root, ["claim", "002-b.md"], SESSION_B);
    cli(root, ["worktree", "002-b.md"], SESSION_B);
    const wt = wtPathFor(root, "002");

    fs.writeFileSync(path.join(wt, "app.txt"), "changed in worktree\n");
    fs.writeFileSync(path.join(wt, "new.txt"), "new\n");

    expect(fs.readFileSync(path.join(root, "app.txt"), "utf8")).toBe("main\n");
    expect(fs.existsSync(path.join(root, "new.txt"))).toBe(false);
    expect(git(root, "status", "--porcelain")).not.toContain("app.txt");
  });

  it("queue and claims resolve to main from the worktree; close from the worktree marks main's status.json", async () => {
    const root = await twoSessions();
    cli(root, ["sync"], SESSION_A);
    cli(root, ["claim", "002-b.md"], SESSION_B);
    cli(root, ["worktree", "002-b.md"], SESSION_B);
    const wt = wtPathFor(root, "002");

    // Pure resolvers
    expect(tasksDirFor(wt)).toBe(tasksDir(root));
    expect(listTasks(wt).map((t) => t.filename)).toEqual(listTasks(root).map((t) => t.filename));

    // A claim made from inside the worktree lands in main's claims dir.
    const claimFromWt = cli(wt, ["claim", "003-c.md"], SESSION_B);
    expect(claimFromWt.stdout).toContain("claimed");
    expect(fs.existsSync(claimPath(root, "003-c.md"))).toBe(true);
    expect(fs.existsSync(path.join(tasksDir(wt), "claims", "003-c.md.json"))).toBe(false);
    // ...and session A, in main, sees it as already claimed.
    expect(cli(root, ["claim", "003-c.md"], SESSION_A).stdout).toContain("already claimed");

    // done from the worktree writes MAIN's status.json
    const done = cli(wt, ["done", "002-b.md"], SESSION_B);
    expect(done.code).toBe(0);
    const status = JSON.parse(fs.readFileSync(path.join(tasksDir(root), "status.json"), "utf8"));
    expect(status["002-b.md"].status).toBe("done");
    expect(fs.existsSync(claimPath(root, "002-b.md"))).toBe(false);
    expect(fs.existsSync(path.join(tasksDir(wt), "status.json"))).toBe(false);
    expect(listTasks(root).find((t) => t.filename === "002-b.md")!.status).toBe("done");
  });

  it("on done, the worktree and branch remain", async () => {
    const root = await twoSessions();
    cli(root, ["claim", "002-b.md"], SESSION_B);
    cli(root, ["worktree", "002-b.md"], SESSION_B);
    const wt = wtPathFor(root, "002");
    fs.writeFileSync(path.join(wt, "work.txt"), "w\n");

    expect(cli(wt, ["done", "002-b.md"], SESSION_B).code).toBe(0);

    expect(fs.existsSync(path.join(wt, "work.txt"))).toBe(true);
    expect(git(root, "branch", "--list", "task-002")).toContain("task-002");
    expect(git(root, "worktree", "list")).toContain(wt);
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "worktree.json"))).toBe(true);
  });

  it("dead session's worktree is not removed, and does not confuse or block a later session", async () => {
    const root = await twoSessions();
    cli(root, ["claim", "002-b.md"], SESSION_B);
    cli(root, ["worktree", "002-b.md"], SESSION_B);
    const wt = wtPathFor(root, "002");
    fs.writeFileSync(path.join(wt, "work.txt"), "w\n");
    fs.writeFileSync(path.join(sessionDir(wt, SESSION_B), "log.jsonl"), "{}\n");

    // Both A and B die: stale logs (B's log lives in the worktree, reached via the pointer).
    const stale = new Date(Date.now() - 20 * 60 * 1000);
    fs.utimesSync(path.join(sessionDir(root, SESSION_A), "log.jsonl"), stale, stale);
    fs.utimesSync(path.join(sessionDir(wt, SESSION_B), "log.jsonl"), stale, stale);

    makeLiveSession(root, SESSION_C);
    const claim = cli(root, ["claim", "003-c.md"], SESSION_C);
    const run = cli(root, ["worktree", "003-c.md"], SESSION_C);

    expect(claim.stdout).toContain("claimed");
    expect(run.stdout).toContain("works in its own worktree"); // dead claims are not "live foreign"
    expect(fs.existsSync(wtPathFor(root, "003"))).toBe(true);
    // The dead session's claim was reaped when C looked; its worktree is untouched.
    expect(fs.existsSync(path.join(wt, "work.txt"))).toBe(true);
    expect(git(root, "branch", "--list", "task-002")).toContain("task-002");
    // Re-claiming the dead session's task works (reaped, not blocking).
    expect(cli(root, ["claim", "002-b.md"], SESSION_C).stdout).toContain("claimed");
  });

  it("sweeping a worktree session idle past 7 days removes its state but never the worktree or branch", async () => {
    const root = await twoSessions();
    cli(root, ["claim", "002-b.md"], SESSION_B);
    cli(root, ["worktree", "002-b.md"], SESSION_B);
    const wt = wtPathFor(root, "002");
    const old = new Date(Date.now() - 8 * 24 * 3600 * 1000);
    for (const d of [sessionDir(wt, SESSION_B), sessionDir(root, SESSION_B)]) {
      for (const f of fs.readdirSync(d)) fs.utimesSync(path.join(d, f), old, old);
      fs.utimesSync(d, old, old);
    }

    const res = sweepStaleSessions([root], { env: {} });

    expect(res.removed.map((r) => r.sessionId)).toContain(SESSION_B);
    expect(fs.existsSync(sessionDir(root, SESSION_B))).toBe(false);
    expect(fs.existsSync(sessionDir(wt, SESSION_B))).toBe(false);
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(root, "branch", "--list", "task-002")).toContain("task-002");
  });

  it("existing worktree path: clear message, nothing overwritten, exit 0", async () => {
    const root = await twoSessions();
    cli(root, ["claim", "002-b.md"], SESSION_B);
    const wt = wtPathFor(root, "002");
    fs.mkdirSync(wt);
    fs.writeFileSync(path.join(wt, "keep.txt"), "keep\n");

    const run = cli(root, ["worktree", "002-b.md"], SESSION_B);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("already exists");
    expect(run.stdout).toContain(wt);
    expect(run.stdout).toContain("NOT reused");
    expect(fs.readFileSync(path.join(wt, "keep.txt"), "utf8")).toBe("keep\n");
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "worktree.json"))).toBe(false);
  });

  it("existing branch: clear message naming the branch, no worktree created", async () => {
    const root = await twoSessions();
    cli(root, ["claim", "002-b.md"], SESSION_B);
    git(root, "branch", "task-002");

    const run = cli(root, ["worktree", "002-b.md"], SESSION_B);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("branch task-002");
    expect(run.stdout).toContain("already exists");
    expect(fs.existsSync(wtPathFor(root, "002"))).toBe(false);
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "worktree.json"))).toBe(false);
  });

  it("argument and session-id errors are explicit nonzero exits, not crashes", async () => {
    const root = await twoSessions();
    const noArg = cli(root, ["worktree"], SESSION_B);
    expect(noArg.code).not.toBe(0);
    expect(noArg.stderr).toContain("needs a task filename");
    const noId = cli(root, ["worktree", "002-b.md"], null);
    expect(noId.code).not.toBe(0);
    expect(noId.stderr).toContain("no resolvable session id");
  });

  it("a task filename with no number gets a message, not a worktree", async () => {
    const root = await twoSessions();
    writeTask(root, "notes.md", "N");
    makeLiveSession(root, SESSION_B);

    const run = cli(root, ["worktree", "notes.md"], SESSION_B);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("no task number");
  });

  it("per-session gitignored state is separate: worktree session.json differs from main's other sessions", async () => {
    const root = await twoSessions();
    fs.writeFileSync(path.join(sessionDir(root, SESSION_A), "session.json"), JSON.stringify({ marker: "A" }));
    fs.writeFileSync(path.join(sessionDir(root, SESSION_B), "session.json"), JSON.stringify({ marker: "B" }));
    cli(root, ["claim", "002-b.md"], SESSION_B);
    cli(root, ["worktree", "002-b.md"], SESSION_B);
    const wt = wtPathFor(root, "002");

    const mainA = JSON.parse(fs.readFileSync(path.join(sessionDir(root, SESSION_A), "session.json"), "utf8"));
    const wtB = JSON.parse(fs.readFileSync(path.join(sessionDir(wt, SESSION_B), "session.json"), "utf8"));
    expect(mainA).toEqual({ marker: "A" });
    expect(wtB.marker).toBe("B"); // carried over, then diverges
    expect(wtB.worktree).toMatchObject({ path: wt, branch: "task-002", main_root: root });
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "session.json"))).toBe(false);
    expect(fs.existsSync(path.join(sessionDir(wt, SESSION_A)))).toBe(false);
    // The worktree's state is gitignored there too, so it never shows up as a change to merge.
    expect(git(wt, "status", "--porcelain")).not.toContain("maestro_sessions");
    expect(git(root, "status", "--porcelain")).not.toContain("maestro_sessions");
  });
});

// `098`: a freeform /maestro run (a workflow recorded, no active_task, no claim) is visible to the
// same live-session check a task session uses, and never becomes a task.
function makeFreeformSession(root: string, id: string) {
  makeLiveSession(root, id);
  fs.writeFileSync(path.join(sessionDir(root, id), "session.json"), JSON.stringify({ workflow: "feature" }));
}

describe("freeform /maestro session presence (098)", () => {
  it("freeform first: a task session's `worktree` gets a worktree, not 'no worktree needed'", async () => {
    const root = await installed();
    makeFreeformSession(root, SESSION_A);
    makeLiveSession(root, SESSION_B);
    expect(cli(root, ["claim", "001-a.md"], SESSION_B).stdout).toContain("claimed");

    const run = cli(root, ["worktree", "001-a.md"], SESSION_B);

    const wt = wtPathFor(root, "001");
    expect(run.code).toBe(0);
    expect(run.stdout).not.toContain("no worktree needed");
    expect(run.stdout).toContain(wt);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-001");
  });

  it("freeform after a task: `freeform-check` gives the second (freeform) session its own worktree", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
    makeFreeformSession(root, SESSION_B);

    const run = cli(root, ["freeform-check"], SESSION_B);

    const wt = freeformWtPath(root, SESSION_B);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain(SESSION_A);
    expect(run.stdout).toContain(wt);
    expect(run.stdout).toContain(freeformBranch(SESSION_B));
    expect(run.stdout).not.toContain("no worktree needed");
    expect(path.dirname(wt)).toBe(path.dirname(root)); // sibling
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe(freeformBranch(SESSION_B));
    expect(fs.existsSync(path.join(wt, ".claude", "maestro.json"))).toBe(true);
    // State moved into the worktree, a pointer stays in main; the first session never moves.
    expect(JSON.parse(fs.readFileSync(path.join(sessionDir(wt, SESSION_B), "session.json"), "utf8")).workflow).toBe(
      "feature"
    );
    expect(fs.readdirSync(sessionDir(root, SESSION_B))).toEqual(["worktree.json"]);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_B)).toMatchObject({
      path: wt,
      branch: freeformBranch(SESSION_B),
      main_root: root,
    });
    expect(sessionPathsFor(path.join(root, ".claude"), SESSION_A)!.dir).toBe(sessionDir(root, SESSION_A));
    expect(fs.existsSync(wtPathFor(root, "001"))).toBe(false);
    // Idempotent.
    expect(cli(root, ["freeform-check"], SESSION_B).stdout).toContain("already works in worktree");
  });

  it("freeform after freeform: each gets its own worktree; the first is left as it is (426)", async () => {
    const root = await installed();
    fs.mkdirSync(path.join(tasksDir(root), "claims"), { recursive: true });
    makeFreeformSession(root, SESSION_A);
    expect(cli(root, ["freeform-check"], SESSION_A).stdout).toContain("works in its own worktree");
    makeFreeformSession(root, SESSION_B);

    const run = cli(root, ["freeform-check"], SESSION_B);

    const wt = freeformWtPath(root, SESSION_B);
    expect(run.stdout).toContain(SESSION_A);
    expect(run.stdout).toContain(wt);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe(freeformBranch(SESSION_B));
    expect(fs.existsSync(freeformWtPath(root, SESSION_A))).toBe(true);
    expect(git(freeformWtPath(root, SESSION_A), "rev-parse", "--abbrev-ref", "HEAD")).toBe(freeformBranch(SESSION_A));
  });

  // liveForeignClaim must still reach liveFreeformSession when claims/ does not exist yet.
  it("two freeform sessions see each other even before any task was ever claimed (no claims/ dir)", async () => {
    const root = await installed();
    makeFreeformSession(root, SESSION_A);
    makeFreeformSession(root, SESSION_B);
    expect(fs.existsSync(path.join(tasksDir(root), "claims"))).toBe(false);

    expect(cli(root, ["freeform-check"], SESSION_B).stdout).toContain(SESSION_A);
    expect(fs.existsSync(freeformWtPath(root, SESSION_B))).toBe(true);
  });

  it("alone: freeform-check creates the freeform worktree and binds the session (426)", async () => {
    const root = await installed();
    makeFreeformSession(root, SESSION_A);
    const run = cli(root, ["freeform-check"], SESSION_A);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("works in its own worktree");
    expect(run.stdout).not.toContain("no worktree needed");
    expect(fs.existsSync(freeformWtPath(root, SESSION_A))).toBe(true);
    expect(git(root, "branch", "--list", freeformBranch(SESSION_A))).toContain(freeformBranch(SESSION_A));
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({ freeform: true });
  });

  it("an existing freeform worktree path or branch is reported, never reused or overwritten", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    makeFreeformSession(root, SESSION_B);
    git(root, "branch", freeformBranch(SESSION_B));

    const run = cli(root, ["freeform-check"], SESSION_B);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("already exists");
    expect(run.stdout).toContain("NOT reused");
    expect(fs.existsSync(freeformWtPath(root, SESSION_B))).toBe(false);
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "worktree.json"))).toBe(false);
  });

  it("a session that records a workflow AND an active_task is not a freeform session", async () => {
    const root = await installed();
    fs.mkdirSync(path.join(tasksDir(root), "claims"), { recursive: true });
    makeLiveSession(root, SESSION_A);
    fs.writeFileSync(
      path.join(sessionDir(root, SESSION_A), "session.json"),
      JSON.stringify({ workflow: "feature", active_task: "001-a.md" })
    );
    makeLiveSession(root, SESSION_B);
    const run = cli(root, ["freeform-check"], SESSION_B);
    expect(run.stdout).not.toContain(SESSION_A);
    expect(run.stdout).toContain("works in its own worktree");
  });

  it("stale presence is ignored: an idle log (20 min) or a removed session dir", async () => {
    const root = await installed();
    makeFreeformSession(root, SESSION_A);
    makeLiveSession(root, SESSION_B);
    const stale = new Date(Date.now() - 20 * 60 * 1000);
    fs.utimesSync(path.join(sessionDir(root, SESSION_A), "log.jsonl"), stale, stale);

    expect(cli(root, ["freeform-check"], SESSION_B).stdout).not.toContain(SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_B);
    expect(cli(root, ["worktree", "001-a.md"], SESSION_B).stdout).toContain("works in its own worktree");
    expect(fs.existsSync(wtPathFor(root, "001"))).toBe(true);
  });

  it("a removed session dir (SessionEnd) clears the presence", async () => {
    const root = await installed();
    makeFreeformSession(root, SESSION_C);
    makeFreeformSession(root, SESSION_D);
    fs.rmSync(sessionDir(root, SESSION_C), { recursive: true, force: true });
    expect(cli(root, ["freeform-check"], SESSION_D).stdout).not.toContain(SESSION_C);
    expect(fs.existsSync(freeformWtPath(root, SESSION_D))).toBe(true);
  });

  it("never appears in claims/, status.json, the task list, or maestro-epic show", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["sync"], SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    makeFreeformSession(root, SESSION_B);
    cli(root, ["freeform-check"], SESSION_B);
    const branch = freeformBranch(SESSION_B);
    expect(fs.existsSync(freeformWtPath(root, SESSION_B))).toBe(true);

    const claims = fs.readdirSync(path.join(tasksDir(root), "claims")).filter((f) => f !== ".gitignore");
    expect(claims).toEqual(["001-a.md.json"]);
    const claimBody = fs.readFileSync(claimPath(root, "001-a.md"), "utf8");
    expect(claimBody).toContain(SESSION_A);
    expect(claimBody).not.toContain(SESSION_B);
    cli(root, ["sync"], SESSION_A);
    const statusText = fs.readFileSync(path.join(tasksDir(root), "status.json"), "utf8");
    expect(statusText).not.toContain(SESSION_B);
    expect(statusText).not.toContain(branch);
    expect(Object.keys(JSON.parse(statusText)).every((k) => /^\d{3}-/.test(k))).toBe(true);
    expect(listTasks(root).map((t) => t.filename)).toEqual(["001-a.md", "002-b.md", "003-c.md"]);

    const epicScript = path.join(root, ".claude", "scripts", "maestro-epic.cjs");
    const epic = (...args: string[]) =>
      runScript([epicScript, ...args], { encoding: "utf8", env: hookEnv(root, SESSION_A) });
    expect(epic("create", "demo").status).toBe(0);
    expect(epic("link", "demo", "001-a.md").status).toBe(0);
    const show = epic("show", "demo", "--json");
    expect(show.status).toBe(0);
    expect(show.stdout).not.toContain(SESSION_B);
    expect(show.stdout).not.toContain(branch);
    expect(show.stdout).toContain("001-a.md");
  });
});

describe("merging a freeform worktree (103)", () => {
  /** A task session A is live; freeform session B got a worktree. Returns repo + worktree. */
  async function freeformWorktree() {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    makeFreeformSession(root, SESSION_B);
    cli(root, ["freeform-check"], SESSION_B);
    return { root, wt: freeformWtPath(root, SESSION_B), branch: freeformBranch(SESSION_B) };
  }

  it("merges through the same command, removes the worktree and branch, drops the pointer", async () => {
    const { root, wt, branch } = await freeformWorktree();
    fs.writeFileSync(path.join(wt, "feature.txt"), "freeform work\n");
    git(wt, "add", "feature.txt");
    git(wt, "commit", "-q", "-m", "freeform work");

    const run = cli(root, ["merge", branch], SESSION_A);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain(`merged ${branch} into main`);
    expect(fs.readFileSync(path.join(root, "feature.txt"), "utf8")).toBe("freeform work\n");
    expect(fs.existsSync(wt)).toBe(false);
    expect(git(root, "branch", "--list", branch)).toBe("");
    expect(git(root, "log", "-1", "--format=%s")).toContain(branch);
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "worktree.json"))).toBe(false);
    expect(git(root, "worktree", "list")).not.toContain(wt);
  });

  it("refuses, changing nothing, while the worktree has uncommitted changes", async () => {
    const { root, wt, branch } = await freeformWorktree();
    fs.writeFileSync(path.join(wt, "dirty.txt"), "x\n");

    const run = cli(root, ["merge", branch], SESSION_A);

    expect(run.code).not.toBe(0);
    expect(run.stdout).toContain("merge REFUSED");
    expect(run.stdout).toContain("uncommitted changes");
    expect(run.stdout).toContain("Freeform run");
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(root, "branch", "--list", branch)).toContain(branch);
    expect(fs.existsSync(path.join(root, "dirty.txt"))).toBe(false);
  });

  it("reports a conflict the same way: aborted, main unchanged, worktree and branch intact", async () => {
    const { root, wt, branch } = await freeformWorktree();
    fs.writeFileSync(path.join(wt, "app.txt"), "from freeform\n");
    git(wt, "add", "app.txt");
    git(wt, "commit", "-q", "-m", "wt change");
    fs.writeFileSync(path.join(root, "app.txt"), "from main\n");
    git(root, "add", "app.txt");
    git(root, "commit", "-q", "-m", "main change");

    const run = cli(root, ["merge", branch], SESSION_A);

    expect(run.code).not.toBe(0);
    expect(run.stdout).toContain("merge CONFLICT");
    expect(run.stdout).toContain("app.txt");
    expect(fs.readFileSync(path.join(root, "app.txt"), "utf8")).toBe("from main\n");
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(root, "branch", "--list", branch)).toContain(branch);
  });

  it("refuses a freeform branch that has no worktree", async () => {
    const root = await installed();

    const run = cli(root, ["merge", "freeform-deadbeef"], SESSION_A);

    expect(run.code).not.toBe(0);
    expect(run.stdout).toContain("merge REFUSED");
    expect(run.stdout).toContain("does not exist");
  });
});

describe("agent context injection in a worktree session (074)", () => {
  it("tells subagents the worktree path and branch; a non-worktree session gets no such block", async () => {
    const root = await twoSessions();
    cli(root, ["claim", "002-b.md"], SESSION_B);
    cli(root, ["worktree", "002-b.md"], SESSION_B);
    const wt = wtPathFor(root, "002");
    const script = path.join(root, ".claude", "scripts", "maestro-inject-agent-context.cjs");

    const spawnHook = (sessionId: string) =>
      runScript([script], {
        encoding: "utf8",
        env: hookEnv(root, sessionId),
        input: JSON.stringify({
          hook_event_name: "SubagentStart",
          session_id: sessionId,
          agent_type: "backend",
          agent_id: "agent-1",
          cwd: root,
        }),
      });

    const inWt = spawnHook(SESSION_B);
    const solo = spawnHook(SESSION_A);

    expect(inWt.status).toBe(0);
    expect(inWt.stdout).toContain("Git worktree");
    expect(inWt.stdout).toContain(wt);
    expect(inWt.stdout).toContain("task-002");
    // `291`: the note says the worktree is its own, never that it is isolated from the main checkout.
    expect(inWt.stdout).not.toMatch(/isolated/i);
    expect(solo.status).toBe(0);
    expect(solo.stdout).not.toContain("Git worktree");

    // `426`: the note for a session in the main checkout keeps its items, drops the stamping line for a
    // non-scribe agent, and is at most half the old note's size (1406 characters at this repo's paths).
    expect(inWt.stdout).toContain("Your shell starts in the main checkout");
    expect(inWt.stdout).toContain("Your channel folder is");
    expect(inWt.stdout).not.toContain("--root");
    expect(inWt.stdout).not.toContain("skill-stamping");
    const note = inWt.stdout.slice(
      inWt.stdout.indexOf("Git worktree:"),
      inWt.stdout.indexOf("Do not merge, push, or remove the worktree or branch.") + 60
    );
    expect(note.length).toBeLessThanOrEqual(703);
    const scribe = runScript([script], {
      encoding: "utf8",
      env: hookEnv(root, SESSION_B),
      input: JSON.stringify({
        hook_event_name: "SubagentStart",
        session_id: SESSION_B,
        agent_type: "scribe",
        agent_id: "agent-2",
        cwd: root,
      }),
    });
    expect(scribe.stdout).toContain(`--root ${wt}`);
  });
});

describe("worktree for an epic task or a containerized worker, with no other session (184)", () => {
  function cliEnv(dir: string, sessionId: string, extra: Record<string, string>) {
    const res = runScript(
      [path.join(dir, ".claude", "scripts", "maestro-task-status.cjs"), ...extra.args!.split(" ")],
      {
        encoding: "utf8",
        env: { ...hookEnv(dir, sessionId), MAESTRO_WORKER_RUNTIME: extra.runtime ?? "" },
      }
    );
    return { code: res.status ?? -1, stdout: res.stdout ?? "" };
  }

  it("a task whose status.json entry has an epic gets a worktree even though no session holds a claim", async () => {
    const root = await installed();
    setTaskEpic(root, ["001-a.md"], "my-epic");
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).code).toBe(0);

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("belongs to epic my-epic");
    expect(run.stdout).not.toContain("no worktree needed");
    expect(fs.existsSync(wtPathFor(root, "001"))).toBe(true);
    expect(git(root, "branch", "--list", "task-001")).toContain("task-001");
  });

  it("a non-epic task alone gets its own worktree too: the rule no longer depends on the epic (426)", async () => {
    const root = await installed();
    setTaskEpic(root, ["001-a.md"], "my-epic");
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "002-b.md"], SESSION_A).code).toBe(0);

    const run = cli(root, ["worktree", "002-b.md"], SESSION_A);

    expect(run.stdout).toContain("works in its own worktree");
    expect(run.stdout).not.toContain("belongs to epic");
    expect(fs.existsSync(wtPathFor(root, "002"))).toBe(true);
  });

  it("any task run inside a worker container gets a worktree, with no claim by anyone else", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "002-b.md"], SESSION_A).code).toBe(0);

    const run = cliEnv(root, SESSION_A, { args: "worktree 002-b.md", runtime: "docker" });

    expect(run.stdout).toContain("containerized worker");
    expect(fs.existsSync(wtPathFor(root, "002"))).toBe(true);
  });

  it("a runtime other than docker does not force a worktree", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "002-b.md"], SESSION_A).code).toBe(0);
    const run = cliEnv(root, SESSION_A, { args: "worktree 002-b.md", runtime: "host" });
    expect(run.stdout).toContain("works in its own worktree");
    expect(run.stdout).not.toContain("containerized worker");
  });

  it("a freeform run in a container gets a freeform worktree alone; on a host it does not", async () => {
    const root = await installed();
    makeFreeformSession(root, SESSION_A);
    const hostRoot = await installed("repo-host");
    makeFreeformSession(hostRoot, SESSION_A);
    const host = cli(hostRoot, ["freeform-check"], SESSION_A);
    expect(host.stdout).toContain("works in its own worktree");
    expect(host.stdout).not.toContain("containerized worker");

    const run = cliEnv(root, SESSION_A, { args: "freeform-check", runtime: "docker" });

    expect(run.stdout).toContain("containerized worker");
    expect(fs.existsSync(freeformWtPath(root, SESSION_A))).toBe(true);
  });

  it("a malformed or missing status.json does not make a task an epic task: no epic line, a worktree is still made (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "002-b.md"], SESSION_A).code).toBe(0);
    const statusPath = path.join(tasksDir(root), "status.json");

    fs.writeFileSync(statusPath, "{ not json");
    const malformed = cli(root, ["worktree", "002-b.md"], SESSION_A);
    expect(malformed.code).toBe(0);
    expect(malformed.stdout).toContain("works in its own worktree");
    expect(malformed.stdout).not.toContain("belongs to epic");
    expect(fs.existsSync(wtPathFor(root, "002"))).toBe(true);

    // Second case on a fresh repo: a missing status.json.
    const root2 = await installed("repo2");
    makeLiveSession(root2, SESSION_A);
    expect(cli(root2, ["claim", "002-b.md"], SESSION_A).code).toBe(0);
    fs.rmSync(path.join(tasksDir(root2), "status.json"), { force: true });
    const missing = cli(root2, ["worktree", "002-b.md"], SESSION_A);
    expect(missing.code).toBe(0);
    expect(missing.stdout).toContain("works in its own worktree");
    expect(missing.stdout).not.toContain("belongs to epic");
    expect(fs.existsSync(wtPathFor(root2, "002"))).toBe(true);
  });

  it("a blank epic name is not an epic: no epic line, a worktree is still made (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "002-b.md"], SESSION_A).code).toBe(0);
    fs.writeFileSync(
      path.join(tasksDir(root), "status.json"),
      JSON.stringify({ "002-b.md": { status: "open", epic: "   " } }, null, 2)
    );

    const run = cli(root, ["worktree", "002-b.md"], SESSION_A);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("works in its own worktree");
    expect(run.stdout).not.toContain("belongs to epic");
    expect(fs.existsSync(wtPathFor(root, "002"))).toBe(true);
  });

  it("a containerized worker with another session's claim still gets its own worktree, and the message names that session", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    makeLiveSession(root, SESSION_B);
    expect(cli(root, ["claim", "002-b.md"], SESSION_B).code).toBe(0);

    const run = cliEnv(root, SESSION_A, { args: "worktree 002-b.md", runtime: "docker" });

    expect(run.code).toBe(0);
    expect(run.stdout).toContain(`another live session (${SESSION_B}) is active`);
    expect(run.stdout).not.toContain("containerized worker");
    expect(fs.existsSync(wtPathFor(root, "002"))).toBe(true);
  });
});

describe("a containerized worker's worktree on the launcher's mount point (186)", () => {
  const DOCKER = { MAESTRO_WORKER_RUNTIME: "docker" };

  /** A claimed task in a worker container; `prepare` puts something at the worktree path first. */
  async function claimed(prepare?: (wt: string, root: string) => void) {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "002-b.md"], SESSION_A, DOCKER).stdout).toContain("claimed");
    const wt = wtPathFor(root, "002");
    prepare?.(wt, root);
    return { root, wt };
  }

  const pointer = (root: string) => path.join(sessionDir(root, SESSION_A), "worktree.json");

  it("creates the worktree in the empty directory the mount produced, and the session moves into it", async () => {
    const { root, wt } = await claimed((p) => fs.mkdirSync(p));
    const inode = fs.statSync(wt).ino;

    const run = cli(root, ["worktree", "002-b.md"], SESSION_A, DOCKER);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("runs in its own worktree");
    expect(fs.statSync(wt).ino).toBe(inode); // a mount point cannot be replaced, only filled
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-002");
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({ path: wt, branch: "task-002" });
    expect(fs.existsSync(path.join(sessionDir(wt, SESSION_A), "session.json"))).toBe(true);
  });

  it("a host session still refuses an empty directory at the path", async () => {
    const root = await twoSessions();
    cli(root, ["claim", "002-b.md"], SESSION_B);
    const wt = wtPathFor(root, "002");
    fs.mkdirSync(wt);

    const run = cli(root, ["worktree", "002-b.md"], SESSION_B);

    expect(run.stdout).toContain("NOT reused");
    expect(fs.readdirSync(wt)).toEqual([]);
    expect(git(root, "branch", "--list", "task-002")).toBe("");
  });

  const occupied: [string, (wt: string, root: string) => void][] = [
    [
      "a directory with a hidden file",
      (wt) => {
        fs.mkdirSync(wt);
        fs.writeFileSync(path.join(wt, ".keep"), "");
      },
    ],
    ["a directory holding an empty directory", (wt) => fs.mkdirSync(path.join(wt, "sub"), { recursive: true })],
    ["a file", (wt) => fs.writeFileSync(wt, "x\n")],
    [
      "a symlink to an empty directory",
      (wt) => {
        fs.mkdirSync(`${wt}-target`);
        fs.symlinkSync(`${wt}-target`, wt);
      },
    ],
    ["an existing worktree", (wt, root) => void git(root, "worktree", "add", "-q", "-b", "other", wt)],
  ];

  it.each(occupied)("refuses %s", async (_label, prepare) => {
    const { root, wt } = await claimed(prepare);
    const before = fs.lstatSync(wt).ino;

    const run = cli(root, ["worktree", "002-b.md"], SESSION_A, DOCKER);

    expect(run.stdout).toContain("already exists");
    expect(run.stdout).toContain("NOT reused");
    expect(fs.lstatSync(wt).ino).toBe(before);
    expect(git(root, "branch", "--list", "task-002")).toBe("");
    expect(fs.existsSync(pointer(root))).toBe(false);
  });

  it("refuses an existing task branch even when the path is the empty mount point", async () => {
    const { root, wt } = await claimed((p, r) => {
      fs.mkdirSync(p);
      git(r, "branch", "task-002");
    });

    const run = cli(root, ["worktree", "002-b.md"], SESSION_A, DOCKER);

    expect(run.stdout).toContain("branch task-002 already exists");
    expect(fs.readdirSync(wt)).toEqual([]);
    expect(fs.existsSync(pointer(root))).toBe(false);
  });

  it("starting from origin/<default> records no upstream: .git/config is read-only in the container", async () => {
    const { root, wt } = await claimed((p, r) => {
      fs.mkdirSync(p);
      git(r, "remote", "add", "origin", r);
      git(r, "update-ref", "refs/remotes/origin/main", "HEAD");
      git(r, "switch", "-q", "-c", "side");
      git(r, "branch", "-q", "-D", "main");
    });
    const config = path.join(root, ".git", "config");
    const before = fs.readFileSync(config, "utf8");

    const run = cli(root, ["worktree", "002-b.md"], SESSION_A, DOCKER);

    expect(run.stdout).toContain("runs in its own worktree");
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-002");
    expect(fs.readFileSync(config, "utf8")).toBe(before);
  });
});

describe("every run's worktree: fallback, --session, adoption and notice (426)", () => {
  const wtOf = (root: string, n: string) => wtPathFor(root, n);
  const worktreeCount = (root: string) =>
    git(root, "worktree", "list", "--porcelain")
      .split("\n")
      .filter((l) => l.startsWith("worktree ")).length;
  const freshNoCommit = async (name: string) => {
    const root = await installed(name);
    fs.rmSync(path.join(root, ".git"), { recursive: true, force: true });
    git(root, "init", "-q", "-b", "main");
    makeLiveSession(root, SESSION_A);
    return root;
  };

  // Part 2: each case of the fallback, and the two that never fall back.
  it("no git repository: a lone task stays in the main checkout, with the reason (426)", async () => {
    const root = await installed("nogit");
    fs.rmSync(path.join(root, ".git"), { recursive: true, force: true });
    makeLiveSession(root, SESSION_A);
    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("works in the main checkout: the project is not a git repository");
    expect(fs.existsSync(wtOf(root, "001"))).toBe(false);
  });

  it("no commit yet: a lone task stays in the main checkout, with the reason (426)", async () => {
    const root = await freshNoCommit("nocommit");
    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("the repository has no commit yet");
    expect(fs.existsSync(wtOf(root, "001"))).toBe(false);
  });

  it("below the git top level: a lone task stays in the main checkout, with the reason (426)", async () => {
    const root = await installed("below");
    const sub = path.join(root, "pkg");
    fs.mkdirSync(sub, { recursive: true });
    fs.cpSync(path.join(root, ".claude"), path.join(sub, ".claude"), { recursive: true });
    makeLiveSession(sub, SESSION_A);
    const run = cli(sub, ["worktree", "001-a.md"], SESSION_A);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("the project sits below the git top level");
    expect(fs.existsSync(wtOf(root, "001"))).toBe(false);
  });

  it("origin/HEAD unset and no remote: a lone task stays in the main checkout, with the reason (426)", async () => {
    const root = await installed("nohead");
    git(root, "update-ref", "-d", "--no-deref", "refs/remotes/origin/HEAD");
    makeLiveSession(root, SESSION_A);
    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("origin/HEAD is unset and the repository has no remote");

    expect(fs.existsSync(wtOf(root, "001"))).toBe(false);
  });

  it("origin/HEAD unset with a remote: refused alone too, with the one-line fix (426)", async () => {
    const root = await installed("remote-nohead");
    git(root, "update-ref", "-d", "--no-deref", "refs/remotes/origin/HEAD");
    git(root, "remote", "add", "origin", root);
    makeLiveSession(root, SESSION_A);
    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    expect(run.stdout).not.toContain("works in its own worktree");
    expect(fs.existsSync(wtOf(root, "001"))).toBe(false);
    expect(run.stdout + run.stderr).toContain("origin/HEAD");
  });

  it("no task number: a lone task stays in the main checkout, with the reason (426)", async () => {
    const root = await installed("nonumber");
    writeTask(root, "notes.md", "Notes");
    makeLiveSession(root, SESSION_A);
    const run = cli(root, ["worktree", "notes.md"], SESSION_A);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("has no task number");
    expect(run.stdout).toContain("works in the main checkout");
  });

  it("an epic task never falls back to the main checkout: refused where a lone task would stay (426)", async () => {
    const root = await freshNoCommit("epic-nocommit");
    setTaskEpic(root, ["001-a.md"], "my-epic");
    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    expect(run.stdout).toContain("REFUSED");
    expect(run.stdout).toContain("belongs to epic my-epic");
    expect(run.stdout).not.toContain("works in the main checkout");
    expect(worktreeCount(root)).toBe(1);
  });

  it("a container worker never falls back to the main checkout: refused where a lone host run would stay (426)", async () => {
    const root = await freshNoCommit("docker-nocommit");
    const run = cli(root, ["worktree", "001-a.md"], SESSION_A, { MAESTRO_WORKER_RUNTIME: "docker" });
    expect(run.stdout).toContain("REFUSED");
    expect(run.stdout).toContain("containerized worker");
    expect(run.stdout).not.toContain("works in the main checkout");
    expect(worktreeCount(root)).toBe(1);
  });

  // Part 3: --session with the environment unset, and its refusals.
  it("--session binds the session with CLAUDE_CODE_SESSION_ID unset (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    const run = cli(root, ["worktree", "001-a.md", "--session", SESSION_A], null);
    const wt = wtOf(root, "001");
    expect(run.code, run.stderr).toBe(0);
    expect(run.stdout).toContain(wt);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({ path: wt, branch: "task-001" });
  });

  it("--session refusals (malformed, unknown, mismatched) exit 1, say nothing was changed, and create nothing (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    makeLiveSession(root, SESSION_B);
    const before = worktreeCount(root);
    const malformed = cli(root, ["worktree", "001-a.md", "--session", "bad id!"], null);
    const unknown = cli(root, ["worktree", "001-a.md", "--session", "sess-unknown-999"], null);
    const mismatch = cli(root, ["worktree", "001-a.md", "--session", SESSION_B], SESSION_A);
    for (const r of [malformed, unknown, mismatch]) {
      expect(r.code).toBe(1);
      expect(r.stdout + r.stderr).toContain("Nothing was changed");
    }
    expect(mismatch.stdout + mismatch.stderr).toContain(`is not this session (${SESSION_A})`);
    expect(worktreeCount(root)).toBe(before);
    expect(fs.existsSync(wtOf(root, "001"))).toBe(false);
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "worktree.json"))).toBe(false);
  });

  it("excluded worktree and freeform-check print the session id after the task file, only when the environment has one (426)", async () => {
    const root = await installed();
    const withEnv = cli(root, ["excluded", "worktree", "001-a.md"], SESSION_A).stdout;
    expect(withEnv).toContain(`worktree '001-a.md' --session '${SESSION_A}'`);
    const noEnv = cli(root, ["excluded", "worktree", "001-a.md"], null).stdout;
    expect(noEnv).not.toContain("--session");
    expect(cli(root, ["excluded", "freeform-check"], SESSION_B).stdout).toContain(
      `freeform-check --session '${SESSION_B}'`
    );
  });

  it("the printed line, run in the session's worktree with the environment unset, binds that session (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["worktree", "001-a.md"], SESSION_A).code).toBe(0);
    const wt = wtOf(root, "001");
    const again = cli(wt, ["worktree", "001-a.md", "--session", SESSION_A], null);
    expect(again.code, again.stdout + again.stderr).toBe(0);
    expect(again.stdout).toContain(wt);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({ path: wt });
  });

  // Part 4: a worktree the user made after a sandbox block is adopted by the rerun.
  it("the rerun adopts the user's worktree, copies .worktreeinclude files and excluded .claude folders, and overwrites nothing (426)", async () => {
    const root = await installed("adopt");
    fs.writeFileSync(path.join(root, ".worktreeinclude"), "local.env\n");
    fs.writeFileSync(path.join(root, "local.env"), "LOCAL=1\n");
    fs.mkdirSync(path.join(root, "pkg", ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, "pkg", ".claude", "cfg.json"), "{}\n");
    fs.appendFileSync(path.join(root, ".git", "info", "exclude"), "pkg/.claude/\n");
    makeLiveSession(root, SESSION_A);
    const wt = wtOf(root, "001");
    git(root, "worktree", "add", "-q", "-b", "task-001", wt);
    fs.writeFileSync(path.join(wt, "local.env"), "MINE\n");

    const run = cli(root, ["worktree", "001-a.md", "--session", SESSION_A], null);

    expect(run.code, run.stdout + run.stderr).toBe(0);
    expect(run.stdout).toContain(wt);
    expect(fs.readFileSync(path.join(wt, "local.env"), "utf8")).toBe("MINE\n");
    expect(fs.readFileSync(path.join(wt, "pkg", ".claude", "cfg.json"), "utf8")).toBe("{}\n");
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({ path: wt, branch: "task-001" });
  });

  it("the rerun adopts a freeform worktree made by the user on the session's own freeform branch (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    const wt = freeformWtPath(root, SESSION_A);
    git(root, "worktree", "add", "-q", "-b", freeformBranch(SESSION_A), wt);
    const run = cli(root, ["freeform-check", "--session", SESSION_A], null);
    expect(run.code, run.stdout + run.stderr).toBe(0);
    expect(run.stdout).toContain(wt);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({ path: wt, freeform: true });
  });

  it("a worktree held by a live session is refused for another session (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    makeLiveSession(root, SESSION_B);
    expect(cli(root, ["worktree", "001-a.md"], SESSION_A).code).toBe(0);
    const run = cli(root, ["worktree", "001-a.md"], SESSION_B);
    expect(run.stdout).toContain("held by a live session");
    expect(run.stdout).not.toContain("already has its registered worktree");
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_B), "worktree.json"))).toBe(false);
  });

  // Part 1: one session, several pieces of work.
  it("task A then task B in one session: each gets its own worktree and branch, A is left as it is (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["worktree", "001-a.md"], SESSION_A).code).toBe(0);
    const second = cli(root, ["worktree", "002-b.md"], SESSION_A);
    expect(second.code).toBe(0);
    expect(git(wtOf(root, "002"), "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-002");
    expect(git(wtOf(root, "001"), "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-001");
  });

  it("a freeform run then a task in one session: separate worktrees, both kept (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["freeform-check"], SESSION_A).code).toBe(0);
    expect(cli(root, ["worktree", "001-a.md"], SESSION_A).code).toBe(0);
    expect(fs.existsSync(freeformWtPath(root, SESSION_A))).toBe(true);
    expect(fs.existsSync(wtOf(root, "001"))).toBe(true);
  });

  it("a session started inside task A's worktree is refused for task B and told to open a new session (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["worktree", "001-a.md"], SESSION_A).code).toBe(0);
    const wt = wtOf(root, "001");
    const run = cli(wt, ["worktree", "002-b.md"], SESSION_A);
    expect(run.stdout).toContain("REFUSED");
    expect(run.stdout).toContain("open a new session in the main checkout");
    expect(fs.existsSync(wtOf(root, "002"))).toBe(false);
  });

  // Part 5: the notice for work left in the main checkout.
  it("the notice appears for uncommitted tracked changes and for a non-default branch, not for a clean checkout (426)", async () => {
    const clean = await installed("clean");
    makeLiveSession(clean, SESSION_A);
    expect(cli(clean, ["worktree", "001-a.md"], SESSION_A).stdout).not.toContain("NOTE:");

    const dirty = await installed("dirty");
    makeLiveSession(dirty, SESSION_A);
    fs.appendFileSync(path.join(dirty, "app.txt"), "edit\n");
    const dirtyRun = cli(dirty, ["worktree", "001-a.md"], SESSION_A);
    expect(dirtyRun.stdout).toContain("that work is not in the worktree");

    const branch = await installed("branch");
    makeLiveSession(branch, SESSION_A);
    git(branch, "switch", "-q", "-c", "side");
    expect(cli(branch, ["worktree", "001-a.md"], SESSION_A).stdout).toContain("that work is not in the worktree");
  });

  it("untracked Maestro state (.claude/channels) does not trigger the notice (426)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    fs.mkdirSync(path.join(root, ".claude", "channels", "task-x"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "channels", "task-x", "a.md"), "x\n");
    expect(cli(root, ["worktree", "001-a.md"], SESSION_A).stdout).not.toContain("NOTE:");
  });
});

describe("texts and sizes of the orchestrator and the agent note (426)", () => {
  it("the orchestrator templates do not grow: at most their size at HEAD (13900 and 14698 bytes)", () => {
    expect(fs.statSync(path.join(PLUGIN_ROOT, "templates", "maestro", "SKILL.md")).size).toBeLessThanOrEqual(13900);
    expect(
      fs.statSync(path.join(PLUGIN_ROOT, "..", "..", ".claude", "skills", "maestro", "SKILL.md")).size
    ).toBeLessThanOrEqual(14698);
  });

  it("no shipped text still says a lone session works in the main checkout, or uses the old reasons (426)", () => {
    // Files the backend's notHandled list leaves to @scribe (part 8) are skipped here, named in the handoff.
    const skipped = new Set([
      "plugins/maestro/skills/maestro-install/references/sandbox.md",
      ".claude/skills/task-queue/sub-concepts/task-claims.md",
    ]);
    const repo = path.resolve(PLUGIN_ROOT, "..", "..");
    const roots = [
      path.join(PLUGIN_ROOT, "skills"),
      path.join(PLUGIN_ROOT, "templates"),
      path.join(PLUGIN_ROOT, "scripts"),
      path.join(repo, ".claude", "skills"),
    ];
    const bad = /no worktree needed|no other live session|another Maestro session is working in the main checkout/;
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(p);
        else if (
          /\.(md|cjs|js)$/.test(ent.name) &&
          !skipped.has(path.relative(repo, p)) &&
          bad.test(fs.readFileSync(p, "utf8"))
        )
          hits.push(path.relative(repo, p));
      }
    };
    for (const r of roots) if (fs.existsSync(r)) walk(r);
    expect(hits).toEqual([]);
  });
});

describe("sub-folder projects and nested worktrees (426 round 2)", () => {
  async function subFolder(name: string) {
    const root = await installed(name);
    const sub = path.join(root, "pkg");
    fs.mkdirSync(sub, { recursive: true });
    fs.cpSync(path.join(root, ".claude"), path.join(sub, ".claude"), { recursive: true });
    return { root, sub };
  }

  it("freeform-check from a sub-folder project gets the below-top-level reason, not 'started inside' (426 round 2)", async () => {
    const { root, sub } = await subFolder("sub-ff");
    makeFreeformSession(sub, SESSION_A);
    const run = cli(sub, ["freeform-check"], SESSION_A);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("the project sits below the git top level");
    expect(run.stdout).not.toContain("started inside");
    expect(run.stdout).not.toContain("REFUSED");
    expect(git(root, "branch", "--list", "freeform-*")).toBe("");
  });

  it("a sub-folder project with a live foreign claim is refused with the below-top-level reason (426 round 2)", async () => {
    const { root, sub } = await subFolder("sub-foreign");
    makeLiveSession(sub, SESSION_A);
    makeLiveSession(sub, SESSION_B);
    expect(cli(sub, ["claim", "001-a.md"], SESSION_B).stdout).toContain("claimed");
    const run = cli(sub, ["worktree", "002-b.md"], SESSION_A);
    expect(run.stdout).toContain("REFUSED");
    expect(run.stdout).toContain("the project sits below the git top level");
    expect(run.stdout).not.toContain("started inside");
    expect(git(root, "branch", "--list", "task-002")).toBe("");
  });

  it("--session from a sub-folder with the environment unset refuses a folder that exists only at the repo top (426 round 2)", async () => {
    const { root, sub } = await subFolder("sub-session");
    makeLiveSession(root, SESSION_A);
    const run = cli(sub, ["worktree", "001-a.md", "--session", SESSION_A], null);
    expect(run.code).toBe(1);
    expect(run.stdout + run.stderr).toContain("Nothing was changed");
    expect(fs.existsSync(path.join(sub, "..", "pkg-task-001"))).toBe(false);
  });

  it("a linked worktree nested inside the main folder is still recognised as this session's worktree (426 round 2)", async () => {
    const root = await installed("nested");
    makeLiveSession(root, SESSION_A);
    const nested = path.join(root, "nest-009");
    git(root, "worktree", "add", "-q", "-b", "task-009", nested);
    fs.mkdirSync(path.join(nested, ".claude", "maestro_sessions", SESSION_A), { recursive: true });
    const run = cli(nested, ["worktree", "002-b.md"], SESSION_A);
    expect(run.stdout).toContain("REFUSED");
    expect(run.stdout).toContain("started inside the worktree");
    expect(fs.existsSync(wtPathFor(root, "002"))).toBe(false);
  });
});
