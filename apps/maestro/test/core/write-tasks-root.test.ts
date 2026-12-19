// Task 071: maestro-write-tasks.cjs always writes to the repository root's .claude/maestro-tasks.
// Fallback order under test: nearest ancestor with .claude/maestro.json > git root > start dir.
// Runs the REAL shipped script via spawnSync in throwaway dirs.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

import { findUpPluginRoot } from "../../src/core/install.js";
import { runScript } from "../helpers/run-script.js";
import { withStops } from "../helpers/stop-text.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(findUpPluginRoot(here)!, "scripts", "maestro-write-tasks.cjs");

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-071-")));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function mkdir(...p: string[]): string {
  const d = path.join(tmp, ...p);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function write(cwd: string, projectDir?: string) {
  const json = path.join(tmp, "slices.json");
  fs.writeFileSync(
    json,
    JSON.stringify([{ title: "Probe", whatToBuild: "x", acceptanceCriteria: ["a"], blockedBy: [] }])
  );
  const childEnv: NodeJS.ProcessEnv = { ...process["env"] };
  delete childEnv.CLAUDE_PROJECT_DIR;
  if (projectDir) childEnv.CLAUDE_PROJECT_DIR = projectDir;
  const r = runScript([SCRIPT, json], { cwd, env: childEnv, encoding: "utf8" });
  expect(r.status, r.stderr).toBe(0);
}

const hasTask = (root: string) => fs.existsSync(path.join(root, ".claude", "maestro-tasks", "001-probe.md"));

describe("maestro-write-tasks root resolution", () => {
  it("prefers the nearest .claude/maestro.json ancestor over the git root", () => {
    const repo = mkdir("repo");
    mkdir("repo", ".git");
    mkdir("repo", "apps", "app", ".claude");
    fs.writeFileSync(path.join(repo, "apps", "app", ".claude", "maestro.json"), "{}");
    write(mkdir("repo", "apps", "app", "src", "deep"));
    expect(hasTask(path.join(repo, "apps", "app"))).toBe(true);
    expect(hasTask(repo)).toBe(false);
  });

  it("falls back to the git root when no maestro.json exists", () => {
    const repo = mkdir("repo");
    mkdir("repo", ".git");
    write(mkdir("repo", "a", "b", ".claude", "skills"));
    expect(hasTask(repo)).toBe(true);
    expect(hasTask(path.join(repo, "a", "b"))).toBe(false);
  });

  it("falls back to the start dir when there is neither maestro.json nor .git", () => {
    const start = mkdir("loose", "sub");
    write(start);
    expect(hasTask(start)).toBe(true);
  });

  it("uses CLAUDE_PROJECT_DIR as the starting point instead of cwd", () => {
    const repo = mkdir("repo");
    mkdir("repo", "pkg");
    mkdir("repo", ".git");
    const elsewhere = mkdir("elsewhere");
    write(elsewhere, path.join(repo, "pkg"));
    expect(hasTask(repo)).toBe(true);
    expect(hasTask(elsewhere)).toBe(false);
  });

  it("treats a .git file (worktree/submodule) as a git root", () => {
    const repo = mkdir("wt");
    fs.writeFileSync(path.join(repo, ".git"), "gitdir: /nowhere\n");
    write(mkdir("wt", "x", "y"));
    expect(hasTask(repo)).toBe(true);
  });
});

