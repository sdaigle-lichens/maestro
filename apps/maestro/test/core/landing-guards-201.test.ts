// `201`: the refusal over locally modified files names the truth about each one. A file the branch
// has no copy of is never "identical"; a file new in the main checkout is committed, never restored
// (restoring it would delete it); every path is its own shell argument. Real git, nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { compareWithBranch, formatOverwriteRefusal, type OverwrittenPath } from "../../src/core/landing-guards.js";
import { pinnedEnv } from "../helpers/env.js";

let tmp: string;
let repo: string;

const IDENT = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };

function git(...args: string[]): string {
  return execFileSync("git", args, {
    cwd: repo,
    encoding: "utf8",
    env: pinnedEnv(tmp, IDENT),
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

const runner = (cwd: string, args: string[]) => {
  try {
    return {
      ok: true,
      out: execFileSync("git", args, {
        cwd,
        encoding: "utf8",
        env: pinnedEnv(tmp, IDENT),
        stdio: ["ignore", "pipe", "ignore"],
      }),
    };
  } catch (err) {
    return { ok: false, out: String((err as { stdout?: string }).stdout ?? "") };
  }
};

const write = (rel: string, text: string) => fs.writeFileSync(path.join(repo, rel), text);

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-201-guards-")));
  repo = path.join(tmp, "repo");
  fs.mkdirSync(repo);
  git("init", "-q", "-b", "main");
  write("same.txt", "base\n");
  write("differs.txt", "base\n");
  write("spaced name.txt", "base\n");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  // The task branch changes three tracked files; it never has `fresh-a.txt` or `fresh b.txt`.
  git("switch", "-q", "-c", "task-201");
  write("same.txt", "branch\n");
  write("differs.txt", "branch\n");
  write("spaced name.txt", "branch\n");
  git("commit", "-q", "-am", "task");
  git("switch", "-q", "main");
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function localChanges(): OverwrittenPath[] {
  write("same.txt", "branch\n");
  write("differs.txt", "mine\n");
  write("spaced name.txt", "mine\n");
  write("fresh-a.txt", "new a\n");
  write("fresh b.txt", "new b\n");
  git("add", "fresh-a.txt", "fresh b.txt");
  return compareWithBranch(runner, repo, "task-201", [
    "same.txt",
    "differs.txt",
    "spaced name.txt",
    "fresh-a.txt",
    "fresh b.txt",
  ]);
}

describe("compareWithBranch (201)", () => {
  it("marks a staged new file as absent from the branch and from HEAD, never as matching", () => {
    const byRel = Object.fromEntries(localChanges().map((f) => [f.rel, f]));
    expect(byRel["fresh-a.txt"]).toMatchObject({ matchesBranch: false, onBranch: false, inHead: false });
    expect(byRel["fresh b.txt"]).toMatchObject({ matchesBranch: false, onBranch: false, inHead: false });
    expect(byRel["same.txt"]).toMatchObject({ matchesBranch: true, onBranch: true, inHead: true });
    expect(byRel["differs.txt"]).toMatchObject({ matchesBranch: false, onBranch: true, inHead: true });
  });
});

describe("formatOverwriteRefusal (201)", () => {
  it("never calls a file absent from the branch identical, and commits (not restores) a file new here", () => {
    const text = formatOverwriteRefusal(repo, "task-201", localChanges());
    expect(text).toMatch(/fresh-a\.txt — new in this checkout/);
    expect(text).toMatch(/fresh b\.txt — new in this checkout/);
    expect(text).not.toMatch(/fresh[^\n]*identical/);
    expect(text).toMatch(/same\.txt — identical to task-201's copy/);
    expect(text).toMatch(/differs\.txt — DIFFERENT/);
    const restore = text.split("\n").find((l) => l.includes(" restore "))!;
    expect(restore).not.toContain("fresh");
    expect(text.split("\n").find((l) => l.includes(" stash "))).not.toContain("fresh");
    const commit = text.split("\n").find((l) => l.includes(" add -- "))!;
    expect(commit).toContain(" add -- fresh-a.txt 'fresh b.txt' && ");
    expect(commit).toContain(" commit -m ");
  });

  it("quotes every path as its own argument", () => {
    const text = formatOverwriteRefusal(repo, "task-201", localChanges());
    expect(text).toContain("stash push -m 'before merging task-201' -- differs.txt 'spaced name.txt'");
    expect(text).toContain("restore --source=HEAD --staged --worktree -- same.txt");
    expect(text).not.toContain("'differs.txt spaced name.txt'");
    expect(text).not.toContain("'fresh-a.txt fresh b.txt'");
  });

  it("calls a file the branch has no copy of (but HEAD has) its own change, not identical", () => {
    const text = formatOverwriteRefusal(repo, "task-201", [
      { rel: "gone.txt", matchesBranch: false, onBranch: false, inHead: true },
    ]);
    expect(text).toContain("gone.txt — task-201 has no copy of it");
    expect(text).not.toContain("identical");
    expect(text).toContain("stash push");
    expect(text).not.toContain(" restore ");
  });

  it("keeps the old wording for entries that carry only matchesBranch", () => {
    const text = formatOverwriteRefusal(repo, "task-201", [
      { rel: "a.txt", matchesBranch: true },
      { rel: "b.txt", matchesBranch: false },
    ]);
    expect(text).toContain("a.txt — identical to task-201's copy");
    expect(text).toContain("b.txt — DIFFERENT");
  });
});
