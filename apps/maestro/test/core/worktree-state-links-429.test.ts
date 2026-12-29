// `429`: the session state copied into a worktree (`worktree`, `freeform-check`) and copied back before a worktree is
// removed (`merge`, `mark-merged`) never follows a link. Real git repos under os.tmpdir(), the installed
// maestro-task-status.cjs spawned with HOME pinned (see test-maestro's references/hook-script-tests.md). Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { readWorktreePointer } from "../../src/core/session-paths.js";
import { freeformBranchFor, freeformWorktreePathFor, worktreePathFor } from "../../src/core/worktree.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

const SESSION_A = "sess-aaa-111";
const SESSION_B = "sess-bbb-222";
const SECRET = "OUTSIDE-SECRET-429";

let tmp: string;
let REPORTS_DB: string;
let PROJECT_TAGS_DB: string;
let HANDOFFS_DB: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-429-")));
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

/** A committed repo with the Maestro install committed and two tasks. */
async function installed(parent = tmp, name = "repo"): Promise<string> {
  return fromTemplate("installed-429", path.join(parent, name), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(root, PLUGIN_ROOT, REPORTS_DB, PROJECT_TAGS_DB, HANDOFFS_DB);
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    writeTask(root, "001-a.md", "A");
    writeTask(root, "002-b.md", "B");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
}

function hookEnv(projectDir: string, sessionId: string | null): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: projectDir,
    HOME: tmp,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  delete env.MAESTRO_WORKER_RUNTIME;
  if (sessionId === null) delete env.CLAUDE_CODE_SESSION_ID;
  else env.CLAUDE_CODE_SESSION_ID = sessionId;
  return env;
}