// A new batch can depend on a task already in the queue, named by filename or NNN.
describe("maestro-write-tasks blockedBy on existing tasks", () => {
  const EXISTING = "001-earlier-work.md";

  function setup(): string {
    const repo = mkdir("repo");
    mkdir("repo", ".git");
    const dir = mkdir("repo", ".claude", "maestro-tasks");
    fs.writeFileSync(path.join(dir, EXISTING), "# Earlier work\n\n## Blocked by\n\nNone — can start immediately\n");
    return repo;
  }

  function run(repo: string, slices: unknown[]) {
    const json = path.join(tmp, "slices.json");
    fs.writeFileSync(json, JSON.stringify(slices));
    const childEnv: NodeJS.ProcessEnv = { ...process["env"], HOME: tmp, CLAUDE_PROJECT_DIR: repo };
    delete childEnv.CLAUDE_CODE_SESSION_ID;
    return runScript([SCRIPT, json], { cwd: repo, env: childEnv, encoding: "utf8" });
  }

  const slice = (title: string, blockedBy: unknown[]) => ({
    title,
    whatToBuild: "x",
    acceptanceCriteria: ["a"],
    blockedBy,
  });

  const status = (repo: string) =>
    JSON.parse(fs.readFileSync(path.join(repo, ".claude", "maestro-tasks", "status.json"), "utf8"));

  it("resolves an existing task by number and by filename, alongside batch indices", () => {
    const repo = setup();
    const r = run(repo, [slice("By number", ["001"]), slice("By name and index", [EXISTING, 0])]);
    expect(r.status, r.stderr).toBe(0);
    const s = status(repo);
    expect(s["002-by-number.md"]).toEqual({ status: "blocked", blockedBy: [EXISTING] });
    expect(s["003-by-name-and-index.md"].blockedBy).toEqual([EXISTING, "002-by-number.md"]);
    const body = fs.readFileSync(path.join(repo, ".claude", "maestro-tasks", "002-by-number.md"), "utf8");
    expect(body).toContain(`## Blocked by\n\n- \`${EXISTING}\``);
  });

  it("refuses a name that matches no existing task and writes nothing", () => {
    const repo = setup();
    for (const ref of ["099", "001-missing.md"]) {
      const r = run(repo, [slice("Bad", [ref])]);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain(`blockedBy "${ref}" does not name exactly one existing task`);
    }
    expect(fs.readdirSync(path.join(repo, ".claude", "maestro-tasks"))).toEqual([EXISTING]);
  });
});

