// 289: the approval route's config fallback. A linked worktree's own .claude/maestro.json is writable by the worker,
// so the route reads main's file (`mainCheckoutConfig`), and only when the worktree's `.git` names a main checkout
// whose admin folder points back. A forged `.git` gives null, never the worktree's own file.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { mainCheckoutConfig } from "../../src/core/gate-project.js";
import { resolveManagerApproval } from "../../src/core/manager-approval.js";

const GIT_ID = ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid"];
let tmp: string;
let main: string;
let wt: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...GIT_ID, ...args], { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
const writeCfg = (root: string, managerApproval: boolean) => {
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, manager_approval: managerApproval })
  );
};

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cfg289-")));
  main = path.join(tmp, "repo");
  fs.mkdirSync(main);
  git(main, "init", "-q");
  writeCfg(main, true);
  git(main, "add", ".claude/maestro.json");
  git(main, "commit", "-q", "-m", "config");
  wt = path.join(tmp, "repo-task-001");
  git(main, "worktree", "add", "-q", "-b", "task-001", wt);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("config fallback for the approval route (289)", () => {
  it("a linked worktree whose maestro.json the worker edited still reads main's file", () => {
    writeCfg(wt, false); // the worker's edit, in the worktree only
    const cfg = mainCheckoutConfig(wt);
    expect(cfg).not.toBeNull();
    expect(cfg!.manager_approval).toBe(true);
    expect(resolveManagerApproval(cfg as never)).toBe(true);
  });

  it("a main checkout reads its own file", () => {
    expect(mainCheckoutConfig(main)!.manager_approval).toBe(true);
  });

  it("a forged .git file naming a main that does not point back gives null, never the worktree's own file", () => {
    const forged = path.join(tmp, "forged");
    fs.mkdirSync(forged);
    writeCfg(forged, true); // the forger's own permissive file
    fs.writeFileSync(path.join(forged, ".git"), `gitdir: ${path.join(main, ".git", "worktrees", "repo-task-001")}\n`);
    expect(mainCheckoutConfig(forged)).toBeNull();
  });

  it("a worktree whose main cannot be confirmed (admin folder names another checkout) gives null", () => {
    const other = path.join(tmp, "other");
    fs.mkdirSync(other);
    git(other, "init", "-q");
    const fake = path.join(tmp, "fake-wt");
    fs.mkdirSync(fake);
    writeCfg(fake, true);
    fs.writeFileSync(path.join(fake, ".git"), `gitdir: ${path.join(other, ".git")}\n`);
    expect(mainCheckoutConfig(fake)).toBeNull();
  });
});

// R3 (289): a worktree whose `.git` was moved away, replaced by a folder, or re-initialised gives null, never its
// own maestro.json. Each case gets its own worktree named `repo-task-NNN` (the layout a task worktree has); the
// worktree's own file says manager_approval false, so a fallback to it would read a value other than main's true.
describe("config fallback: a worktree whose .git was moved, replaced or re-initialised gives null (289, R3)", () => {
  let n = 100;
  const newWorktree = (): string => {
    n++;
    const p = path.join(tmp, `repo-task-${n}`);
    git(main, "worktree", "add", "-q", "-b", `task-${n}`, p);
    writeCfg(p, false);
    return p;
  };

  it("control: the worktree with its own .git file still names main (the edited file is not read)", () => {
    const p = newWorktree();
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true);
  });

  it("the worktree's .git file moved away gives null, not the worktree's own maestro.json", () => {
    const p = newWorktree();
    fs.renameSync(path.join(p, ".git"), path.join(tmp, `moved-git-${n}`));
    expect(mainCheckoutConfig(p)).toBeNull();
  });

  it("the worktree's .git file replaced by an empty folder gives null", () => {
    const p = newWorktree();
    fs.rmSync(path.join(p, ".git"));
    fs.mkdirSync(path.join(p, ".git"));
    expect(mainCheckoutConfig(p)).toBeNull();
  });

  it("the worktree's .git file replaced by a git init in the worktree gives null", () => {
    const p = newWorktree();
    fs.rmSync(path.join(p, ".git"));
    git(p, "init", "-q");
    expect(fs.lstatSync(path.join(p, ".git")).isDirectory()).toBe(true);
    expect(mainCheckoutConfig(p)).toBeNull();
  });

  it("a plain folder with a maestro.json and no .git gives null", () => {
    const plain = path.join(tmp, "plain-folder");
    writeCfg(plain, true);
    expect(mainCheckoutConfig(plain)).toBeNull();
  });
});

// Review finding 1 (289): the worker writes a worktree's `.git` file, so it can name any folder as its admin folder.
// Main comes from Maestro's fixed layout (`<repo>-task-N` / `<repo>-freeform-<id>`), and the admin folder main holds
// for that worktree must be a real folder naming this worktree back. Each forged case below would have read the
// forger's permissive maestro.json before the fix.
describe("config fallback: a rewritten worktree .git never reaches a forged main (289, review 1)", () => {
  const addWorktree = (name: string): string => {
    const p = path.join(tmp, name);
    git(main, "worktree", "add", "-q", "-b", `b-${name}`, p);
    writeCfg(p, false); // the worker's own file says false; a read of it would differ from main's true
    return p;
  };

  it("control: the untouched worktree reads main's file", () => {
    const p = addWorktree("repo-task-7");
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true);
  });

  it("the worktree .git rewritten to name fake/.git/worktrees/x, which points back and has a forged maestro.json, gives null", () => {
    const p = addWorktree("repo-task-17");
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true); // control: main's file before the rewrite
    const fake = path.join(tmp, "forge-a");
    const admin = path.join(fake, ".git", "worktrees", "x");
    fs.mkdirSync(admin, { recursive: true });
    writeCfg(fake, true); // the forged, permissive file
    fs.writeFileSync(path.join(admin, "HEAD"), "ref: refs/heads/main\n");
    fs.writeFileSync(path.join(admin, "gitdir"), `${path.join(p, ".git")}\n`);
    fs.writeFileSync(path.join(admin, "commondir"), "../..\n");
    fs.writeFileSync(path.join(p, ".git"), `gitdir: ${admin}\n`);
    expect(mainCheckoutConfig(p)).toBeNull();
  });

  it("main's admin folder for the worktree replaced by a link to a forged admin folder that points back gives null", () => {
    const p = addWorktree("repo-task-18");
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true); // control
    const forged = path.join(tmp, "forged-admin-18");
    fs.mkdirSync(forged);
    fs.writeFileSync(path.join(forged, "HEAD"), "ref: refs/heads/main\n");
    fs.writeFileSync(path.join(forged, "gitdir"), `${path.join(p, ".git")}\n`);
    fs.writeFileSync(path.join(forged, "commondir"), `${path.join(main, ".git")}\n`);
    const admin = path.join(main, ".git", "worktrees", "repo-task-18");
    fs.rmSync(admin, { recursive: true, force: true });
    fs.symlinkSync(forged, admin);
    expect(mainCheckoutConfig(p)).toBeNull();
  });

  it("a worktree off Maestro's layout (not <repo>-task-N) gives null, even with a valid .git pointer", () => {
    const p = path.join(tmp, "elsewhere");
    git(main, "worktree", "add", "-q", "-b", "b-elsewhere", p);
    writeCfg(p, false);
    expect(mainCheckoutConfig(p)).toBeNull();
  });

  it("regression: a freeform worktree (<repo>-freeform-ab12) reads main's file, not its own", () => {
    const p = addWorktree("repo-freeform-ab12");
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true);
    expect(resolveManagerApproval(mainCheckoutConfig(p) as never)).toBe(true);
  });
});