/** Run the installed CLI out of `dir` (a main checkout or a worktree). */
function cli(dir: string, args: string[], sessionId: string | null) {
  const res = runScript([path.join(dir, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    encoding: "utf8",
    env: hookEnv(dir, sessionId),
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const tasksDir = (root: string) => path.join(root, ".claude", "maestro-tasks");
const sessionsRoot = (root: string) => path.join(root, ".claude", "maestro_sessions");
const sessionDir = (root: string, id: string) => path.join(sessionsRoot(root), id);

function writeTask(root: string, filename: string, title: string) {
  fs.mkdirSync(tasksDir(root), { recursive: true });
  fs.writeFileSync(path.join(tasksDir(root), filename), `# ${title}\n\n## Blocked by\n\nNone\n`);
}

function makeLiveSession(root: string, id: string) {
  fs.mkdirSync(sessionDir(root, id), { recursive: true });
  fs.writeFileSync(path.join(sessionDir(root, id), "log.jsonl"), '{"kind":"tool_call"}\n');
}

function makeFreeformSession(root: string, id: string) {
  makeLiveSession(root, id);
  fs.writeFileSync(path.join(sessionDir(root, id), "session.json"), JSON.stringify({ workflow: "feature" }));
}

/** The outside file a planted link points at, with its content. */
function outsideFile(name: string, content = SECRET): string {
  const p = path.join(tmp, "outside", name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
}

/** Every file below `dir` (links not followed) whose content contains `text`. */
function filesContaining(dir: string, text: string): string[] {
  const hits: string[] = [];
  if (!fs.existsSync(dir)) return hits;
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && fs.readFileSync(p, "utf8").includes(text)) hits.push(p);
    }
  };
  walk(dir);
  return hits;
}

const wtSessionDir = (wt: string, id: string) => sessionDir(wt, id);

describe("429: task worktree copies state into the worktree and never follows a link", () => {
  it("a symlinked file in main's session folder is left out, never read: the target stays out of the worktree", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).code).toBe(0);
    const target = outsideFile("secret.txt");
    fs.symlinkSync(target, path.join(sessionDir(root, SESSION_A), "leak.txt"));

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;

    expect(run.code).toBe(0);
    expect(fs.existsSync(wt)).toBe(true);
    expect(filesContaining(wt, SECRET)).toEqual([]);
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_A), "leak.txt"))).toBe(false);
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_A), "log.jsonl"))).toBe(true);
    expect(run.stdout).toContain("left out of the session state copied into the worktree, never read:");
    expect(run.stdout).toContain(path.join(sessionDir(root, SESSION_A), "leak.txt"));
    expect(run.stdout).toContain("a symlink");
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({ path: wt });
    expect(fs.readFileSync(target, "utf8")).toBe(SECRET);
  });

  it("a symlinked file in the previous worktree's session folder is left out when the session moves to a new worktree", async () => {
    const root = await installed();
    makeFreeformSession(root, SESSION_A);
    expect(cli(root, ["freeform-check"], SESSION_A).code).toBe(0);
    const freeformWt = freeformWorktreePathFor(root, SESSION_A)!;
    const target = outsideFile("prev-secret.txt");
    fs.symlinkSync(target, path.join(wtSessionDir(freeformWt, SESSION_A), "leak.txt"));

    expect(cli(root, ["claim", "001-a.md"], SESSION_A).code).toBe(0);
    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("left out of the session state copied into the worktree, never read:");
    expect(filesContaining(wt, SECRET)).toEqual([]);
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_A), "log.jsonl"))).toBe(true);
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_A), "leak.txt"))).toBe(false);
    expect(fs.readFileSync(target, "utf8")).toBe(SECRET);
  });

  it("freeform: a symlinked file in main's session folder is left out by freeform-check", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    makeFreeformSession(root, SESSION_B);
    fs.symlinkSync(outsideFile("ff-secret.txt"), path.join(sessionDir(root, SESSION_B), "leak.txt"));

    const run = cli(root, ["freeform-check"], SESSION_B);
    const wt = freeformWorktreePathFor(root, SESSION_B)!;

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("left out of the session state copied into the worktree, never read:");
    expect(filesContaining(wt, SECRET)).toEqual([]);
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_B), "session.json"))).toBe(true);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_B)).toMatchObject({ freeform: true });
  });

  it("a normal copy keeps nested folders and file modes, and works under a linked parent folder above the root", async () => {
    const realParent = path.join(tmp, "real");
    fs.mkdirSync(realParent);
    await installed(realParent, "repo");
    const linkedParent = path.join(tmp, "lp");
    fs.symlinkSync(realParent, linkedParent);
    const via = path.join(linkedParent, "repo");
    makeLiveSession(via, SESSION_A);
    fs.mkdirSync(path.join(sessionDir(via, SESSION_A), "nested", "deeper"), { recursive: true });
    fs.writeFileSync(path.join(sessionDir(via, SESSION_A), "nested", "deeper", "note.txt"), "nested-ok\n");
    fs.writeFileSync(path.join(sessionDir(via, SESSION_A), "private.txt"), "private\n", { mode: 0o600 });
    expect(cli(via, ["claim", "001-a.md"], SESSION_A).code).toBe(0);

    const run = cli(via, ["worktree", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(via, "001-a.md")!;
    const copied = path.join(wtSessionDir(wt, SESSION_A));

    expect(run.code).toBe(0);
    expect(run.stdout).not.toContain("left out of the session state");
    expect(fs.readFileSync(path.join(copied, "nested", "deeper", "note.txt"), "utf8")).toBe("nested-ok\n");
    expect(fs.statSync(path.join(copied, "private.txt")).mode & 0o777).toBe(0o600);
    expect(readWorktreePointer(path.join(via, ".claude"), SESSION_A)).toMatchObject({ path: wt });
  });

  it("the worktree's session.json and the pointer are written after the copy, and planted pointer and session.json links are unlinked, their targets untouched", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    const pointerTarget = outsideFile("pointer-target.json", '{"keep":true}');
    const stateTarget = outsideFile("state-target.json", '{"keep":"state"}');
    fs.rmSync(path.join(sessionDir(root, SESSION_A), "worktree.json"), { force: true });
    fs.symlinkSync(pointerTarget, path.join(sessionDir(root, SESSION_A), "worktree.json"));
    fs.rmSync(path.join(sessionDir(root, SESSION_A), "session.json"), { force: true });
    fs.symlinkSync(stateTarget, path.join(sessionDir(root, SESSION_A), "session.json"));

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;

    expect(run.code).toBe(0);
    expect(fs.readFileSync(pointerTarget, "utf8")).toBe('{"keep":true}');
    expect(fs.readFileSync(stateTarget, "utf8")).toBe('{"keep":"state"}');
    expect(fs.lstatSync(path.join(sessionDir(root, SESSION_A), "worktree.json")).isSymbolicLink()).toBe(false);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({ path: wt, branch: "task-001" });
    const wtState = JSON.parse(fs.readFileSync(path.join(wtSessionDir(wt, SESSION_A), "session.json"), "utf8"));
    expect(wtState.worktree).toMatchObject({ path: wt, main_root: root });
    expect(run.stdout).toContain("session.json");
  });

  it("a nested link inside main's session folder is left out and the clearing of the folder never deletes its target", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    const keepDir = path.join(tmp, "outside-keep");
    fs.mkdirSync(keepDir);
    fs.writeFileSync(path.join(keepDir, "keep.txt"), "keep\n");
    fs.symlinkSync(keepDir, path.join(sessionDir(root, SESSION_A), "nested"));

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);

    expect(run.code).toBe(0);
    expect(fs.readFileSync(path.join(keepDir, "keep.txt"), "utf8")).toBe("keep\n");
    expect(run.stdout).toContain("nested");
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toMatchObject({
      path: worktreePathFor(root, "001-a.md"),
    });
  });
});