// Task 145: optional touchedSurfaces renders a "## Touched surfaces" section.
describe("maestro-write-tasks touchedSurfaces", () => {
  const EXISTING = "001-earlier-work.md";

  function setup(): string {
    const repo = mkdir("repo");
    mkdir("repo", ".git");
    const dir = mkdir("repo", ".claude", "maestro-tasks");
    fs.writeFileSync(path.join(dir, EXISTING), "# Earlier work\n\n## Blocked by\n\nNone — can start immediately\n");
    return repo;
  }

  function run(repo: string, slices: unknown[]) {
    const json = path.join(tmp, "slices.json");
    fs.writeFileSync(json, JSON.stringify(slices));
    const childEnv: NodeJS.ProcessEnv = { ...process["env"], HOME: tmp, CLAUDE_PROJECT_DIR: repo };
    delete childEnv.CLAUDE_CODE_SESSION_ID;
    return runScript([SCRIPT, json], { cwd: repo, env: childEnv, encoding: "utf8" });
  }

  const slice = (extra: Record<string, unknown>) => ({
    title: "Surf",
    whatToBuild: "x",
    acceptanceCriteria: ["a"],
    blockedBy: [],
    ...extra,
  });
  const tasksOf = (repo: string) => path.join(repo, ".claude", "maestro-tasks");
  const body = (repo: string) => fs.readFileSync(path.join(tasksOf(repo), "002-surf.md"), "utf8");

  it("writes no section when omitted or empty", () => {
    for (const extra of [{}, { touchedSurfaces: [] }]) {
      const repo = setup();
      expect(run(repo, [slice(extra)]).status).toBe(0);
      const text = body(repo);
      expect(text).not.toContain("Touched surfaces");
      expect(text).toMatch(/## Acceptance criteria\n\n[^#]*\n\n## Blocked by\n\nNone/);
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it("renders bullets between Acceptance criteria and Blocked by, keeping Blocked by parseable", () => {
    const repo = setup();
    const r = run(repo, [slice({ touchedSurfaces: ["src/login.ts", "package.json version"], blockedBy: [EXISTING] })]);
    expect(r.status, r.stderr).toBe(0);
    const text = body(repo);
    const a = text.indexOf("## Acceptance criteria");
    const t = text.indexOf("## Touched surfaces\n\n- src/login.ts\n- package.json version\n\n## Blocked by");
    const b = text.indexOf("## Blocked by");
    expect(a).toBeGreaterThan(-1);
    expect(t).toBeGreaterThan(a);
    expect(b).toBeGreaterThan(t);
    const req = createRequire(import.meta.url);
    const { parseBlockedBy } = req(path.join(path.dirname(SCRIPT), "lib", "maestro-tasks.cjs"));
    expect(parseBlockedBy(text)).toEqual([EXISTING]);
    const status = JSON.parse(fs.readFileSync(path.join(tasksOf(repo), "status.json"), "utf8"));
    expect(status["002-surf.md"].blockedBy).toEqual([EXISTING]);
  });

  it("refuses a non-array or blank/non-string entry and writes nothing", () => {
    for (const bad of ["str", {}, [""], ["  "], [1], ["ok", null]]) {
      const repo = setup();
      const r = run(repo, [slice({ touchedSurfaces: bad })]);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('"touchedSurfaces" must be an array of non-empty strings');
      expect(fs.readdirSync(tasksOf(repo))).toEqual([EXISTING]);
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});

// Task 145: the shipped orchestrator template carries the red-suite / verified-commit rule.
describe("orchestrator template red-suite rule", () => {
  // 373: the review-stop bodies print from `stop manager-review` / `stop human-review`.
  const tpl = withStops(
    fs.readFileSync(path.join(path.dirname(SCRIPT), "..", "templates", "maestro", "SKILL.md"), "utf8")
  );
  it("requires a Verified section in the human review file, and in the brief only on the fallback and escalation paths", () => {
    expect(tpl.match(/## Verified/g)?.length).toBeGreaterThanOrEqual(2);
    expect(tpl).toContain("`## Verified` (the commit, what was run on it and the result");
    expect(tpl).toContain("in that case, and on an escalation, also add `## Verified` to the brief");
    // `150`: the manager brief proper has neither `## Done` nor a verified-commit section.
    expect(tpl).toContain(
      "`## Goal`, `## Deviations`, `## Decisions`, `## Touches` (files and modules by name, never a diff), `## Sibling impact`, `## Questions`"
    );
    expect(tpl).toContain("No commit or suite result is needed");
  });
  it("forbids approving a red suite at a human review, even pending a later test step, but not at the manager check", () => {
    expect(tpl).toContain("Never approve a red suite");
    expect(tpl).toContain("not even pending a later test step");
    expect(tpl).toContain("The manager review is exempt: it checks direction only.");
  });
  it("caps manager redirects at 1, drops the reviewer note and keeps a passed check across loop-backs", () => {
    expect(tpl).toContain("after 1 redirect on the ticket, a second redirect prints `escalate`");
    expect(tpl).not.toContain("for @reviewer");
    expect(tpl).toContain("never reopens it");
    expect(tpl).toContain("keep the passed manager review completed too");
  });
  it("requires the Step 6 report to state the commit, what ran on it, and where the full verification stands (298)", () => {
    const either = "either `full verification green on it` or `full verification left to the landing`";
    expect(tpl).toContain(`outcome, the commit, what was run on it and the result, and ${either}`);
    expect(tpl).toContain(`(the commit, what was run on it and the result, and ${either}`);
    expect(tpl).toContain("Not run yet is not red, and is never written as green");
    expect(tpl.split("The full verification runs once, at the landing").length).toBe(2);
    expect(tpl).not.toContain("the parity test and the full verification");
  });
});
