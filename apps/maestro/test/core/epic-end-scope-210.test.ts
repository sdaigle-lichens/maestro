// `210`: the epic end boundary's scope when the epic has no recorded base (built from each merged
// task's landing merge commit), when a base IS recorded (it still decides), and when a task has no
// usable landing commit (its touched surfaces still count); plus the base recorded by the first claim of an epic task (never at open)
// and when a start boundary runs after a claim. Real git repositories, real --no-ff merges, and the
// REAL installed `maestro-epic.cjs` spawned the way a manager session runs it. HOME is pinned and
// CLAUDE_CODE_SESSION_ID is always set. Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
let SESSION = "sess-end-scope-210";
const NONE = "nothing to run";
/** A well-formed commit id that no repository has: a landing record git cannot diff. */
const UNKNOWN_SHA = "0123456789abcdef0123456789abcdef01234567";

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-210-scope-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(root: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    cwd: root,
    encoding: "utf8",
  }).trim();
}

function commitAll(root: string, message: string): string {
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", message);
  return git(root, "rev-parse", "HEAD");
}

/**
 * Lands one task the way `merge` does: a task branch from main, `edit` changes the working tree on
 * it, the work is committed, and main takes it with `--no-ff`. Returns the merge commit, which is
 * the `landing.sha` the tracker keeps for a merged task. `repo` is the git root.
 */
function landTask(repo: string, branch: string, edit: () => void): string {
  git(repo, "switch", "-q", "-c", branch);
  edit();
  commitAll(repo, `work on ${branch}`);
  git(repo, "switch", "-q", "main");
  git(repo, "merge", "-q", "--no-ff", "-m", `Merge ${branch}`, branch);
  return git(repo, "rev-parse", "HEAD");
}

const statePath = (root: string) => path.join(root, ".claude", "epics", "e1", "state.json");
const state = (root: string) => JSON.parse(fs.readFileSync(statePath(root), "utf8"));
const statusPath = (root: string) => path.join(root, ".claude", "maestro-tasks", "status.json");

interface Lists {
  start?: string[];
  end?: string[];
}

/**
 * An installed project on main with one commit and the epic `e1`, created the way a manager does.
 * `nested` puts the project at `sub/proj` inside its repository.
 */
async function project(lists: Lists = { start: ["scan"], end: ["sweep"] }, opts: { nested?: boolean } = {}) {
  const repo = await fromTemplate(JSON.stringify([lists, opts]), path.join(tmp, "p"), async (repo) => {
    const root = opts.nested ? path.join(repo, "sub", "proj") : repo;
    fs.mkdirSync(root, { recursive: true });
    git(repo, "init", "-q", "-b", "main");
    // `182`: the default branch comes only from origin/HEAD
    git(repo, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    writeConfig(root, {
      ...defaultish,
      start_skills: { maestro: [], to_maestro_tasks: [], maestro_manager: lists.start ?? [] },
      end_skills: { maestro: [], maestro_manager: lists.end ?? [] },
    });
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(repo), "report-defaults.sqlite"),
      path.join(path.dirname(repo), "project-tags.sqlite"),
      path.join(path.dirname(repo), "handoff-defaults.sqlite")
    );
    commitAll(repo, "init");
    expect(cli(root, ["create", "e1"]).code).toBe(0);
  });
  const root = opts.nested ? path.join(repo, "sub", "proj") : repo;
  return root;
}

/** The same CLI spawned as a manager session would, HOME pinned, the session id always set. */
function run(root: string, script: string, args: string[]) {
  const res = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: tmp, CLAUDE_CODE_SESSION_ID: SESSION },
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const cli = (root: string, args: string[]) => run(root, "maestro-epic.cjs", args);
const boundary = (root: string, phase: string, ...flags: string[]) => cli(root, ["boundary", "e1", phase, ...flags]);
const SESSION_B = "sess-end-scope-210-b";
function claimAs(root: string, file: string, session: string) {
  SESSION = session;
  return run(root, "maestro-task-status.cjs", ["claim", file]);
}

/** Writes the task files, syncs the tracker and links them to `e1`. `surfaces` become the section. */
function addTasks(root: string, tasks: Record<string, string[] | null>) {
  const dir = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, surfaces] of Object.entries(tasks)) {
    const section = surfaces ? `## Touched surfaces\n\n${surfaces.map((s) => `- ${s}`).join("\n")}\n\n` : "";
    fs.writeFileSync(path.join(dir, name), `# ${name}\n\n${section}## Blocked by\n\nNone\n`);
  }
  expect(run(root, "maestro-task-status.cjs", ["sync"]).code).toBe(0);
  expect(cli(root, ["link", "e1", ...Object.keys(tasks)]).code).toBe(0);
}