describe("429: a link on the way refuses the move and keeps the state where it was", () => {
  it("a link at main's session folder refuses the worktree move: nothing written or deleted through it, no pointer", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    const outsideDir = path.join(tmp, "outside-session");
    fs.renameSync(sessionDir(root, SESSION_A), outsideDir);
    fs.symlinkSync(outsideDir, sessionDir(root, SESSION_A));
    const before = fs.readFileSync(path.join(outsideDir, "log.jsonl"), "utf8");

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("NOT moved");
    expect(run.stdout).toContain(sessionDir(root, SESSION_A));
    expect(run.stdout).toContain("is a symlink");
    expect(run.stdout).toContain("remove");
    expect(run.stdout).toContain("run this command again");
    expect(fs.lstatSync(sessionDir(root, SESSION_A)).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(path.join(outsideDir, "log.jsonl"), "utf8")).toBe(before);
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_A)))).toBe(false);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toBeNull();
    expect(fs.existsSync(wt)).toBe(true);
  });

  it("a link at main's maestro_sessions/.gitignore refuses before main's session folder is cleared (round-1 defect)", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    const giTarget = outsideFile("gitignore-target.txt", "GI-KEEP\n");
    const gi = path.join(sessionsRoot(root), ".gitignore");
    fs.rmSync(gi, { force: true });
    fs.symlinkSync(giTarget, gi);
    fs.writeFileSync(path.join(sessionDir(root, SESSION_A), "session.json"), JSON.stringify({ marker: "main" }));

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("NOT moved");
    expect(run.stdout).toContain(gi);
    expect(fs.readFileSync(giTarget, "utf8")).toBe("GI-KEEP\n");
    expect(fs.lstatSync(gi).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(path.join(sessionDir(root, SESSION_A), "session.json"), "utf8")).toContain('"marker"');
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_A), "log.jsonl"))).toBe(true);
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_A), "log.jsonl"))).toBe(false);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toBeNull();
  });

  it("an adopted worktree whose session folder is a link: the move is refused, the link's target stays empty", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;
    git(root, "worktree", "add", "-q", "-b", "task-001", wt);
    const outsideDir = path.join(tmp, "outside-adopt");
    fs.mkdirSync(outsideDir);
    fs.mkdirSync(path.join(wt, ".claude", "maestro_sessions"), { recursive: true });
    fs.symlinkSync(outsideDir, wtSessionDir(wt, SESSION_A));

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("NOT moved");
    expect(run.stdout).toContain(wtSessionDir(wt, SESSION_A));
    expect(run.stdout).not.toContain("ADOPTED");
    expect(fs.readdirSync(outsideDir)).toEqual([]);
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_A), "log.jsonl"))).toBe(true);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toBeNull();
  });
});

