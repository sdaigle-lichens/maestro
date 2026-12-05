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
