// `231`: the merge's ignored-paths check skips dependency folders (node_modules at any depth), because
// they are environment and a commit would not lose them. Other ignored paths that exist only in the
// task worktree are still reported. Real git repo and real worktree under os.tmpdir(); nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { ignoredOnlyInWorktree, type GitRunner } from "../../src/core/worktree-footprint.js";

let tmp: string;
let main: string;
let wt: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

const runner: GitRunner = (cwd, args) => {
  try {
    return { ok: true, out: git(cwd, ...args) };
  } catch (err) {
    return { ok: false, out: String((err as { stdout?: string }).stdout ?? "") };
  }
};

const write = (root: string, rel: string, text = "x") => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-231f-")));
  main = path.join(tmp, "main");
  wt = path.join(tmp, "wt");
  fs.mkdirSync(main);
  git(main, "init", "-q", "-b", "main");
  write(main, ".gitignore", "node_modules/\n*.dat\n");
  write(main, "README.md", "hi\n");
  git(main, "add", ".gitignore", "README.md");
  git(main, "commit", "-q", "-m", "init");
  git(main, "worktree", "add", "-q", "-b", "task-231", wt);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("ignoredOnlyInWorktree skips dependency folders (231)", () => {
  it("skips a top-level node_modules that exists only in the worktree", () => {
    write(wt, "node_modules/pkg/index.js");
    expect(ignoredOnlyInWorktree(runner, main, wt)).not.toContain("node_modules/");
    expect(ignoredOnlyInWorktree(runner, main, wt).some((p) => p.split("/").includes("node_modules"))).toBe(false);
  });

  it("skips a node_modules at a nested package depth (the 228 case)", () => {
    write(wt, "packages/typescript-config/node_modules/dep/index.js");
    const out = ignoredOnlyInWorktree(runner, main, wt);
    expect(out.some((p) => p.split("/").includes("node_modules"))).toBe(false);
  });

  it("skips node_modules at several depths in one worktree", () => {
    write(wt, "node_modules/a.js");
    write(wt, "apps/web/node_modules/b.js");
    write(wt, "packages/ui/node_modules/.bin/c");
    const out = ignoredOnlyInWorktree(runner, main, wt);
    expect(out.some((p) => p.split("/").includes("node_modules"))).toBe(false);
  });

  it("still reports other ignored paths that exist only in the worktree", () => {
    write(wt, "scratch/fixture.dat");
    write(wt, "node_modules/pkg/index.js");
    const out = ignoredOnlyInWorktree(runner, main, wt);
    expect(out.some((p) => p.startsWith("scratch"))).toBe(true);
    expect(out.some((p) => p.split("/").includes("node_modules"))).toBe(false);
  });

  it("does not treat a folder whose name only ends in node_modules as a dependency folder", () => {
    write(wt, "my_node_modules/y.dat");
    const out = ignoredOnlyInWorktree(runner, main, wt);
    expect(out.some((p) => p.startsWith("my_node_modules"))).toBe(true);
  });

  it("reports a root-level ignored file that exists only in the worktree", () => {
    write(wt, "notes.dat", "fixture");
    expect(ignoredOnlyInWorktree(runner, main, wt)).toContain("notes.dat");
  });

  it("an ignored path present in the main checkout is still not reported", () => {
    write(main, "notes.dat", "fixture");
    write(wt, "notes.dat", "fixture");
    expect(ignoredOnlyInWorktree(runner, main, wt)).not.toContain("notes.dat");
  });
});

describe("ignoredOnlyInWorktree skips OS junk files only (331)", () => {
  // The junk names must be git-ignored to be listed at all: an exclude file in the shared git folder applies to
  // the worktree too (the fixture's .gitignore names only node_modules and *.dat).
  beforeEach(() => {
    fs.mkdirSync(path.join(main, ".git", "info"), { recursive: true });
    fs.appendFileSync(
      path.join(main, ".git", "info", "exclude"),
      [".DS_Store", ".ds_store", "Thumbs.db", "thumbs.db", "desktop.ini", "cache/"].join("\n") + "\n"
    );
  });

  it(".DS_Store that exists only in the worktree, at any depth, is not reported", () => {
    write(wt, "apps/.DS_Store", "junk");
    write(wt, ".DS_Store", "junk");
    const out = ignoredOnlyInWorktree(runner, main, wt);
    expect(out.some((p) => p.endsWith(".DS_Store"))).toBe(false);
  });

  it("Thumbs.db and desktop.ini are not reported", () => {
    write(wt, "Thumbs.db", "junk");
    write(wt, "assets/desktop.ini", "junk");
    const out = ignoredOnlyInWorktree(runner, main, wt);
    expect(out.some((p) => p.endsWith("Thumbs.db") || p.endsWith("desktop.ini"))).toBe(false);
  });

  it("another ignored file beside the junk is still reported", () => {
    write(wt, "apps/.DS_Store", "junk");
    write(wt, "apps/notes.dat", "fixture");
    const out = ignoredOnlyInWorktree(runner, main, wt);
    expect(out).toContain("apps/notes.dat");
    expect(out.some((p) => p.endsWith(".DS_Store"))).toBe(false);
  });

  it("the same names in another case are still reported (exact match, as the list is written)", () => {
    write(wt, ".ds_store", "junk");
    write(wt, "thumbs.db", "junk");
    const out = ignoredOnlyInWorktree(runner, main, wt);
    expect(out).toEqual(expect.arrayContaining([".ds_store", "thumbs.db"]));
  });

  it("a folder whose only content is junk is still reported as a folder (its content is not inspected)", () => {
    write(wt, "cache/.DS_Store", "junk");
    expect(ignoredOnlyInWorktree(runner, main, wt)).toContain("cache/");
  });

  it("an OS junk name that is in the main checkout too is not reported (nothing is only in the worktree)", () => {
    write(main, ".DS_Store", "junk");
    write(wt, ".DS_Store", "junk");
    expect(ignoredOnlyInWorktree(runner, main, wt)).not.toContain(".DS_Store");
  });
});