function setTask(root: string, task: string, patch: Record<string, unknown>) {
  const map = JSON.parse(fs.readFileSync(statusPath(root), "utf8"));
  map[task] = { ...map[task], ...patch };
  fs.writeFileSync(statusPath(root), JSON.stringify(map, null, 2));
}

function write(root: string, rel: string, content = "x\n") {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), content);
}

/** The scope file named on a `run` line, and its path count as printed. */
function scopeOf(stdout: string): { file: string; lines: string[]; count: number } {
  const m = /with scope file (.+) \((\d+) paths\)\n$/.exec(stdout);
  if (!m) throw new Error(`not a run line: ${stdout}`);
  const text = fs.readFileSync(m[1], "utf8");
  return { file: m[1], lines: text.split("\n").filter(Boolean), count: Number(m[2]) };
}

/**
 * An epic whose base is NOT recorded: the state of an epic whose end skills were configured after it
 * started. Clearing `boundaries` is a no-op until something records a base, and keeps this explicit.
 */
async function epicWithoutBase(): Promise<string> {
  const root = await project();
  const s = state(root);
  delete s.boundaries;
  fs.writeFileSync(statePath(root), JSON.stringify(s));
  return root;
}

describe("end scope without a recorded base (210): the merged tasks' landing commits", () => {
  it("lists the source files the landing merges changed, sorted, with bookkeeping and deleted files left out", async () => {
    const root = await epicWithoutBase();
    const m1 = landTask(root, "task-001", () => {
      write(root, "src/a.ts");
      write(root, "src/gone.ts");
      write(root, ".claude/epics/e1/notes.md");
      write(root, ".claude/maestro-tasks/notes.md");
      write(root, "scribe-output/report.md");
    });
    const m2 = landTask(root, "task-002", () => {
      write(root, "src/a.ts", "changed\n");
      write(root, "src/b.ts");
      fs.rmSync(path.join(root, "src", "gone.ts"));
    });
    addTasks(root, { "001-a.md": null, "002-b.md": null });
    setTask(root, "001-a.md", { status: "done", landing: { result: "merged", sha: m1 } });
    setTask(root, "002-b.md", { status: "done", landing: { result: "merged", sha: m2 } });

    const scope = scopeOf(boundary(root, "end").stdout);
    expect(scope.lines).toEqual(["src/a.ts", "src/b.ts"]);
    expect(scope.count).toBe(2);
  });

  it("a nested project gets the landed paths relative to the git root, and only its own files", async () => {
    const root = await project({ start: [], end: ["sweep"] }, { nested: true });
    const repo = path.dirname(path.dirname(root));
    // No recorded base is the state under test.
    const s = state(root);
    delete s.boundaries;
    fs.writeFileSync(statePath(root), JSON.stringify(s));
    const m1 = landTask(repo, "task-001", () => {
      write(root, "src/a.ts");
      write(repo, "outside.ts"); // in the same merge, outside the project: not the epic's scope
    });
    addTasks(root, { "001-a.md": null });
    setTask(root, "001-a.md", { status: "done", landing: { result: "merged", sha: m1 } });

    expect(scopeOf(boundary(root, "end").stdout).lines).toEqual(["sub/proj/src/a.ts"]);
  });

  it("a task with no recorded landing commit still contributes its touched surfaces, and so does one git cannot diff", async () => {
    const root = await epicWithoutBase();
    write(root, "src/surf.ts");
    commitAll(root, "surfaces on main");
    const m1 = landTask(root, "task-001", () => write(root, "src/a.ts"));
    write(root, "src/x.ts"); // exists on disk, named as a surface of a task with an unknown landing commit
    addTasks(root, {
      "001-a.md": null,
      "002-b.md": ["src/surf.ts", "src/missing.ts"],
      "003-c.md": ["src/x.ts"],
    });
    setTask(root, "001-a.md", { status: "done", landing: { result: "merged", sha: m1 } });
    setTask(root, "002-b.md", { status: "done" });
    setTask(root, "003-c.md", { status: "done", landing: { result: "merged", sha: UNKNOWN_SHA } });

    const scope = scopeOf(boundary(root, "end").stdout);
    expect(scope.lines).toEqual(["src/a.ts", "src/surf.ts", "src/x.ts"]);
  });

  it("a landing commit of a task whose result is not merged is not diffed; its surfaces count", async () => {
    const root = await epicWithoutBase();
    const m1 = landTask(root, "task-001", () => write(root, "src/a.ts"));
    write(root, "src/surf.ts");
    addTasks(root, { "001-a.md": null, "002-b.md": ["src/surf.ts"] });
    setTask(root, "001-a.md", { status: "done", landing: { result: "merged", sha: m1 } });
    // A PR still open is not the default branch's change; the task's surfaces are all there is for it.
    setTask(root, "002-b.md", {
      status: "done",
      landing: { result: "pr-opened", url: "https://example.test/pr/1", head: m1 },
    });

    const scope = scopeOf(boundary(root, "end").stdout);
    expect(scope.lines).toEqual(["src/a.ts", "src/surf.ts"]);
  });
});