describe("429: copy back into the main checkout on merge and mark-merged", () => {
  it("freeform merge: a symlinked file in the worktree's session folder is left out, never copied into main", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    makeFreeformSession(root, SESSION_B);
    cli(root, ["freeform-check"], SESSION_B);
    const wt = freeformWorktreePathFor(root, SESSION_B)!;
    const branch = freeformBranchFor(SESSION_B)!;
    fs.writeFileSync(path.join(wt, "feature.txt"), "freeform work\n");
    git(wt, "add", "feature.txt");
    git(wt, "commit", "-q", "-m", "freeform work");
    fs.symlinkSync(outsideFile("back-secret.txt"), path.join(wtSessionDir(wt, SESSION_B), "leak.txt"));

    const run = cli(root, ["merge", branch], SESSION_A);

    expect(run.code).toBe(0);
    expect(filesContaining(root, SECRET)).toEqual([]);
    expect(run.stdout + run.stderr).toContain(
      "left out of the session state copied back from the worktree, never read:"
    );
  });

  it("mark-merged (task): a symlinked file in the worktree's session folder is left out of the copy back", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    const run0 = cli(root, ["worktree", "001-a.md"], SESSION_A);
    expect(run0.code).toBe(0);
    const wt = worktreePathFor(root, "001-a.md")!;
    fs.writeFileSync(path.join(wt, "task.txt"), "task work\n");
    git(wt, "add", "task.txt");
    git(wt, "commit", "-q", "-m", "task work");
    expect(cli(wt, ["done", "001-a.md"], SESSION_A).code).toBe(0);
    fs.symlinkSync(outsideFile("mm-secret.txt"), path.join(wtSessionDir(wt, SESSION_A), "leak.txt"));
    git(root, "merge", "-q", "--no-ff", "-m", "Merge task 001", "task-001");

    const run = cli(root, ["mark-merged", "001-a.md"], null);

    expect(run.code, run.stdout + run.stderr).toBe(0);
    expect(filesContaining(root, SECRET)).toEqual([]);
    expect(run.stdout + run.stderr).toContain(
      "left out of the session state copied back from the worktree, never read:"
    );
  });

  it("freeform merge refused when main's session folder is a link: the worktree and branch are kept, the note names the link", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    makeFreeformSession(root, SESSION_B);
    cli(root, ["freeform-check"], SESSION_B);
    const wt = freeformWorktreePathFor(root, SESSION_B)!;
    const branch = freeformBranchFor(SESSION_B)!;
    fs.writeFileSync(path.join(wt, "feature.txt"), "freeform work\n");
    git(wt, "add", "feature.txt");
    git(wt, "commit", "-q", "-m", "freeform work");
    const outsideDir = path.join(tmp, "outside-merge");
    fs.renameSync(sessionDir(root, SESSION_B), outsideDir);
    fs.symlinkSync(outsideDir, sessionDir(root, SESSION_B));

    const run = cli(root, ["merge", branch], SESSION_A);
    const out = run.stdout + run.stderr;

    expect(out).toContain("kept worktree");
    expect(out).toContain("NOT copied back");
    expect(out).toContain(sessionDir(root, SESSION_B));
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(root, "branch", "--list", branch)).toContain(branch);
    expect(fs.readdirSync(outsideDir)).toEqual(["worktree.json"]);
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_B), "log.jsonl"))).toBe(true);
  });
});

