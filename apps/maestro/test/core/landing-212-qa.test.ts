// `212`: landing asks for one approval. Through the REAL installed commands (maestro-task-status.cjs,
// maestro-epic.cjs) against real git repos and worktrees under os.tmpdir(): the read-only merge-plan report,
// the steps it prints run as one line, the landing record's own commit, a merge the sandbox blocks leaving
// no stray files, and a verification run printed short. Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-212-")));
});
afterEach(() => {
  execFileSync("chmod", ["-R", "u+w", tmp]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
function env(root: string): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = {
    ...pinnedEnv(tmp),
    CLAUDE_PROJECT_DIR: root,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  delete e.MAESTRO_WORKER_RUNTIME;
  delete e.CLAUDE_CODE_SESSION_ID;
  return e;
}
function script(root: string, name: string, ...args: string[]) {
  const res = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    cwd: root,
    encoding: "utf8",
    env: env(root),
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
const status = (root: string, ...args: string[]) => script(root, "maestro-task-status.cjs", ...args);
function write(root: string, rel: string, content: string) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};
const head = (root: string) => git(root, "rev-parse", "HEAD");
const porcelain = (root: string) => git(root, "status", "--porcelain", "--untracked-files=all");
const objects = (root: string) => git(root, "count-objects", "-v");

async function installed(): Promise<string> {
  return fromTemplate("installed", path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    write(root, "app.txt", "one\ntwo\nthree\n");
    write(root, "src/a.txt", "a\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    write(root, ".claude/maestro-tasks/002-b.md", "# B\n\n## Blocked by\n\nNone\n");
    write(root, ".claude/epics/other/state.json", "{}\n");
    expect(status(root, "sync").code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
}

/** Task 001 committed on task-001 in its own worktree, then marked done from the main checkout. */
function finished(root: string, files: Record<string, string> = { "work.txt": "w\n" }): string {
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  for (const [rel, content] of Object.entries(files)) write(wt, rel, content);
  commitAll(wt, "work");
  const done = status(root, "done", "001-a.md");
  expect(done.code, done.out).toBe(0);
  return wt;
}

interface Step {
  n: number;
  kind: string;
  blocked: boolean;
  separate: boolean;
  command: string;
}
function planOf(root: string) {
  const r = status(root, "merge-plan", "001-a.md");
  expect(r.code, r.out).toBe(0);
  const lines = r.out.split("\n");
  const steps: Step[] = lines.flatMap((l) => {
    const m = /^STEP (\d+) (\S+)( SANDBOX-BLOCKED)?( SEPARATE)?: (.*)$/.exec(l);
    return m ? [{ n: +m[1]!, kind: m[2]!, blocked: !!m[3], separate: !!m[4], command: m[5]! }] : [];
  });
  return { out: r.out, lines, verdict: lines[0]!.split(" ")[1], steps };
}

function readOnly(root: string, fn: () => void) {
  const before = {
    head: head(root),
    porcelain: porcelain(root),
    objects: objects(root),
    stash: git(root, "stash", "list"),
    refs: git(root, "for-each-ref"),
  };
  fn();
  expect({
    head: head(root),
    porcelain: porcelain(root),
    objects: objects(root),
    stash: git(root, "stash", "list"),
    refs: git(root, "for-each-ref"),
  }).toEqual(before);
}

describe("a path the branch adds is never BOOKKEEPING, even when bookkeeping-shaped (212 round 2, QA)", () => {
  it("an untracked different copy of a bookkeeping path the branch adds is CHOOSE, with no restore step", async () => {
    const root = await installed();
    finished(root, { ".claude/maestro-tasks/001-a.review.md": "branch brief\n" });
    write(root, ".claude/maestro-tasks/001-a.review.md", "local brief\n");
    const p = planOf(root);
    expect(p.verdict).toBe("NEEDS");
    expect(p.lines.some((l) => l.startsWith("BOOKKEEPING .claude/maestro-tasks/001-a.review.md"))).toBe(false);
    expect(p.lines.some((l) => l.startsWith("CHOOSE .claude/maestro-tasks/001-a.review.md"))).toBe(true);
    expect(p.lines.some((l) => l.startsWith("BLOCKER") && l.includes(".claude/maestro-tasks/001-a.review.md"))).toBe(
      true
    );
    expect(p.steps.map((s) => s.kind)).not.toContain("restore");
    expect(p.steps.map((s) => s.kind)).not.toContain("restore-stash");
    expect(p.steps.map((s) => s.kind)).not.toContain("set-aside");
  });

  it("an identical untracked copy of a bookkeeping path the branch adds is removed, not BOOKKEEPING", async () => {
    const root = await installed();
    finished(root, { ".claude/maestro-tasks/001-a.review.md": "same brief\n" });
    write(root, ".claude/maestro-tasks/001-a.review.md", "same brief\n");
    const p = planOf(root);
    expect(p.lines.some((l) => l.startsWith("BOOKKEEPING .claude/maestro-tasks/001-a.review.md"))).toBe(false);
    expect(p.steps.map((s) => s.kind)).toEqual(["remove-copy", "merge"]);
    expect(p.verdict).toBe("NEEDS");
  });

  it("a branch-added scribe-output file with a different untracked local copy is CHOOSE, not BOOKKEEPING", async () => {
    const root = await installed();
    finished(root, { "scribe-output/new.json": '{"v":"branch"}\n' });
    write(root, "scribe-output/new.json", '{"v":"local"}\n');
    const p = planOf(root);
    expect(p.lines.some((l) => l.startsWith("BOOKKEEPING scribe-output/new.json"))).toBe(false);
    expect(p.lines.some((l) => l.startsWith("CHOOSE scribe-output/new.json"))).toBe(true);
    expect(p.steps.map((s) => s.kind)).not.toContain("restore-stash");
  });

  it("a branch-added bookkeeping path the merge has to choose over is still READY-free and writes nothing", async () => {
    const root = await installed();
    finished(root, { ".claude/maestro-tasks/001-a.review.md": "branch brief\n" });
    write(root, ".claude/maestro-tasks/001-a.review.md", "local brief\n");
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.verdict).toBe("NEEDS");
    });
  });
});