describe("a recorded base still decides the end scope (210)", () => {
  it("the scope is exactly base..HEAD, whatever the tasks' landing commits changed", async () => {
    const root = await epicWithoutBase();
    const m1 = landTask(root, "task-001", () => write(root, "src/a.ts"));
    const m2 = landTask(root, "task-002", () => write(root, "src/b.ts"));
    addTasks(root, { "001-a.md": null, "002-b.md": null });
    setTask(root, "001-a.md", { status: "done", landing: { result: "merged", sha: m1 } });
    setTask(root, "002-b.md", { status: "done", landing: { result: "merged", sha: m2 } });
    // The base is set after both merges, so the merged work is outside the range.
    const s = state(root);
    s.boundaries = { base: m2 };
    fs.writeFileSync(statePath(root), JSON.stringify(s));
    write(root, "src/after.ts");
    commitAll(root, "after the merges");

    const scope = scopeOf(boundary(root, "end").stdout);
    // Tracker and bookkeeping files are in the range too, as they were before this change.
    expect(scope.lines.filter((l) => !l.startsWith(".claude/"))).toEqual(["src/after.ts"]);
  });
});

describe("the first claim of an epic task records the base (210)", () => {
  afterEach(() => {
    SESSION = "sess-end-scope-210";
  });
  it("records HEAD of the main checkout on the first claim, with no boundary skills configured", async () => {
    const root = await project({ start: [], end: [] });
    expect(state(root).boundaries).toBeUndefined();
    const head = git(root, "rev-parse", "HEAD");
    addTasks(root, { "001-a.md": null });
    const r = claimAs(root, "001-a.md", SESSION);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("Maestro tasks: claimed");
    expect(state(root).boundaries).toEqual({ base: head });
  });
  it("a later claim, after HEAD moved, keeps the first base", async () => {
    const root = await project();
    addTasks(root, { "001-a.md": null, "002-b.md": null });
    const first = git(root, "rev-parse", "HEAD");
    expect(claimAs(root, "001-a.md", SESSION).code).toBe(0);
    write(root, "newfile.ts");
    const moved = commitAll(root, "moved on");
    expect(moved).not.toBe(first);
    const second = claimAs(root, "002-b.md", SESSION_B);
    expect(second.code).toBe(0);
    expect(second.stdout).toContain("Maestro tasks: claimed");
    expect(state(root).boundaries).toEqual({ base: first });
  });
  it("a task linked to no epic records nothing, and a claim with the epic state gone still succeeds", async () => {
    const root = await project();
    addTasks(root, { "001-a.md": null, "009-loose.md": null });
    setTask(root, "009-loose.md", { epic: undefined });
    const loose = claimAs(root, "009-loose.md", SESSION);
    expect(loose.code).toBe(0);
    expect(loose.stdout).toContain("Maestro tasks: claimed");
    expect(state(root).boundaries).toBeUndefined();
    fs.rmSync(statePath(root));
    const orphan = claimAs(root, "001-a.md", SESSION_B);
    expect(orphan.code).toBe(0);
    expect(orphan.stdout).toContain("Maestro tasks: claimed");
    expect(fs.existsSync(statePath(root))).toBe(false);
  });
  it("a start boundary after the claim keeps the claim base and runs normally", async () => {
    const root = await project();
    addTasks(root, { "001-a.md": null });
    const claimedAt = git(root, "rev-parse", "HEAD");
    expect(claimAs(root, "001-a.md", SESSION).code).toBe(0);
    expect(run(root, "maestro-task-status.cjs", ["release", "001-a.md"]).code).toBe(0);
    write(root, "laterfile.ts");
    commitAll(root, "later");
    const r = boundary(root, "start");
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("boundary due: run scan");
    expect(state(root).boundaries.base).toBe(claimedAt);
    expect(state(root).boundaries.start).toBeDefined();
  });
});
describe("the base is not recorded at epic open (210)", () => {
  it("create and a start with no skills leave the state alone: the start boundary records its own base", async () => {
    const root = await project({ start: [], end: [] });
    expect(state(root).boundaries).toBeUndefined();

    commitAll(root, "later");
    const r = boundary(root, "start");
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(NONE);
    expect(state(root).boundaries).toBeUndefined();
  });
});