describe("429: links the copy leaves out, on the way in and out", () => {
  it("a hard link in main's session folder is left out and named, never read", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    const target = outsideFile("hard-secret.txt");
    fs.linkSync(target, path.join(sessionDir(root, SESSION_A), "hard.txt"));

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;

    expect(run.code).toBe(0);
    expect(filesContaining(wt, SECRET)).toEqual([]);
    expect(run.stdout).toContain("a hard link");
    expect(run.stdout).toContain(path.join(sessionDir(root, SESSION_A), "hard.txt"));
    expect(fs.readFileSync(target, "utf8")).toBe(SECRET);
  });

  it("freeform merge: a symlinked session folder in the worktree is left out, its target never copied into main", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    makeFreeformSession(root, SESSION_B);
    cli(root, ["freeform-check"], SESSION_B);
    const wt = freeformWorktreePathFor(root, SESSION_B)!;
    const branch = freeformBranchFor(SESSION_B)!;
    fs.writeFileSync(path.join(wt, "feature.txt"), "freeform work\n");
    git(wt, "add", "feature.txt");
    git(wt, "commit", "-q", "-m", "freeform work");
    const outsideDir = path.join(tmp, "outside-wt-folder");
    fs.mkdirSync(outsideDir);
    fs.writeFileSync(path.join(outsideDir, "dir-secret.txt"), SECRET);
    fs.rmSync(wtSessionDir(wt, SESSION_B), { recursive: true, force: true });
    fs.mkdirSync(path.join(wt, ".claude", "maestro_sessions"), { recursive: true });
    fs.symlinkSync(outsideDir, wtSessionDir(wt, SESSION_B));

    const run = cli(root, ["merge", branch], SESSION_A);

    expect(run.code, run.stdout + run.stderr).toBe(0);
    expect(filesContaining(root, SECRET)).toEqual([]);
    expect(fs.readFileSync(path.join(outsideDir, "dir-secret.txt"), "utf8")).toBe(SECRET);
  });
});

describe("429: remaining link and copy-back cases", () => {
  it("a FIFO in main's session folder is left out and named, never opened", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    execFileSync("mkfifo", [path.join(sessionDir(root, SESSION_A), "pipe")]);

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("not a regular file");
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_A), "pipe"))).toBe(false);
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_A), "log.jsonl"))).toBe(true);
  });

  it("an adopted worktree with a link at its session.json: the move is refused and the link's target is unchanged", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;
    git(root, "worktree", "add", "-q", "-b", "task-001", wt);
    fs.mkdirSync(wtSessionDir(wt, SESSION_A), { recursive: true });
    const target = outsideFile("wt-state.json", "WT-STATE-KEEP");
    fs.symlinkSync(target, path.join(wtSessionDir(wt, SESSION_A), "session.json"));

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("NOT moved");
    expect(run.stdout).toContain(path.join(wtSessionDir(wt, SESSION_A), "session.json"));
    expect(fs.readFileSync(target, "utf8")).toBe("WT-STATE-KEEP");
    expect(fs.existsSync(path.join(sessionDir(root, SESSION_A), "log.jsonl"))).toBe(true);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toBeNull();
  });

  it("a link at main's maestro_sessions folder refuses the move and leaves the folder it points at untouched", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    const outsideRoot = path.join(tmp, "outside-sessions-root");
    fs.renameSync(sessionsRoot(root), outsideRoot);
    fs.symlinkSync(outsideRoot, sessionsRoot(root));
    const before = fs.readFileSync(path.join(outsideRoot, SESSION_A, "log.jsonl"), "utf8");

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("NOT moved");
    expect(run.stdout).toContain(sessionsRoot(root));
    expect(fs.lstatSync(sessionsRoot(root)).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(path.join(outsideRoot, SESSION_A, "log.jsonl"), "utf8")).toBe(before);
    expect(readWorktreePointer(path.join(root, ".claude"), SESSION_A)).toBeNull();
  });

  it("a link at the previous worktree's session folder refuses the move to a new worktree; the previous state is not read through it", async () => {
    const root = await installed();
    makeFreeformSession(root, SESSION_A);
    expect(cli(root, ["freeform-check"], SESSION_A).code).toBe(0);
    const prevWt = freeformWorktreePathFor(root, SESSION_A)!;
    fs.rmSync(wtSessionDir(prevWt, SESSION_A), { recursive: true, force: true });
    const outsideDir = path.join(tmp, "outside-prev-folder");
    fs.mkdirSync(outsideDir);
    fs.writeFileSync(path.join(outsideDir, "log.jsonl"), "PREV-LOG\n");
    fs.symlinkSync(outsideDir, wtSessionDir(prevWt, SESSION_A));
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).code).toBe(0);

    const run = cli(root, ["worktree", "001-a.md"], SESSION_A);
    const wt = worktreePathFor(root, "001-a.md")!;

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("NOT moved");
    expect(run.stdout).toContain(wtSessionDir(prevWt, SESSION_A));
    expect(fs.existsSync(path.join(wtSessionDir(wt, SESSION_A), "log.jsonl"))).toBe(false);
    expect(fs.readFileSync(path.join(outsideDir, "log.jsonl"), "utf8")).toBe("PREV-LOG\n");
  });

  it("freeform merge: a link at main's session.json refuses the copy back; the worktree and branch are kept, the target is unchanged", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    makeFreeformSession(root, SESSION_B);
    cli(root, ["freeform-check"], SESSION_B);
    const wt = freeformWorktreePathFor(root, SESSION_B)!;
    const branch = freeformBranchFor(SESSION_B)!;
    fs.writeFileSync(path.join(wt, "feature.txt"), "freeform work\n");
    git(wt, "add", "feature.txt");
    git(wt, "commit", "-q", "-m", "freeform work");
    const target = outsideFile("main-state.json", "MAIN-STATE-KEEP");
    fs.symlinkSync(target, path.join(sessionDir(root, SESSION_B), "session.json"));

    const run = cli(root, ["merge", branch], SESSION_A);
    const out = run.stdout + run.stderr;

    expect(out).toContain("kept worktree");
    expect(out).toContain("NOT copied back");
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(root, "branch", "--list", branch)).toContain(branch);
    expect(fs.readFileSync(target, "utf8")).toBe("MAIN-STATE-KEEP");
  });

  it("mark-merged with two sessions in the worktree, one refused by a link in main: the worktree is kept, the other state is copied", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    expect(cli(root, ["worktree", "001-a.md"], SESSION_A).code).toBe(0);
    const wt = worktreePathFor(root, "001-a.md")!;
    fs.writeFileSync(path.join(wt, "task.txt"), "task work\n");
    git(wt, "add", "task.txt");
    git(wt, "commit", "-q", "-m", "task work");
    expect(cli(wt, ["done", "001-a.md"], SESSION_A).code).toBe(0);
    makeLiveSession(wt, SESSION_B);
    const outsideDir = path.join(tmp, "outside-two");
    fs.mkdirSync(outsideDir);
    fs.symlinkSync(outsideDir, sessionDir(root, SESSION_B));
    git(root, "merge", "-q", "--no-ff", "-m", "Merge task 001", "task-001");

    const run = cli(root, ["mark-merged", "001-a.md"], null);
    const out = run.stdout + run.stderr;

    expect(run.code, out).toBe(0);
    expect(out).toContain("NOT copied back");
    expect(out).toContain(sessionDir(root, SESSION_B));
    expect(fs.readdirSync(outsideDir)).toEqual([]);
    expect(fs.existsSync(wt)).toBe(true);
  });
});

