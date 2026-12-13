// `281`: a task worktree whose .git file names an admin directory that is gone (a container's prune deleted it).
// The report and the commands are checked as text; the recovery commands are then run for real, exactly as
// printed, against a temp repository, and the uncommitted work and git's health are checked afterwards.

import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  brokenRegistrations,
  formatBrokenRegistration,
  recoveryCommands,
  type BrokenRegistration,
} from "../../src/core/worktree.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TASK_STATUS = path.join(here, "..", "..", "..", "..", "plugins", "maestro", "scripts", "maestro-task-status.cjs");
const IDENTITY = ["-c", "user.name=t", "-c", "user.email=t@t"];

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function temp(): { base: string; home: string } {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "worktree-281-")));
  dirs.push(base);
  const home = path.join(base, "home");
  fs.mkdirSync(home);
  return { base, home };
}

function git(cwd: string, home: string, ...args: string[]): string {
  return execFileSync("git", [...IDENTITY, ...args], {
    cwd,
    encoding: "utf8",
    env: pinnedEnv(home, {}),
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** A folder named like a task worktree whose .git file says `gitdir` (or has the given raw text). */
function sibling(base: string, name: string, dotGit: string | null): string {
  const d = path.join(base, name);
  fs.mkdirSync(d);
  if (dotGit !== null) fs.writeFileSync(path.join(d, ".git"), dotGit);
  return d;
}

describe("brokenRegistrations finds only task folders whose admin directory is gone (281)", () => {
  it("reports a sibling whose gitdir is missing, and no other kind of folder", () => {
    const { base } = temp();
    const repo = path.join(base, "repo");
    const existing = path.join(repo, ".git", "worktrees", "repo-task-282");
    fs.mkdirSync(existing, { recursive: true });
    const broken = sibling(base, "repo-task-281", `gitdir: ${path.join(repo, ".git", "worktrees", "repo-task-281")}\n`);
    sibling(base, "repo-task-282", `gitdir: ${existing}\n`);
    sibling(base, "repo-task-283", null);
    fs.mkdirSync(path.join(base, "repo-task-283", ".git"));
    sibling(base, "repo-task-284", null);
    sibling(base, "repo-task-285", "not a gitdir line\n");
    sibling(base, "repo-task-286", `gitdir: ${path.join(repo, ".git", "modules", "x")}\n`);
    sibling(base, "repo-foo-287", `gitdir: ${path.join(repo, ".git", "worktrees", "repo-foo-287")}\n`);
    sibling(base, "repo-task-abc", `gitdir: ${path.join(repo, ".git", "worktrees", "repo-task-abc")}\n`);
    expect(brokenRegistrations(repo)).toEqual([
      { folder: broken, branch: "task-281", gitdir: path.join(repo, ".git", "worktrees", "repo-task-281") },
    ]);
  });
});

describe("the report and the recovery commands (281)", () => {
  const b: BrokenRegistration = {
    folder: "/w/repo-task-281",
    branch: "task-281",
    gitdir: "/w/repo/.git/worktrees/repo-task-281",
  };

  it("the report names the folder, the missing directory, and prints each command indented", () => {
    const text = formatBrokenRegistration("/w/repo", b);
    expect(text).toContain("BROKEN WORKTREE /w/repo-task-281");
    expect(text).toContain("/w/repo/.git/worktrees/repo-task-281, which no longer exists");
    expect(text).toContain("Nothing was changed");
    const lines = text.split("\n");
    for (const c of recoveryCommands("/w/repo", b)) expect(lines).toContain(`  ${c}`);
  });

  it("the nine commands run in order, and single-quote a path that holds an apostrophe", () => {
    const odd = {
      folder: "/w/o'x/repo-task-281",
      branch: "task-281",
      gitdir: "/w/o'x/repo/.git/worktrees/repo-task-281",
    };
    const cmds = recoveryCommands("/w/o'x/repo", odd);
    expect(cmds).toHaveLength(9);
    const order = [
      "rm -rf",
      "read-tree task-281",
      "add -A",
      "diff --cached --binary task-281",
      "worktree add",
      "apply --index",
      "mv ",
      "worktree repair",
      "status",
    ];
    let at = -1;
    for (const k of order) {
      const i = cmds.findIndex((c, j) => j > at && c.includes(k));
      expect(i, k).toBeGreaterThan(at);
      at = i;
    }
    expect(cmds.join("\n")).toContain("'/w/o'\\''x/repo'");
  });

  it("by default saves the work under /tmp/maestro-recover-<branch>, the folder the user is shown (301)", () => {
    const cmds = recoveryCommands("/w/repo", b);
    expect(cmds[0]).toBe("rm -rf '/tmp/maestro-recover-task-281' && mkdir -p '/tmp/maestro-recover-task-281'");
    expect(cmds[1]).toContain("GIT_INDEX_FILE='/tmp/maestro-recover-task-281/index'");
    expect(cmds[3]).toContain("> '/tmp/maestro-recover-task-281/work.patch'");
    expect(cmds[5]).toContain("apply --index '/tmp/maestro-recover-task-281/work.patch'");
    const text = formatBrokenRegistration("/w/repo", b);
    expect(text).toContain("  rm -rf '/tmp/maestro-recover-task-281' && mkdir -p '/tmp/maestro-recover-task-281'");
    expect(text).toContain("'/tmp/maestro-recover-task-281/work.patch'");
  });

  it("a caller-chosen folder replaces the default in every command and leaves /tmp out (301)", () => {
    const cmds = recoveryCommands("/w/repo", b, "/sandbox/tmp/rec");
    expect(cmds).toEqual(
      recoveryCommands("/w/repo", b).map((c) => c.replaceAll("/tmp/maestro-recover-task-281", "/sandbox/tmp/rec"))
    );
    expect(cmds.join("\n")).not.toContain("/tmp/maestro-recover");
  });

  it("a caller folder with an apostrophe and a space is single-quoted in every command and is created as one path (301)", () => {
    const dir = "/sandbox/it's a dir/rec";
    const cmds = recoveryCommands("/w/repo", b, dir);
    const inner = "/sandbox/it'\\''s a dir/rec";
    const quoted = `'${inner}'`;
    expect(cmds[0]).toBe(`rm -rf ${quoted} && mkdir -p ${quoted}`);
    expect(cmds[1]).toContain(`GIT_INDEX_FILE='${inner}/index'`);
    expect(cmds[3]).toContain(`> '${inner}/work.patch'`);
    expect(cmds[5]).toContain(`apply --index '${inner}/work.patch'`);
    // The first command, run for real, creates the folder under its literal name, apostrophe and space included.
    const { base } = temp();
    const real = path.join(base, "it's a dir", "rec");
    const realQuoted = `'${real.replace(/'/g, `'\\''`)}'`;
    execFileSync("/bin/sh", ["-c", cmds[0]!.replaceAll(quoted, realQuoted)], { stdio: "pipe" });
    expect(fs.statSync(real).isDirectory()).toBe(true);
  });
});

describe("a broken task worktree is recovered by the printed commands (281)", () => {
  it("finds it, reports it from the task-status script, and the recovery keeps the uncommitted work and a working git", () => {
    const { base, home } = temp();
    const repo = path.join(base, "repo");
    fs.mkdirSync(repo);
    git(repo, home, "init", "-q", "-b", "main");
    fs.writeFileSync(path.join(repo, "app.txt"), "v1\n");
    fs.writeFileSync(path.join(repo, "bin.dat"), Buffer.from([0, 1, 2, 255]));
    git(repo, home, "add", "-A");
    git(repo, home, "commit", "-q", "-m", "init");
    const folder = path.join(base, "repo-task-281");
    git(repo, home, "worktree", "add", "-q", folder, "-b", "task-281");
    fs.writeFileSync(path.join(folder, "app.txt"), "v2 edited\n");
    fs.writeFileSync(path.join(folder, "new.txt"), "untracked\n");
    fs.writeFileSync(path.join(folder, "bin.dat"), Buffer.from([9, 8, 7, 0, 255]));
    // A container's prune deleted the admin directory on the host.
    fs.rmSync(path.join(repo, ".git", "worktrees", "repo-task-281"), { recursive: true, force: true });

    const found = brokenRegistrations(repo);
    expect(found).toEqual([
      { folder, branch: "task-281", gitdir: path.join(repo, ".git", "worktrees", "repo-task-281") },
    ]);

    const before = runScript([TASK_STATUS, "sync"], {
      cwd: repo,
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: repo }),
    });
    expect(before.status, before.stderr).toBe(0);
    expect(before.stdout).toContain(`BROKEN WORKTREE ${folder}`);
    expect(before.stdout).toContain(`git -C '${repo}' worktree repair '${folder}'`);

    // `301`: the recovery files go under this test's own temp dir (a sandbox can write only its TMPDIR);
    // `temp()` registers `base`, so afterEach removes them.
    const recoverDir = path.join(base, "recover");
    for (const c of recoveryCommands(repo, found[0]!, recoverDir))
      execFileSync("/bin/sh", ["-c", c], { env: pinnedEnv(home, {}), stdio: "pipe" });
    expect(fs.existsSync(path.join(recoverDir, "work.patch"))).toBe(true);

    expect(fs.readFileSync(path.join(folder, "app.txt"), "utf8")).toBe("v2 edited\n");
    expect(fs.readFileSync(path.join(folder, "new.txt"), "utf8")).toBe("untracked\n");
    expect(fs.readFileSync(path.join(folder, "bin.dat"))).toEqual(Buffer.from([9, 8, 7, 0, 255]));
    expect(git(folder, home, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-281");
    expect(git(folder, home, "status", "--porcelain")).toMatch(/app\.txt/);
    expect(fs.existsSync(`${folder}.broken`)).toBe(true);
    expect(git(repo, home, "worktree", "list", "--porcelain")).not.toContain("prunable");

    const after = runScript([TASK_STATUS, "sync"], {
      cwd: repo,
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: repo }),
    });
    expect(after.status, after.stderr).toBe(0);
    expect(after.stdout).not.toContain("BROKEN WORKTREE");
  });
});