describe("429: copy back keeps nested folders and modes", () => {
  it("freeform merge: nested files and file modes in the worktree's session folder come back into main", async () => {
    const root = await installed();
    makeLiveSession(root, SESSION_A);
    cli(root, ["claim", "001-a.md"], SESSION_A);
    makeFreeformSession(root, SESSION_B);
    cli(root, ["freeform-check"], SESSION_B);
    const wt = freeformWorktreePathFor(root, SESSION_B)!;
    const branch = freeformBranchFor(SESSION_B)!;
    fs.writeFileSync(path.join(wt, "feature.txt"), "freeform work\n");
    git(wt, "add", "feature.txt");
    git(wt, "commit", "-q", "-m", "freeform work");
    fs.mkdirSync(path.join(wtSessionDir(wt, SESSION_B), "nested", "deeper"), { recursive: true });
    fs.writeFileSync(path.join(wtSessionDir(wt, SESSION_B), "nested", "deeper", "note.txt"), "back-ok\n");
    fs.writeFileSync(path.join(wtSessionDir(wt, SESSION_B), "private.txt"), "private\n", { mode: 0o600 });

    const run = cli(root, ["merge", branch], SESSION_A);

    expect(run.code, run.stdout + run.stderr).toBe(0);
    expect(fs.readFileSync(path.join(sessionDir(root, SESSION_B), "nested", "deeper", "note.txt"), "utf8")).toBe(
      "back-ok\n"
    );
    expect(fs.statSync(path.join(sessionDir(root, SESSION_B), "private.txt")).mode & 0o777).toBe(0o600);
    expect(run.stdout + run.stderr).not.toContain("left out of the session state copied back");
  });
});
