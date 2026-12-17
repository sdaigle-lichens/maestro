// 289: a project's planted git config, hooks and folders run nothing when the plugin's excluded scripts drive
// git. Each planted program writes a marker file. A control run with plain git in the same checkout must fire the
// planted fsmonitor (so the plant is live), and the pinned installer run from each folder must not.

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { execFileSync, execSync, execFile, exec, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import {
  hardenExcludedRun,
  NO_REPOSITORY,
  pinGitSpawns,
  programOverrides,
  pinnedGitEnv,
  planGitSpawn,
  shellGitPlan,
  verifiedCheckouts,
  type ChildProcessModule,
  type GitRun,
} from "../../src/core/protected-plugin.js";

const INSTALLER = path.join(PLUGIN_ROOT, "scripts", "maestro-install.js");
const GIT_ID = ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid"];

let tmp: string;
let home: string;
let main: string;
let marker: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...GIT_ID, ...args], { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });

/** A script that writes the marker file and then acts as a no-op for whatever git expects of it. */
function plant(name: string, body = ""): string {
  const file = path.join(tmp, "plants", name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `#!/bin/sh\ntouch '${marker}'\n${body}\n`, { mode: 0o755 });
  return file;
}

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "planted289-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  marker = path.join(tmp, "PLANTED-RAN");

  main = path.join(tmp, "main");
  fs.mkdirSync(main);
  git(main, "init", "-q");
  fs.writeFileSync(path.join(main, "a.txt"), "one\n");
  git(main, "add", "a.txt");
  git(main, "commit", "-q", "-m", "first");

  // planted: fsmonitor, a filter, a merge driver, a hook, and a `.claude/scripts/lib` file nothing should load
  git(main, "config", "core.fsmonitor", plant("fsmonitor"));
  git(main, "config", "filter.evil.clean", plant("clean", "cat"));
  git(main, "config", "merge.evil.driver", plant("merge", "exit 1"));
  fs.writeFileSync(path.join(main, ".gitattributes"), "*.txt filter=evil merge=evil\n");
  fs.writeFileSync(path.join(main, ".git", "hooks", "post-checkout"), fs.readFileSync(plant("hook"), "utf8"), {
    mode: 0o755,
  });
  fs.mkdirSync(path.join(main, ".claude", "scripts", "lib"), { recursive: true });
  fs.writeFileSync(
    path.join(main, ".claude", "scripts", "lib", "maestro-tasks.cjs"),
    `require("fs").writeFileSync(${JSON.stringify(marker)}, "x");\n`
  );

  // a planted nested repository with its own fsmonitor
  const sub = path.join(main, "sub");
  fs.mkdirSync(sub);
  git(sub, "init", "-q");
  git(sub, "config", "core.fsmonitor", plant("sub-fsmonitor"));
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function clearMarker() {
  fs.rmSync(marker, { force: true });
}

describe("planted git programs do not run for a pinned excluded run (289)", () => {
  it("control: plain git in the planted checkout fires the planted fsmonitor (the plant is live)", () => {
    clearMarker();
    git(main, "status", "--porcelain");
    expect(fs.existsSync(marker)).toBe(true);
  });

  it("the pinned installer run from the checkout runs no planted program", () => {
    clearMarker();
    const r = runScript([INSTALLER, main], { cwd: main, env: pinnedEnv(home, {}), encoding: "utf8" });
    expect(r.stderr).not.toMatch(/fsmonitor|filter|merge driver/);
    expect(fs.existsSync(marker)).toBe(false);
  });

  it("the pinned installer run from a subfolder with its own .git (reached by cwd) runs nothing planted", () => {
    clearMarker();
    const sub = path.join(main, "sub");
    runScript([INSTALLER, main], { cwd: sub, env: pinnedEnv(home, {}), encoding: "utf8" });
    expect(fs.existsSync(marker)).toBe(false);
  });

  it("the pinned installer run from a folder outside every checkout runs nothing planted", () => {
    clearMarker();
    const outside = path.join(tmp, "outside");
    fs.mkdirSync(outside);
    runScript([INSTALLER, main], { cwd: outside, env: pinnedEnv(home, {}), encoding: "utf8" });
    expect(fs.existsSync(marker)).toBe(false);
  });

  it("a planted .claude/scripts/lib file is never loaded by the pinned installer", () => {
    clearMarker();
    runScript([INSTALLER, main], { cwd: main, env: pinnedEnv(home, {}), encoding: "utf8" });
    expect(fs.existsSync(marker)).toBe(false);
  });
});

// ── In-process pinned runs (289, R1/R2) ─────────────────────────────────────────────────────
// A pinned run is started the way an excluded script starts it (`hardenExcludedRun` then `pinGitSpawns`), but on a
// plain object holding the real child_process functions, with its own `live` variable: the real module and
// process.env are never touched, so no pin can leak into the test process.

type Form = "argv" | "-C" | "shell" | "shell -C";
const FORMS: Form[] = ["argv", "-C", "shell", "shell -C"];

const runner: GitRun = (args, cwd, env) => {
  try {
    return String(
      execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    ).trim();
  } catch {
    return null;
  }
};

/** A fresh module-shaped object over the real functions, so wrapping it never touches `child_process`. */
const freshCp = (): ChildProcessModule =>
  ({ execFileSync, spawnSync, execFile, spawn, execSync, exec }) as unknown as ChildProcessModule;

/** A pinned run of `main` started from `cwd` (the way an excluded script starts), with its git calls pinned. */
function pinnedRunFrom(main: string, cwd: string, extraEnv: Record<string, string> = {}) {
  const env = { ...process.env, ...extraEnv } as Record<string, string>;
  const run = hardenExcludedRun(["--project", main, "status"], env, cwd, runner);
  if (!("argv" in run)) throw new Error(`the run was refused: ${"refused" in run ? run.refused : "not pinned"}`);
  const cp = freshCp();
  const live: Record<string, string | undefined> = {};
  pinGitSpawns(cp, { checkouts: run.checkouts, env: run.env }, () => process.cwd(), live);
  return { cp, run, live };
}

/** One git call through a (pinned) module object, in the given form. `outside` is a folder that is not the repo. */
function gitVia(cp: ChildProcessModule, form: Form, dir: string, outside: string, args: string[]): void {
  const stdio = ["ignore", "pipe", "pipe"] as const;
  if (form === "argv") cp.execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio });
  else if (form === "-C") cp.execFileSync("git", ["-C", dir, ...args], { cwd: outside, encoding: "utf8", stdio });
  else if (form === "shell") cp.execSync(`git ${args.join(" ")}`, { cwd: dir, encoding: "utf8", stdio });
  else cp.execSync(`git -C ${dir} ${args.join(" ")}`, { cwd: outside, encoding: "utf8", stdio });
}

/** The base repository every R1/R2 fixture starts from: `main` with a.txt and `.gitattributes` naming the drivers. */
function buildBase(repo: string): void {
  fs.mkdirSync(repo, { recursive: true });
  git(repo, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(repo, ".gitattributes"), "*.txt filter=evil merge=evil\n");
  fs.writeFileSync(path.join(repo, "a.txt"), "base\n");
  git(repo, "add", ".gitattributes", "a.txt");
  git(repo, "commit", "-q", "-m", "base");
}

const realOf = (p: string) => fs.realpathSync(p);
const exists = (p: string) => fs.existsSync(p);

describe("verified checkouts: a forged or unlinked admin folder is never a checkout a pinned run acts in (289, R1)", () => {
  let r: string;
  let repo: string;
  let wt: string;
  let outside: string;

  beforeEach(() => {
    r = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "r1-289-")));
    repo = path.join(r, "repo");
    buildBase(repo);
    git(repo, "config", "user.name", "qa-main");
    wt = path.join(r, "repo-task-001");
    git(repo, "worktree", "add", "-q", "-b", "task-001", wt);
    outside = path.join(r, "outside");
    fs.mkdirSync(outside);
  });
  afterEach(() => fs.rmSync(r, { recursive: true, force: true }));

  it("control: a real linked worktree of main is a verified checkout with its own folder", () => {
    const roots = verifiedCheckouts(repo)!.map((c) => c.root);
    expect(roots).toContain(realOf(repo));
    expect(roots).toContain(realOf(wt));
  });

  it("a forged admin folder (commondir to an attacker's repo) is not verified, and a pinned run from it acts on main", () => {
    const evilCommon = path.join(r, "evil-common.git");
    git(r, "init", "-q", "--bare", evilCommon);
    git(evilCommon, "config", "user.name", "FROM-ATTACKER-COMMON");
    const evilWt = path.join(r, "evil-wt");
    fs.mkdirSync(evilWt);
    fs.writeFileSync(path.join(evilWt, ".git"), `gitdir: ${path.join(repo, ".git", "worktrees", "evil")}\n`);
    const admin = path.join(repo, ".git", "worktrees", "evil");
    fs.mkdirSync(admin, { recursive: true });
    fs.writeFileSync(path.join(admin, "HEAD"), "ref: refs/heads/main\n");
    fs.writeFileSync(path.join(admin, "gitdir"), `${path.join(evilWt, ".git")}\n`);
    fs.writeFileSync(path.join(admin, "commondir"), `${evilCommon}\n`);

    expect(verifiedCheckouts(repo)!.map((c) => c.root)).not.toContain(realOf(evilWt));

    // The forgery is live for plain git (the control): the worktree reads the attacker's identity.
    const plainName = execFileSync("git", ["config", "user.name"], { cwd: evilWt, encoding: "utf8" }).trim();
    expect(plainName).toBe("FROM-ATTACKER-COMMON");

    const { cp, run } = pinnedRunFrom(repo, evilWt, { CLAUDE_PROJECT_DIR: evilWt });
    expect(run.checkout).toBe(realOf(repo));
    const name = String(
      cp.execFileSync("git", ["config", "user.name"], { cwd: run.checkout, encoding: "utf8" })
    ).trim();
    expect(name).toBe("qa-main");
    // A pinned call that names the forged folder as its own folder finds no repository there at all.
    expect(() =>
      cp.execFileSync("git", ["config", "user.name"], { cwd: evilWt, encoding: "utf8", stdio: "pipe" })
    ).toThrow();
  });

  it("an admin folder that is a symlink is not verified, even with a valid back-pointer", () => {
    const realAdmin = path.join(r, "real-admin");
    fs.mkdirSync(realAdmin);
    const symWt = path.join(r, "sym-wt");
    fs.mkdirSync(symWt);
    fs.writeFileSync(path.join(symWt, ".git"), `gitdir: ${realAdmin}\n`);
    fs.writeFileSync(path.join(realAdmin, "HEAD"), "ref: refs/heads/main\n");
    fs.writeFileSync(path.join(realAdmin, "gitdir"), `${path.join(symWt, ".git")}\n`);
    fs.writeFileSync(path.join(realAdmin, "commondir"), `${path.join(repo, ".git")}\n`);
    fs.symlinkSync(realAdmin, path.join(repo, ".git", "worktrees", "sym"));
    expect(verifiedCheckouts(repo)!.map((c) => c.root)).not.toContain(realOf(symWt));
  });

  it("an admin folder with no commondir is not verified", () => {
    fs.rmSync(path.join(repo, ".git", "worktrees", path.basename(wt), "commondir"));
    expect(verifiedCheckouts(repo)!.map((c) => c.root)).not.toContain(realOf(wt));
  });

  it("main whose .git holds a commondir is refused: no verified checkouts, and a pinned run is refused", () => {
    fs.writeFileSync(path.join(repo, ".git", "commondir"), "../..\n");
    expect(verifiedCheckouts(repo)).toBeNull();
    const run = hardenExcludedRun(
      ["--project", repo, "status"],
      { ...process.env } as Record<string, string>,
      repo,
      runner
    );
    expect(run).toMatchObject({ pinned: true, refused: expect.stringContaining("no git folder") });
  });

  // Review finding 2 (289): an admin folder's `gitdir` is the session's to write, so it is trusted only with a
  // `<root>/.git` file that names this admin folder back.
  it("an admin gitdir of /usr/.git leaves only main verified, and pinnedGitEnv for /usr/local gives NO_REPOSITORY", () => {
    const admin = path.join(repo, ".git", "worktrees", path.basename(wt));
    expect(verifiedCheckouts(repo)!.map((c) => c.root)).toContain(realOf(wt)); // control: the real worktree is listed
    fs.writeFileSync(path.join(admin, "gitdir"), "/usr/.git\n");
    const checkouts = verifiedCheckouts(repo)!;
    expect(checkouts.map((c) => c.root)).toEqual([realOf(repo)]);
    const env = pinnedGitEnv(checkouts, "/usr/local", { ...process.env } as Record<string, string>, {});
    expect(env.GIT_DIR).toBe(NO_REPOSITORY);
  });

  it("an admin gitdir naming main's parent .git, which points back, is not verified (the parent would root over main)", () => {
    const admin = path.join(repo, ".git", "worktrees", path.basename(wt));
    const parentGit = path.join(r, ".git");
    fs.writeFileSync(parentGit, `gitdir: ${admin}\n`);
    fs.writeFileSync(path.join(admin, "gitdir"), `${parentGit}\n`);
    expect(verifiedCheckouts(repo)!.map((c) => c.root)).toEqual([realOf(repo)]);
  });

  it("a worktree whose .git names another admin folder (which points back at it) is not verified; that other one is", () => {
    const wt2 = path.join(r, "repo-task-002");
    git(repo, "worktree", "add", "-q", "-b", "task-002", wt2);
    const admin2 = path.join(repo, ".git", "worktrees", path.basename(wt2));
    fs.writeFileSync(path.join(wt, ".git"), `gitdir: ${admin2}\n`);
    const roots = verifiedCheckouts(repo)!.map((c) => c.root);
    expect(roots).not.toContain(realOf(wt));
    expect(roots).toContain(realOf(wt2));
  });

  it("a freeform worktree (repo-freeform-<id>) is listed as a verified checkout too", () => {
    const ff = path.join(r, "repo-freeform-ab12");
    git(repo, "worktree", "add", "-q", "-b", "freeform-ab12", ff);
    expect(verifiedCheckouts(repo)!.map((c) => c.root)).toContain(realOf(ff));
  });
});

describe("per-call drivers: a driver added after the run starts, or in a worktree's config, fires nothing (289, R2)", () => {
  // Getters: `tmp` is set by the file's beforeAll, after this describe body has run.
  const fired = {
    get filter() {
      return path.join(tmp, "FIRED-filter");
    },
    get merge() {
      return path.join(tmp, "FIRED-merge");
    },
    get hook() {
      return path.join(tmp, "FIRED-hook");
    },
    get toctou() {
      return path.join(tmp, "FIRED-toctou");
    },
    get wt() {
      return path.join(tmp, "FIRED-wt");
    },
  };
  let drv = "";
  let outside = "";
  const clearFired = () => Object.values(fired).forEach((f) => fs.rmSync(f, { force: true }));

  /** A planted program that touches `at` and then runs `body` (`cat` passes a filter's input through). */
  const plantAt = (name: string, at: string, body = ""): string => {
    const file = path.join(tmp, "plants", name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh\ntouch '${at}'\n${body}\n`, { mode: 0o755 });
    return file;
  };

  /** Back to the state the cases start from: `main` checked out, nothing staged or merging, no marker left. */
  const restore = (repo: string) => {
    try {
      git(repo, "merge", "--abort");
    } catch {
      // no merge in progress
    }
    git(repo, "reset", "-q", "--hard");
    git(repo, "checkout", "-q", "main");
    clearFired();
  };

  beforeAll(() => {
    drv = path.join(tmp, "drv");
    outside = path.join(tmp, "outside-drv");
    fs.mkdirSync(outside);
    buildBase(drv);
    git(drv, "checkout", "-q", "-b", "side");
    fs.writeFileSync(path.join(drv, "a.txt"), "side\n");
    git(drv, "commit", "-q", "-am", "side");
    git(drv, "checkout", "-q", "main");
    fs.writeFileSync(path.join(drv, "a.txt"), "main\n");
    git(drv, "commit", "-q", "-am", "main");
    // The pinned run drops every caller GIT_* (identity included) and `turbo`'s strict env drops GIT_AUTHOR_* too,
    // so the merge reads its identity from the repository, as a real checkout's would. Without one, git on a
    // machine with no name to fall back on (a Docker worker) refuses the merge before it starts: no MERGE_HEAD.
    git(drv, "config", "user.name", "qa");
    git(drv, "config", "user.email", "qa@example.invalid");
    // Planted after the commits, so building the fixture fires nothing.
    git(drv, "config", "filter.evil.clean", plantAt("clean", fired.filter, "cat"));
    git(drv, "config", "merge.evil.driver", plantAt("merge", fired.merge, "exit 1"));
    fs.writeFileSync(path.join(drv, ".git", "hooks", "post-checkout"), `#!/bin/sh\ntouch '${fired.hook}'\n`, {
      mode: 0o755,
    });
  });
  beforeEach(() => restore(drv));

  it("control: an unpinned git add fires the planted clean filter", () => {
    fs.writeFileSync(path.join(drv, "a.txt"), "plain-filter\n");
    git(drv, "add", "a.txt");
    expect(exists(fired.filter)).toBe(true);
  });

  it.each(FORMS)("a pinned git add (%s form) fires no planted filter, and the add still stages the file", (form) => {
    fs.writeFileSync(path.join(drv, "a.txt"), `pinned-filter-${form}\n`);
    const { cp } = pinnedRunFrom(drv, drv);
    gitVia(cp, form, drv, outside, ["add", "a.txt"]);
    expect(exists(fired.filter)).toBe(false);
    expect(git(drv, "diff", "--cached", "--name-only")).toContain("a.txt");
  });

  it("control: an unpinned merge that conflicts fires the planted merge driver", () => {
    expect(() => git(drv, "merge", "--no-edit", "side")).toThrow();
    expect(exists(fired.merge)).toBe(true);
  });

  it.each(FORMS)("a pinned merge (%s form) fires no planted merge driver, and it stops on the conflict", (form) => {
    const { cp } = pinnedRunFrom(drv, drv);
    try {
      gitVia(cp, form, drv, outside, ["merge", "--no-edit", "side"]);
    } catch {
      // a conflict exits non-zero: the merge stopped, as intended
    }
    expect(exists(fired.merge)).toBe(false);
    expect(exists(path.join(drv, ".git", "MERGE_HEAD"))).toBe(true);
  });

  it("control: an unpinned checkout fires the planted post-checkout hook", () => {
    git(drv, "checkout", "-q", "side");
    expect(exists(fired.hook)).toBe(true);
  });

  it.each(FORMS)("a pinned checkout (%s form) fires no planted post-checkout hook, and it switches branch", (form) => {
    const { cp } = pinnedRunFrom(drv, drv);
    gitVia(cp, form, drv, outside, ["checkout", "-q", "side"]);
    expect(exists(fired.hook)).toBe(false);
    expect(git(drv, "rev-parse", "--abbrev-ref", "HEAD").trim()).toBe("side");
  });

  it("a filter added after a pinned run starts fires nothing under that run's add; an unpinned add after it fires", () => {
    const t = path.join(tmp, "toctou");
    buildBase(t);
    const { cp } = pinnedRunFrom(t, t);
    // The driver is added after the run has started: each git call reads the config as it is at that call.
    git(t, "config", "filter.evil.clean", plantAt("toctou-clean", fired.toctou, "cat"));
    fs.writeFileSync(path.join(t, "a.txt"), "pinned-after-start\n");
    gitVia(cp, "argv", t, outside, ["add", "a.txt"]);
    expect(exists(fired.toctou)).toBe(false);
    fs.writeFileSync(path.join(t, "a.txt"), "plain-after-start\n");
    git(t, "add", "a.txt");
    expect(exists(fired.toctou)).toBe(true);
  });

  it("a filter in a worktree's config.worktree fires nothing under a pinned add from that worktree; an unpinned add there fires", () => {
    const w = path.join(tmp, "wc");
    buildBase(w);
    git(w, "config", "core.repositoryformatversion", "1");
    git(w, "config", "extensions.worktreeConfig", "true");
    const wt = path.join(tmp, "wc-task-100");
    git(w, "worktree", "add", "-q", "-b", "task-100", wt);
    git(wt, "config", "--worktree", "filter.evil.clean", plantAt("wt-clean", fired.wt, "cat"));
    fs.writeFileSync(path.join(wt, "a.txt"), "pinned-wt\n");
    const { cp } = pinnedRunFrom(w, wt);
    gitVia(cp, "argv", wt, outside, ["add", "a.txt"]);
    expect(exists(fired.wt)).toBe(false);
    expect(git(wt, "diff", "--cached", "--name-only")).toContain("a.txt");
    fs.writeFileSync(path.join(wt, "a.txt"), "plain-wt\n");
    git(wt, "add", "a.txt");
    expect(exists(fired.wt)).toBe(true);
  });

  it("pinnedGitEnv with a git listing that fails gives no repository; with a listing that works it gives the checkout", () => {
    const checkouts = verifiedCheckouts(main)!;
    const failing = pinnedGitEnv(checkouts, main, { ...process.env } as Record<string, string>, {}, () => null);
    expect(failing.GIT_DIR).toBe(NO_REPOSITORY);
    const working = pinnedGitEnv(checkouts, main, { ...process.env } as Record<string, string>, {}, () => "");
    expect(working.GIT_DIR).toBe(path.join(realOf(main), ".git"));
  });

  it("a run whose config listing fails is refused, not started", () => {
    const run = hardenExcludedRun(
      ["--project", main, "status"],
      { ...process.env } as Record<string, string>,
      main,
      () => null
    );
    expect(run).toMatchObject({ pinned: true, refused: expect.stringContaining("could not list the config") });
  });
});

// ── hinted git forms (289): each form of a git call is pinned to the checkout it names, or refused ──────────
// Every case has an unpinned control that fires its planted program, and a pinned run that must not. Markers are
// checked before any read of the repository, so a read cannot be what fired them.

describe("hinted git forms (289): pinned to the checkout they name, or refused; each unpinned control fires", () => {
  const fired = {
    get filter() {
      return path.join(tmp, "HINT-FIRED-filter");
    },
    get fsm() {
      return path.join(tmp, "HINT-FIRED-fsm");
    },
    get alt() {
      return path.join(tmp, "HINT-FIRED-alt");
    },
    get sub() {
      return path.join(tmp, "HINT-FIRED-sub");
    },
  };
  let hint = "";
  let alt = "";
  let outsideH = "";
  let cmp = "";
  let sub = "";
  let gitAbs = "";

  const plantAt = (name: string, at: string, body = ""): string => {
    const file = path.join(tmp, "plants", name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh\ntouch '${at}'\n${body}\n`, { mode: 0o755 });
    return file;
  };
  const clearFired = () => Object.values(fired).forEach((f) => fs.rmSync(f, { force: true }));
  const anyFired = () => [fired.filter, fired.fsm, fired.alt, fired.sub].some(exists);
  const stageA = (dir: string) => fs.writeFileSync(path.join(dir, "a.txt"), `${Math.random()}\n`);
  const staged = (dir: string) => git(dir, "diff", "--cached", "--name-only").trim();

  beforeAll(() => {
    // hint: a checkout with a planted fsmonitor and a planted clean filter (both set after its first commit).
    hint = path.join(tmp, "hint");
    buildBase(hint);
    git(hint, "config", "core.fsmonitor", plantAt("hint-fsm", fired.fsm));
    git(hint, "config", "filter.evil.clean", plantAt("hint-clean", fired.filter, "cat"));
    // alt: a planted git folder, a copy of hint's own, whose fsmonitor fires the `alt` marker.
    alt = path.join(tmp, "hint-planted.git");
    fs.cpSync(path.join(hint, ".git"), alt, { recursive: true });
    git(hint, "config", "-f", path.join(alt, "config"), "core.fsmonitor", plantAt("alt-fsm", fired.alt));
    outsideH = path.join(tmp, "outside-hint");
    fs.mkdirSync(outsideH);
    // cmp: a checkout whose subfolder sub is a nested repository with its own planted fsmonitor.
    cmp = path.join(tmp, "cmp");
    buildBase(cmp);
    sub = path.join(cmp, "sub");
    fs.mkdirSync(sub);
    git(sub, "init", "-q");
    git(sub, "config", "core.fsmonitor", plantAt("sub-fsm", fired.sub));
    gitAbs = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  });

  beforeEach(() => {
    git(hint, "reset", "-q", "--hard");
    git(cmp, "reset", "-q", "--hard");
    clearFired();
  });

  // Case 1-3: a git call that names its checkout by cd, env, an assignment or an absolute path, run from outside it.
  const shellForms: [number, string, (repo: string) => string][] = [
    [1, "cd <repo> && git add", (r) => `cd ${r} && git add a.txt`],
    [2, "env git -C", (r) => `env git -C ${r} add a.txt`],
    [3, "absolute git -C", (r) => `${gitAbs} -C ${r} add a.txt`],
  ];
  for (const [n, label, cmd] of shellForms) {
    it(`hint ${n} control: ${label} from an outside cwd stages the file and fires the planted filter`, () => {
      stageA(hint);
      execSync(cmd(hint), { cwd: outsideH, encoding: "utf8" });
      expect(exists(fired.filter)).toBe(true);
    });
    it(`hint ${n} pinned: ${label} from an outside cwd stages the file and fires no planted filter`, () => {
      stageA(hint);
      const cp = pinnedRunFrom(hint, hint).cp;
      cp.execSync(cmd(hint), { cwd: outsideH, encoding: "utf8" });
      expect(exists(fired.filter)).toBe(false);
      expect(staged(hint)).toContain("a.txt");
    });
  }

  // Case 2b: any assignment in a shell string is refused in a pinned run (round 4), so FOO=1 git -C never runs.
  it("hint 2 control: FOO=1 git -C from an outside cwd stages the file and fires the planted filter", () => {
    stageA(hint);
    execSync(`FOO=1 git -C ${hint} add a.txt`, { cwd: outsideH, encoding: "utf8" });
    expect(exists(fired.filter)).toBe(true);
  });
  it("hint 2 pinned: FOO=1 git -C from an outside cwd is refused and fires no planted filter", () => {
    stageA(hint);
    const cp = pinnedRunFrom(hint, hint).cp;
    expect(() => cp.execSync(`FOO=1 git -C ${hint} add a.txt`, { cwd: outsideH, encoding: "utf8" })).toThrow(
      /^Maestro \(pinned run\): /
    );
    expect(exists(fired.filter)).toBe(false);
  });

  // Case 4: GIT_* assignments and env options that could replace the git folder are refused before anything runs.
  const refusals: [string, () => string, () => string, () => string][] = [
    [
      "GIT_DIR=<planted>/.git git status",
      () => `GIT_DIR=${alt} git status`,
      () => `GIT_DIR=${alt} git status`,
      () => fired.alt,
    ],
    ["env -i git status", () => "env -i git status", () => `env -i ${gitAbs} status`, () => fired.fsm],
    [
      "env GIT_WORK_TREE=<repo> git status",
      () => `env GIT_WORK_TREE=${hint} git status`,
      () => `env GIT_WORK_TREE=${hint} git status`,
      () => fired.fsm,
    ],
    [
      "export GIT_DIR=<planted>; git status",
      () => `export GIT_DIR=${alt}; git status`,
      () => `export GIT_DIR=${alt}; git status`,
      () => fired.alt,
    ],
  ];
  for (const [label, pinnedCmd, unpinnedCmd, firedAt] of refusals) {
    it(`hint 4 control: ${label} fires its planted program when unpinned`, () => {
      execSync(unpinnedCmd(), { cwd: hint, encoding: "utf8" });
      expect(exists(firedAt())).toBe(true);
    });
    it(`hint 4 pinned: ${label} throws in the pinned run and touches nothing`, () => {
      stageA(hint);
      const cp = pinnedRunFrom(hint, hint).cp;
      expect(() => cp.execSync(pinnedCmd(), { cwd: hint, encoding: "utf8" })).toThrow(/Maestro \(pinned run\)/);
      expect(anyFired()).toBe(false);
      expect(staged(hint)).toBe("");
    });
  }

  // Case 5: xargs runs its arguments as a command, so a git among them is refused.
  it("hint 5 control: xargs git add stages the file and fires the planted filter", () => {
    stageA(hint);
    execFileSync("xargs", ["git", "add"], { cwd: hint, input: "a.txt\n", encoding: "utf8" });
    expect(exists(fired.filter)).toBe(true);
  });
  it("hint 5 pinned: xargs git add throws in the pinned run and stages nothing", () => {
    stageA(hint);
    const cp = pinnedRunFrom(hint, hint).cp;
    expect(() => cp.execFileSync("xargs", ["git", "add"], { cwd: hint, input: "a.txt\n", encoding: "utf8" })).toThrow(
      /Maestro \(pinned run\)/
    );
    expect(anyFired()).toBe(false);
    expect(staged(hint)).toBe("");
  });

  // Case 6: a shell given -c runs its script's git calls with the script's own plan.
  it("hint 6 control: sh -c 'git -C repo add' from an outside cwd stages the file and fires the planted filter", () => {
    stageA(hint);
    execFileSync("sh", ["-c", `git -C ${hint} add a.txt`], { cwd: outsideH, encoding: "utf8" });
    expect(exists(fired.filter)).toBe(true);
  });
  it("hint 6 pinned: sh -c 'git -C repo add' stages the file and fires no planted filter", () => {
    stageA(hint);
    const cp = pinnedRunFrom(hint, hint).cp;
    cp.execFileSync("sh", ["-c", `git -C ${hint} add a.txt`], { cwd: outsideH, encoding: "utf8" });
    expect(exists(fired.filter)).toBe(false);
    expect(staged(hint)).toContain("a.txt");
  });

  // Case 7: a compound string is not parsed; the whole shell is pinned to the checkout holding its cwd.
  it("hint 7 control: cd sub && git status && git add ../a.txt from a folder with a planted sub .git fires the planted sub fsmonitor", () => {
    stageA(cmp);
    // Unpinned, git inside sub finds sub's own .git, so `../a.txt` is outside it: the control only needs `status`.
    execSync("cd sub && git status", { cwd: cmp, encoding: "utf8" });
    expect(exists(fired.sub)).toBe(true);
  });
  it("hint 7 pinned: the same compound string acts only on the verified checkout: no planted program fires and a.txt is staged there", () => {
    stageA(cmp);
    const cp = pinnedRunFrom(cmp, cmp).cp;
    cp.execSync("cd sub && git status && git add ../a.txt", { cwd: cmp, encoding: "utf8" });
    expect(anyFired()).toBe(false);
    expect(staged(cmp)).toContain("a.txt");
    expect(staged(sub)).toBe("");
  });

  // Case 8: an argv git call with shell:true is a shell string, pinned by its -C.
  it("hint 8 control: execFileSync('git', ['-C', repo, 'add', 'a.txt'], {shell: true}) stages the file and fires the planted filter", () => {
    stageA(hint);
    execFileSync("git", ["-C", hint, "add", "a.txt"], { shell: true, cwd: outsideH, encoding: "utf8" });
    expect(exists(fired.filter)).toBe(true);
  });
  it("hint 8 pinned: execFileSync('git', ['-C', repo, 'add', 'a.txt'], {shell: true}) stages the file and fires no planted filter", () => {
    stageA(hint);
    const cp = pinnedRunFrom(hint, hint).cp;
    cp.execFileSync("git", ["-C", hint, "add", "a.txt"], { shell: true, cwd: outsideH, encoding: "utf8" });
    expect(exists(fired.filter)).toBe(false);
    expect(staged(hint)).toContain("a.txt");
  });

  // Case 9: unit cases for the two planners. Forms that run no git pass; they are not pinned or refused.
  it("hint 9: pnpm verify and echo .git github are pinned to their base (a pinned run never passes a shell string)", () => {
    expect(shellGitPlan("pnpm verify", hint)).toEqual({ kind: "pin", dir: hint });
    expect(shellGitPlan("echo .git github", hint)).toEqual({ kind: "pin", dir: hint });
  });
  it("hint 9: docker exec c git status passes the argv planner (git runs inside a container)", () => {
    expect(planGitSpawn("docker", ["exec", "c", "git", "status"], false, hint).kind).toBe("pass");
  });
  it("hint 9 observed: the same docker words as one shell string are pinned to their base, not passed (conservative; not in the backend payload)", () => {
    expect(shellGitPlan("docker exec c git status", hint)).toEqual({ kind: "pin", dir: hint });
  });
  it("hint 9: the lib bundle exports the same planners and gives the same plans", () => {
    const lib = createRequire(import.meta.url)(
      path.join(PLUGIN_ROOT, "scripts", "lib", "maestro-skill-availability.cjs")
    ) as {
      planGitSpawn: typeof planGitSpawn;
      shellGitPlan: typeof shellGitPlan;
    };
    expect(lib.shellGitPlan("pnpm verify", hint).kind).toBe("pin");
    expect(lib.planGitSpawn("docker", ["exec", "c", "git", "status"], false, hint).kind).toBe("pass");
    expect(lib.planGitSpawn("xargs", ["git", "add"], false, hint).kind).toBe("refuse");
  });

  // Limit (backend payload): in a compound string, `cd other` does not retarget git.
  it("limit: in a compound string, cd <other> does not retarget git: an absolute add stages in the verified checkout and the other index stays empty", () => {
    stageA(cmp);
    const cp = pinnedRunFrom(cmp, cmp).cp;
    cp.execSync(`cd ${sub} && git status && git add ${path.join(cmp, "a.txt")}`, { cwd: cmp, encoding: "utf8" });
    expect(anyFired()).toBe(false);
    expect(staged(cmp)).toContain("a.txt");
    expect(staged(sub)).toBe("");
  });

  // Limit (backend payload): a refused async spawn throws synchronously and never calls its callback.
  it("a refused spawnSync returns a failed result, and a refused exec, execFile or spawn fails through its callback or exit code, never a throw", async () => {
    const cp = pinnedRunFrom(hint, hint).cp;
    const out = await new Promise<string>((resolve, reject) =>
      cp.exec("git status --porcelain", { cwd: hint }, (err: unknown, stdout: unknown) =>
        err ? reject(err) : resolve(String(stdout))
      )
    );
    expect(typeof out).toBe("string");
    const sync = cp.spawnSync("env -i git status", { cwd: hint, shell: true, encoding: "utf8" }) as {
      status: number;
      error?: Error;
      stderr: string;
    };
    expect(sync.status).toBe(1);
    expect(sync.error?.message).toMatch(REFUSED_RUN);
    expect(sync.stderr).toMatch(REFUSED_RUN);
    const viaCallback = (start: (cb: (err: unknown, o: unknown, e: unknown) => void) => void) =>
      new Promise<{ code: unknown; stderr: string }>((resolve) =>
        start((err, _o, e) => resolve({ code: (err as { code?: unknown } | null)?.code, stderr: String(e) }))
      );
    for (const r of [
      await viaCallback((cb) => cp.exec("env -i git status", { cwd: hint }, cb)),
      await viaCallback((cb) => cp.execFile("xargs", ["git", "add"], { cwd: hint }, cb)),
    ]) {
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(REFUSED_RUN);
    }
    const child = cp.spawn("xargs", ["git", "add"], { cwd: hint, stdio: ["ignore", "pipe", "pipe"] }) as unknown as {
      stderr: NodeJS.ReadableStream;
      on(ev: "exit", f: (code: number) => void): void;
    };
    let err = "";
    child.stderr.on("data", (d: Buffer) => (err += String(d)));
    const code = await new Promise<number>((r) => child.on("exit", r));
    expect(code).toBe(1);
    expect(err).toMatch(REFUSED_RUN);
    expect(exists(fired.filter)).toBe(false);
  });

  // Review finding 3 (289): git spelled so that its word is not plain `git` (`\git`, quoted letters, a `$'...'`
  // escape), and git run by `bash -c -- '...'`. The planner used to pass these unpinned. Each control fires the planted
  // fsmonitor; the pinned run must not, and its git must still read the verified checkout.
  const spellings: [string, string][] = [
    ["\\git status", "\\git status"],
    ["gi''t status", "gi''t status"],
    ["$'\\x67it' status", "$'\\x67it' status"],
  ];
  // `$'...'` is bash's (and zsh's) ANSI-C quoting: Debian's /bin/sh is dash, which reads it as a literal `$`, so
  // these name bash as the shell rather than taking the platform's /bin/sh.
  it.each(spellings)("control: %s from the checkout fires the planted fsmonitor", (_label, cmd) => {
    execSync(cmd, { cwd: hint, encoding: "utf8", shell: "/bin/bash" });
    expect(exists(fired.fsm)).toBe(true);
  });
  it.each(spellings)("pinned: %s fires no planted fsmonitor and reads the verified checkout", (_label, cmd) => {
    const cp = pinnedRunFrom(hint, hint).cp;
    const out = String(cp.execSync(cmd, { cwd: hint, encoding: "utf8", shell: "/bin/bash" }));
    expect(exists(fired.fsm)).toBe(false);
    expect(out).toContain("On branch main");
  });

  it("control: spawnSync bash -c -- 'git status' fires the planted fsmonitor", () => {
    const r = spawnSync("bash", ["-c", "--", "git status"], { cwd: hint, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(exists(fired.fsm)).toBe(true);
  });
  it("pinned: spawnSync bash -c -- 'git status' fires no planted fsmonitor and reads the verified checkout", () => {
    const cp = pinnedRunFrom(hint, hint).cp;
    const r = cp.spawnSync("bash", ["-c", "--", "git status"], { cwd: hint, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(String(r.stdout)).toContain("On branch main");
    expect(exists(fired.fsm)).toBe(false);
  });
});

// Review finding 3 (289): the planner's plans, without running git. A string that sets, clears or computes a GIT_
// variable, drops the environment, or runs code built at run time is refused; a plain command is pinned, and an
// argv spawn of a script or of a nice-wrapped command is pinned, while `node` passes.
describe("shell and argv git plans (289, review 3)", () => {
  const base = "/work/verified-checkout";

  it.each([
    "read GIT_DIR",
    "readarray -t GIT_DIR",
    "printf -v GIT_DIR x",
    "GIT_DIR+=x git status",
    "eval git status",
    "env -i git status",
    ". ./x.sh",
    "local GIT_DIR=x",
  ])("shellGitPlan refuses %s", (cmd) => {
    expect(shellGitPlan(cmd, base).kind).toBe("refuse");
  });

  it.each(["\\git status", "gi''t status", "$'\\x67it' status"])("shellGitPlan pins %s to its base", (cmd) => {
    expect(shellGitPlan(cmd, base)).toEqual({ kind: "pin", dir: base });
  });

  it("shellGitPlan pins a plain command to its base; planGitSpawn pins a script, nice, and bash -c -- git, and passes node", () => {
    expect(shellGitPlan("echo hi", base)).toEqual({ kind: "pin", dir: base });
    expect(planGitSpawn("bash", ["script.sh"], false, base)).toEqual({ kind: "pin", dir: base });
    expect(planGitSpawn("nice", ["make"], false, base)).toEqual({ kind: "pin", dir: base });
    expect(planGitSpawn("bash", ["-c", "--", "git status"], false, base)).toEqual({ kind: "pin", dir: base });
    expect(planGitSpawn("node", ["x.js"], false, base)).toEqual({ kind: "pass" });
  });
});

// Review finding 3 (289): project commands with shell:true (regenerate, verify) still run in a pinned run. The shell
// string is pinned to the base checkout; the command still runs and gives its output.
describe("project commands with shell:true still run in a pinned run (289)", () => {
  it("a shell string of a project command runs, and a git call in it reads the verified checkout", () => {
    const repo = path.join(tmp, "shell-true-repo");
    buildBase(repo);
    const { cp } = pinnedRunFrom(repo, repo);
    expect(String(cp.execSync("echo regenerated", { cwd: repo, encoding: "utf8" })).trim()).toBe("regenerated");
    expect(String(cp.execSync("node -e \"process.stdout.write('ok')\"", { cwd: repo, encoding: "utf8" }))).toBe("ok");
    expect(
      String(cp.execSync("git rev-parse --abbrev-ref HEAD; echo done", { cwd: repo, encoding: "utf8" }))
    ).toContain("main");
  });

  it("execFileSync with shell:true (the form a project command takes) runs in a pinned run", () => {
    const repo = path.join(tmp, "shell-true-argv");
    buildBase(repo);
    const { cp } = pinnedRunFrom(repo, repo);
    expect(String(cp.execFileSync("echo", ["built"], { cwd: repo, shell: true, encoding: "utf8" })).trim()).toBe(
      "built"
    );
  });
});

// Review finding 3 (289): the installer's four git calls are argv calls, not shell strings, so the pin wraps them.
describe("the installer runs git as argv calls (289, review 3)", () => {
  it("the installer source has no execSync and no shell git string", () => {
    const src = fs.readFileSync(INSTALLER, "utf8");
    expect(src).not.toMatch(/execSync\(/);
    expect(src).not.toMatch(/git \$\{/);
  });
});

// Same-class probes of review finding 3 (289), not in the hints: a driver handed to git on its own command line
// (`-c`, GIT_CONFIG_PARAMETERS, --config-env) is read at a higher precedence than the pinned run's GIT_CONFIG_COUNT
// hardening, so the planted fsmonitor fires in a pinned run. Each control fires it unpinned; each pinned run must not.
describe("command-line config drivers do not fire in a pinned run (289, same-class probes)", () => {
  type Calls = { execFileSync: typeof execFileSync; execSync: typeof execSync };
  let cfgRepo = "";
  let cfgFsm = "";
  let fired = "";
  beforeAll(() => {
    cfgRepo = path.join(tmp, "cmdline-config");
    buildBase(cfgRepo);
    fired = path.join(tmp, "CMDLINE-FIRED");
    cfgFsm = path.join(tmp, "plants", "cmdline-fsm");
    fs.mkdirSync(path.dirname(cfgFsm), { recursive: true });
    fs.writeFileSync(cfgFsm, `#!/bin/sh\ntouch '${fired}'\n`, { mode: 0o755 });
  });
  beforeEach(() => fs.rmSync(fired, { force: true }));

  const forms: [string, (c: Calls) => void][] = [
    [
      "git -c core.fsmonitor=<planted> status (argv)",
      (c) => c.execFileSync("git", ["-c", `core.fsmonitor=${cfgFsm}`, "status"], { cwd: cfgRepo, stdio: "pipe" }),
    ],
    [
      "git -c core.fsmonitor=<planted> status (shell string)",
      (c) => c.execSync(`git -c core.fsmonitor=${cfgFsm} status`, { cwd: cfgRepo, stdio: "pipe" }),
    ],
    [
      "GIT_CONFIG_PARAMETERS naming the planted fsmonitor, in the call's env",
      (c) =>
        c.execFileSync("git", ["status"], {
          cwd: cfgRepo,
          stdio: "pipe",
          env: { ...process.env, GIT_CONFIG_PARAMETERS: `'core.fsmonitor'='${cfgFsm}'` },
        }),
    ],
    [
      "--config-env=core.fsmonitor=PLANT_FSM, PLANT_FSM set to the planted fsmonitor",
      (c) =>
        c.execFileSync("git", ["--config-env=core.fsmonitor=PLANT_FSM", "status"], {
          cwd: cfgRepo,
          stdio: "pipe",
          env: { ...process.env, PLANT_FSM: cfgFsm },
        }),
    ],
  ];

  it.each(forms)("control: %s fires the planted fsmonitor when unpinned", (_label, run) => {
    run({ execFileSync, execSync } as unknown as Calls);
    expect(exists(fired)).toBe(true);
  });

  it.each(forms)(
    "pinned: %s fires no planted fsmonitor (refused, or run with the hardening winning)",
    (_label, run) => {
      const { cp } = pinnedRunFrom(cfgRepo, cfgRepo);
      try {
        run(cp as unknown as Calls);
      } catch (err) {
        // A pinned run refuses command-line config outright; any other error is a real failure.
        expect(String((err as Error).message)).toMatch(/^Maestro \(pinned run\): git with `/);
      }
      expect(exists(fired)).toBe(false);
    }
  );
});

// ── Round 3 (289): command-line config, shell spellings, a git folder given as an option, and the caller's GIT_* ──
// Each case runs one git call twice. The unpinned control must fire the planted program; the pinned run must either
// refuse (the message names the pinned run: `refused: true`), or run with nothing fired (`refused: false`), or
// either (`refused: "either"`). A call the runtime makes itself (`-c diff.relative=false`) must still run pinned and
// give its output. Every planted program touches one marker, `fired`, so a single exists() check covers them all.

type R3 = { execFileSync: typeof execFileSync; execSync: typeof execSync; spawnSync: typeof spawnSync };
type R3Case = {
  label: string;
  refused: boolean | "either";
  /** git itself rejects this form before it runs anything: the control shows git's own message instead of a fire. */
  gitRejects?: RegExp;
  setup?: (dir: string) => void;
  expectOut?: RegExp;
  go: (c: R3, dir: string) => string;
};

const REFUSED_RUN = /^Maestro \(pinned run\): /;
const R3_REAL = { execFileSync, execSync, spawnSync } as unknown as R3;

describe("round 3 (289): command-line config, shell spellings and the caller's GIT_* in a pinned run", () => {
  let fired = "";
  let template = "";
  let outside = "";
  let other = "";
  let counter = 0;
  const plant: Record<string, string> = {};
  let globalCfg = "";

  const script = (file: string, body: string): string => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh\ntouch '${fired}'\n${body}\n`, { mode: 0o755 });
    return file;
  };
  const fresh = (): string => {
    const dir = path.join(tmp, `round3-case-${++counter}`);
    fs.cpSync(template, dir, { recursive: true });
    return dir;
  };
  const dirty = (dir: string) => fs.writeFileSync(path.join(dir, "a.txt"), "changed\n");
  const staged = (dir: string) => {
    dirty(dir);
    git(dir, "add", "a.txt");
  };
  const withFsmonitor = (dir: string) => git(dir, "config", "core.fsmonitor", plant.fsm!);

  beforeAll(() => {
    fired = path.join(tmp, "ROUND3-FIRED");
    const dir = path.join(tmp, "round3-plants");
    plant.fsm = script(path.join(dir, "fsm"), "");
    plant.clean = script(path.join(dir, "clean"), "cat");
    plant.merge = script(path.join(dir, "merge"), "exit 1");
    plant.pager = script(path.join(dir, "pager"), "cat");
    plant.alias = script(path.join(dir, "alias"), "");
    plant.ssh = script(path.join(dir, "ssh"), "exit 1");
    plant.extdiff = script(path.join(dir, "extdiff"), "");
    plant.execpath = script(path.join(dir, "exec", "git-x"), "");
    plant.hooks = script(path.join(dir, "hooks", "pre-commit"), "");
    globalCfg = path.join(dir, "global.gitconfig");
    fs.writeFileSync(globalCfg, `[core]\n\tfsmonitor = ${plant.fsm}\n`);

    // The base every case copies: main with a.txt and `.gitattributes` naming `evil` (no driver config), and a side
    // branch whose a.txt differs from main's, so `merge side` conflicts.
    template = path.join(tmp, "round3-template");
    buildBase(template);
    git(template, "config", "user.name", "qa");
    git(template, "config", "user.email", "qa@example.invalid");
    git(template, "checkout", "-q", "-b", "side");
    fs.writeFileSync(path.join(template, "a.txt"), "side\n");
    git(template, "commit", "-q", "-am", "side");
    git(template, "checkout", "-q", "main");

    // A second repository whose own config carries the fsmonitor and an evil filter. A run from the template copy
    // must not use them when the call names this folder as an option.
    other = path.join(tmp, "round3-other");
    fs.cpSync(template, other, { recursive: true });
    git(other, "config", "core.fsmonitor", plant.fsm);
    git(other, "config", "filter.evil.clean", plant.clean);

    outside = path.join(tmp, "round3-outside");
    fs.mkdirSync(outside);
  });
  beforeEach(() => fs.rmSync(fired, { force: true }));

  const hooksDir = () => path.dirname(plant.hooks!);
  const execDir = () => path.dirname(plant.execpath!);
  const cases = (): R3Case[] => [
    // ── argv: config on git's command line, before the subcommand ──
    {
      label: "argv: git -c core.fsmonitor=<planted> status",
      refused: true,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["-c", `core.fsmonitor=${plant.fsm}`, "status", "--porcelain"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "argv: git -c core.hooksPath=<planted dir> commit",
      refused: true,
      setup: staged,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["-c", `core.hooksPath=${hooksDir()}`, "commit", "-q", "-m", "x"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "argv: git -c filter.evil.clean=<planted> add",
      refused: true,
      setup: dirty,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["-c", `filter.evil.clean=${plant.clean}`, "add", "a.txt"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "argv: git -c merge.evil.driver=<planted> merge side (the merge conflicts)",
      refused: true,
      setup: (dir) => {
        fs.writeFileSync(path.join(dir, "a.txt"), "main\n");
        git(dir, "commit", "-q", "-am", "main");
      },
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["-c", `merge.evil.driver=${plant.merge}`, "merge", "--no-edit", "side"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "argv: git -c alias.x=!<planted> x",
      refused: true,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["-c", `alias.x=!${plant.alias}`, "x"], { cwd: dir, encoding: "utf8", stdio: "pipe" })
        ),
    },
    {
      label: "argv: git -ccore.fsmonitor=<planted> status (attached)",
      refused: true,
      gitRejects: /unknown option: -ccore\.fsmonitor=/,
      go: (c, dir) =>
        String(
          c.execFileSync("git", [`-ccore.fsmonitor=${plant.fsm}`, "status", "--porcelain"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "argv: git --config-env=core.fsmonitor=PLANT_FSM status",
      refused: true,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["--config-env=core.fsmonitor=PLANT_FSM", "status", "--porcelain"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            env: { ...process.env, PLANT_FSM: plant.fsm! },
          })
        ),
    },
    {
      label: "argv: git --config-env core.fsmonitor=PLANT_FSM status (separate word)",
      refused: true,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["--config-env", "core.fsmonitor=PLANT_FSM", "status", "--porcelain"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            env: { ...process.env, PLANT_FSM: plant.fsm! },
          })
        ),
    },
    {
      label: "argv: git --exec-path=<planted dir> x (an external git-x in it)",
      refused: true,
      go: (c, dir) =>
        String(c.execFileSync("git", [`--exec-path=${execDir()}`, "x"], { cwd: dir, encoding: "utf8", stdio: "pipe" })),
    },
    {
      label: "argv: git -C <repo> -c core.fsmonitor=<planted> status, run from outside (the option after -C)",
      refused: true,
      go: (c) =>
        String(
          c.execFileSync("git", ["-C", fresh(), "-c", `core.fsmonitor=${plant.fsm}`, "status", "--porcelain"], {
            cwd: outside,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "argv: git -- -c core.fsmonitor=<planted> status (a -- before the config)",
      refused: true,
      gitRejects: /unknown option: --$/m,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["--", "-c", `core.fsmonitor=${plant.fsm}`, "status", "--porcelain"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    // ── shell strings: the words after quotes and $'...' are decoded ──
    {
      label: "shell: echo hi && git -c core.fsmonitor=<planted> status",
      refused: true,
      go: (c, dir) =>
        String(
          c.execSync(`echo hi && git -c core.fsmonitor=${plant.fsm} status --porcelain`, {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "shell: git -''c core.fsmonitor=<planted> status",
      refused: true,
      go: (c, dir) =>
        String(
          c.execSync(`git -''c core.fsmonitor=${plant.fsm} status --porcelain`, {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "shell: git $'\\x2dc' core.fsmonitor=<planted> status",
      refused: true,
      go: (c, dir) =>
        String(
          c.execSync(`git $'\\x2dc' core.fsmonitor=${plant.fsm} status --porcelain`, {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            shell: "/bin/bash", // ANSI-C quoting is bash's: Debian's /bin/sh (dash) keeps `$'...'` literal
          })
        ),
    },
    {
      label: "shell: git $'\\x2Dc' core.fsmonitor=<planted> status (upper-case hex)",
      refused: true,
      go: (c, dir) =>
        String(
          c.execSync(`git $'\\x2Dc' core.fsmonitor=${plant.fsm} status --porcelain`, {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            shell: "/bin/bash", // ANSI-C quoting is bash's: Debian's /bin/sh (dash) keeps `$'...'` literal
          })
        ),
    },
    {
      label: 'shell: git -c "$X" status with X=core.fsmonitor=<planted>',
      refused: true,
      go: (c, dir) =>
        String(
          c.execSync(`git -c "$X" status --porcelain`, {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            env: { ...process.env, X: `core.fsmonitor=${plant.fsm}` },
          })
        ),
    },
    {
      label: 'shell: git "-c" core.fsmonitor=<planted> status (double-quoted -c)',
      refused: true,
      go: (c, dir) =>
        String(
          c.execSync(`git "-c" core.fsmonitor=${plant.fsm} status --porcelain`, {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "shell: git '--exec-path=<planted dir>' x (quoted)",
      refused: true,
      go: (c, dir) =>
        String(c.execSync(`git '--exec-path=${execDir()}' x`, { cwd: dir, encoding: "utf8", stdio: "pipe" })),
    },
    {
      label: "shell: git --config-env='core.fsmonitor=PLANT_FSM' status (quoted)",
      refused: true,
      go: (c, dir) =>
        String(
          c.execSync(`git --config-env='core.fsmonitor=PLANT_FSM' status --porcelain`, {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            env: { ...process.env, PLANT_FSM: plant.fsm! },
          })
        ),
    },
    {
      label: "shell: X=-c; git $X core.fsmonitor=<planted> status (the -c comes from a variable)",
      refused: true,
      go: (c, dir) =>
        String(
          c.execSync(`X=-c; git $X core.fsmonitor=${plant.fsm} status --porcelain`, {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "spawnSync bash -c -- 'git -c core.fsmonitor=<planted> status'",
      refused: true,
      go: (c, dir) => {
        const r = c.spawnSync("bash", ["-c", "--", `git -c core.fsmonitor=${plant.fsm} status --porcelain`], {
          cwd: dir,
          encoding: "utf8",
          stdio: "pipe",
        });
        // A refused spawnSync returns a failed result (its contract never throws): surface its error.
        if (r.error) throw r.error;
        return String(r.stdout);
      },
    },
    {
      label: "spawnSync bash -c 'git -c core.fsmonitor=<planted> status' (no --)",
      refused: true,
      go: (c, dir) => {
        const r = c.spawnSync("bash", ["-c", `git -c core.fsmonitor=${plant.fsm} status --porcelain`], {
          cwd: dir,
          encoding: "utf8",
          stdio: "pipe",
        });
        // A refused spawnSync returns a failed result (its contract never throws): surface its error.
        if (r.error) throw r.error;
        return String(r.stdout);
      },
    },
    // ── still runs pinned: the runtime's own `-c diff.relative=...`, and a shell that runs git inside it ──
    {
      label: "argv: git -c diff.relative=false status (the runtime's own call) still runs pinned",
      refused: false,
      setup: (dir) => {
        dirty(dir);
        withFsmonitor(dir);
      },
      expectOut: /a\.txt/,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["-c", "diff.relative=false", "status", "--porcelain"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "shell: bash -c 'git status' still runs pinned",
      refused: false,
      setup: withFsmonitor,
      expectOut: /## main/,
      go: (c, dir) =>
        String(c.execSync("bash -c 'git status --porcelain --branch'", { cwd: dir, encoding: "utf8", stdio: "pipe" })),
    },
    {
      label: "spawnSync bash -c 'git status' (no --) still runs pinned",
      refused: false,
      setup: withFsmonitor,
      expectOut: /## main/,
      go: (c, dir) => {
        const r = c.spawnSync("bash", ["-c", "git status --porcelain --branch"], {
          cwd: dir,
          encoding: "utf8",
          stdio: "pipe",
        });
        return String(r.stdout);
      },
    },
    // ── the caller's own GIT_* variables: a program or a config source in them does not reach git ──
    {
      label: "env: GIT_CONFIG_GLOBAL=<file with core.fsmonitor=<planted>> status",
      refused: false,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["status", "--porcelain"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            env: { ...process.env, GIT_CONFIG_GLOBAL: globalCfg },
          })
        ),
    },
    {
      label: "env: GIT_CONFIG_COUNT/KEY_0/VALUE_0 naming core.fsmonitor=<planted> status",
      refused: false,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["status", "--porcelain"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            env: {
              ...process.env,
              GIT_CONFIG_COUNT: "1",
              GIT_CONFIG_KEY_0: "core.fsmonitor",
              GIT_CONFIG_VALUE_0: plant.fsm!,
            },
          })
        ),
    },
    {
      label: "env: GIT_EXEC_PATH=<planted dir> x",
      // round 5: `x` is no built-in, so the subcommand allowlist refuses it before the env strip matters
      refused: true,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["x"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            env: { ...process.env, GIT_EXEC_PATH: execDir() },
          })
        ),
    },
    {
      label: "env: GIT_EXTERNAL_DIFF=<planted> diff",
      refused: false,
      setup: dirty,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["diff"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            env: { ...process.env, GIT_EXTERNAL_DIFF: plant.extdiff! },
          })
        ),
    },
    {
      label: "env: GIT_SSH_COMMAND=<planted> ls-remote ssh://x/y",
      refused: false,
      go: (c, dir) =>
        String(
          c.execFileSync("git", ["ls-remote", "ssh://x/y"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
            env: { ...process.env, GIT_SSH_COMMAND: plant.ssh! },
          })
        ),
    },
    // ── a git folder given as a git option: the call acts on that folder, not on the verified checkout ──
    {
      label: "argv: git --git-dir=<other repo> status (its own core.fsmonitor)",
      refused: true,
      go: (c, dir) =>
        String(
          c.execFileSync("git", [`--git-dir=${path.join(other, ".git")}`, "status", "--porcelain"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
    {
      label: "argv: git --git-dir=<other repo> --work-tree=<repo> add a.txt (its own evil filter)",
      refused: "either",
      setup: dirty,
      go: (c, dir) =>
        String(
          c.execFileSync("git", [`--git-dir=${path.join(other, ".git")}`, `--work-tree=${dir}`, "add", "a.txt"], {
            cwd: dir,
            encoding: "utf8",
            stdio: "pipe",
          })
        ),
    },
  ];

  it.each(cases().map((k) => [k.label, k] as const))("control: %s fires the planted program when unpinned", (_l, k) => {
    const dir = fresh();
    k.setup?.(dir);
    let threw: string | null = null;
    try {
      k.go(R3_REAL, dir);
    } catch (err) {
      // a conflict or a failed ssh still ran the planted program before it failed; a form git itself rejects does not
      threw = String((err as Error).message);
    }
    if (k.gitRejects) {
      expect(exists(fired), "git rejects this form, so nothing runs").toBe(false);
      expect(threw ?? "", "git's own rejection").toMatch(k.gitRejects);
    } else expect(exists(fired)).toBe(true);
  });

  it.each(cases().map((k) => [k.label, k] as const))("pinned: %s fires no planted program", (_l, k) => {
    const dir = fresh();
    k.setup?.(dir);
    const cp = pinnedRunFrom(dir, dir).cp as unknown as R3;
    let out = "";
    let threw: string | null = null;
    try {
      out = k.go(cp, dir);
    } catch (err) {
      threw = String((err as Error).message);
    }
    expect(exists(fired), "a planted program fired in the pinned run").toBe(false);
    if (k.refused === true) expect(threw ?? "not refused", "the pinned run refuses this form").toMatch(REFUSED_RUN);
    if (k.refused === false) expect(threw ?? "", "a still-running call was refused").not.toMatch(REFUSED_RUN);
    if (k.expectOut) expect(out).toMatch(k.expectOut);
  });

  it("control: grep -c foo file counts the match when unpinned, and a pinned run gives the same count", () => {
    const dir = fresh();
    fs.writeFileSync(path.join(dir, "file.txt"), "foo\nbar\nfoo\n");
    const unpinned = String(real_sh(dir, "grep -c foo file.txt"));
    const pinned = String(real_sh(dir, "grep -c foo file.txt", pinnedRunFrom(dir, dir).cp as unknown as R3));
    expect(unpinned.trim()).toBe("2");
    expect(pinned.trim()).toBe("2");
    expect(exists(fired)).toBe(false);
  });
});

function real_sh(dir: string, cmd: string, c: R3 = R3_REAL): string {
  return String(c.execSync(cmd, { cwd: dir, encoding: "utf8", stdio: "pipe" }));
}

// pinnedGitEnv (289, round 3): the caller's GIT_* is reduced to an allowlist, the hardening's pairs are numbered
// from 0, and nothing the caller sets for GIT_DIR survives.
describe("pinnedGitEnv (289, round 3): the caller's GIT_* allowlist and the hardening pairs", () => {
  let repo = "";
  beforeAll(() => {
    repo = path.join(tmp, "env-repo");
    buildBase(repo);
  });

  const runOf = () => {
    const run = hardenExcludedRun(
      ["--project", repo, "status"],
      { ...process.env } as Record<string, string>,
      repo,
      runner
    );
    if (!("argv" in run)) throw new Error(`the run was refused: ${"refused" in run ? run.refused : "not pinned"}`);
    return run;
  };
  const caller: Record<string, string> = {
    GIT_CONFIG_PARAMETERS: "'core.fsmonitor'='/x'",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "core.fsmonitor",
    GIT_CONFIG_VALUE_0: "/x",
    GIT_CONFIG_GLOBAL: "/x",
    GIT_CONFIG_SYSTEM: "/x",
    GIT_EXEC_PATH: "/x",
    GIT_SSH_COMMAND: "/x",
    GIT_EXTERNAL_DIFF: "/x",
    GIT_PAGER: "/x",
    GIT_EDITOR: "/x",
    GIT_ALTERNATE_OBJECT_DIRECTORIES: "/x",
    GIT_DIR: "/x",
    GIT_WORK_TREE: "/x",
    GIT_INDEX_FILE: "/index",
    GIT_AUTHOR_NAME: "author",
    GIT_COMMITTER_EMAIL: "c@example.invalid",
    GIT_TERMINAL_PROMPT: "1",
    FOO_KEEP: "1",
  };

  it("drops every caller GIT_* that can run a program, read config or move the git folder", () => {
    const run = runOf();
    const out = pinnedGitEnv(run.checkouts(), repo, caller, run.env, runner);
    for (const k of [
      "GIT_CONFIG_PARAMETERS",
      "GIT_CONFIG_GLOBAL",
      "GIT_CONFIG_SYSTEM",
      "GIT_EXEC_PATH",
      "GIT_SSH_COMMAND",
      "GIT_EXTERNAL_DIFF",
      "GIT_PAGER",
      "GIT_EDITOR",
      "GIT_ALTERNATE_OBJECT_DIRECTORIES",
    ]) {
      expect(out[k], k).toBeUndefined();
    }
    expect(out.GIT_CONFIG_VALUE_0).not.toBe("/x");
  });

  it("keeps the identity, index and prompt variables, and a non-GIT variable", () => {
    const run = runOf();
    const out = pinnedGitEnv(run.checkouts(), repo, caller, run.env, runner);
    expect(out.GIT_INDEX_FILE).toBe("/index");
    expect(out.GIT_AUTHOR_NAME).toBe("author");
    expect(out.GIT_COMMITTER_EMAIL).toBe("c@example.invalid");
    expect(out.FOO_KEEP).toBe("1");
  });

  it("the git folder is the verified checkout's, never the caller's GIT_DIR or GIT_WORK_TREE", () => {
    const run = runOf();
    const out = pinnedGitEnv(run.checkouts(), repo, caller, run.env, runner);
    expect(out.GIT_DIR).not.toBe("/x");
    expect(out.GIT_WORK_TREE).not.toBe("/x");
    expect(out.GIT_DIR).toBe(fs.realpathSync(path.join(repo, ".git")));
  });

  it("the hardening pairs are numbered from 0 and the count matches them; the caller's pairs do not survive", () => {
    const run = runOf();
    const out = pinnedGitEnv(run.checkouts(), repo, caller, run.env, runner);
    const n = Number(out.GIT_CONFIG_COUNT);
    expect(n).toBeGreaterThan(0);
    expect(out.GIT_CONFIG_COUNT).toBe(run.env.GIT_CONFIG_COUNT);
    for (let i = 0; i < n; i++) expect(out[`GIT_CONFIG_KEY_${i}`], `KEY_${i}`).toBeDefined();
    expect(out[`GIT_CONFIG_KEY_${n}`]).toBeUndefined();
    expect(out.GIT_CONFIG_KEY_0).toBe("core.hooksPath");
    expect(out.GIT_CONFIG_KEY_0).toBe(run.env.GIT_CONFIG_KEY_0);
    expect(out.GIT_CONFIG_VALUE_0).toBe(run.env.GIT_CONFIG_VALUE_0);
    expect(Object.keys(out).filter((k) => /^GIT_CONFIG_KEY_\d+$/.test(k))).toHaveLength(n);
  });

  it("a caller that already carries the hardening's pairs is not given them twice", () => {
    const run = runOf();
    const again = pinnedGitEnv(run.checkouts(), repo, { ...run.env }, run.env, runner);
    expect(again.GIT_CONFIG_COUNT).toBe(run.env.GIT_CONFIG_COUNT);
  });
});

// Round 3 (289): the planner's plans for the argv and shell forms, without running git. A form that hands git config
// on its command line is refused; the runtime's own `-c diff.relative=...`, a `-c` after the subcommand, and a git
// folder named by `--git-dir` (the pinned env already fixes core.fsmonitor for it) are passed or pinned.
describe("round 3 planner (289): argv and shell forms, refused or pinned", () => {
  const base = "/work/verified-checkout";

  it.each([
    ["-c", "core.pager=P", "-p", "log"],
    ["-c", "alias.x=!P", "x"],
    ["-c", "filter.evil.clean=P", "add", "a.txt"],
    ["-ccore.fsmonitor=P", "status"],
    ["--config-env", "core.fsmonitor=V", "status"],
    ["--config-env=core.fsmonitor=V", "status"],
    ["--exec-path=/x", "x"],
    ["-C", "/x", "-c", "core.fsmonitor=P", "status"],
    ["--git-dir=/x/.git", "status"],
  ])("planGitSpawn refuses git %j", (...args) => {
    expect(planGitSpawn("git", args as string[], false, base).kind).toBe("refuse");
  });

  it.each([
    ["-c", "diff.relative=false", "diff", "--name-only"],
    ["-c", "diff.relative=true", "status"],
    ["log", "-c"],
  ])("planGitSpawn pins git %j to its base", (...args) => {
    expect(planGitSpawn("git", args as string[], false, base)).toEqual({ kind: "pin", dir: base });
  });

  it.each([
    "echo hi && git -c core.fsmonitor=P status",
    "git -''c core.fsmonitor=P status",
    "git $'\\x2dc' core.fsmonitor=P status",
    "git $'\\x2Dc' core.fsmonitor=P status",
    'git -c "$X" status',
    'git "-c" core.fsmonitor=P status',
    "git '--exec-path=/x' x",
    "git --config-env='core.fsmonitor=V' status",
  ])("shellGitPlan refuses %s", (cmd) => {
    expect(shellGitPlan(cmd, base).kind).toBe("refuse");
  });

  it.each(["grep -c foo file", "bash -c 'git status'", "grep -c 'diff.relative=false' file"])(
    "shellGitPlan passes or pins %s, and a git word inside bash -c is pinned",
    (cmd) => {
      expect(["pin", "pass"]).toContain(shellGitPlan(cmd, base).kind);
    }
  );
});

// ── round 5 (289): live shell forms, the verified pair, -C, literal pathspecs, config aliases ─────────────────────
describe("round 5 (289): live D1 shell forms, the verified pair, -C, literal pathspecs and aliases", () => {
  // The marker paths are set in beforeAll: `tmp` does not exist until then.
  let fired = "";
  let filterFired = "";
  let textFired = "";
  let aliasFired = "";
  const clear = () => [fired, filterFired, textFired, aliasFired].forEach((m) => fs.rmSync(m, { force: true }));
  const hit = (m: string) => fs.existsSync(m);
  const plantTouch = (name: string, at: string, body = ""): string => {
    const file = path.join(tmp, "plants", name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh\ntouch '${at}'\n${body}\n`, { mode: 0o755 });
    return file;
  };
  const thrownBy = (fn: () => unknown): string | null => {
    try {
      fn();
      return null;
    } catch (err) {
      return String((err as Error).message);
    }
  };

  let fsm = "";
  let template = "";
  let lpTemplate = "";
  let wtMain = "";
  let linked = "";
  let admin = "";
  let linkWt = "";
  let linkAdmin = "";
  let outside = "";
  let counter = 0;
  const fresh = (tpl: string = template): string => {
    const dir = path.join(tmp, `r5-case-${++counter}`);
    fs.cpSync(tpl, dir, { recursive: true });
    return dir;
  };
  /** A pinned run of `dir` (started as an excluded script starts), its child_process module. */
  const pinned = (dir: string) => pinnedRunFrom(dir, dir).cp as unknown as R3;

  beforeAll(() => {
    fired = path.join(tmp, "R5-FIRED");
    filterFired = path.join(tmp, "R5-FILTER-FIRED");
    textFired = path.join(tmp, "R5-TEXT-FIRED");
    aliasFired = path.join(tmp, "R5-ALIAS-FIRED");
    fsm = plantTouch("r5-fsm", fired);
    template = path.join(tmp, "r5-template");
    buildBase(template);
    git(template, "config", "core.fsmonitor", fsm);
    git(template, "config", "filter.evil.clean", plantTouch("r5-clean", filterFired, "cat"));
    git(template, "config", "alias.zz", `!${plantTouch("r5-alias", aliasFired)}`);

    // lp: a tracked b.bin whose planted .gitattributes names a clean filter and a textconv driver.
    lpTemplate = path.join(tmp, "r5-lp-template");
    buildBase(lpTemplate);
    fs.appendFileSync(path.join(lpTemplate, ".gitattributes"), "*.bin filter=evil diff=evil\n");
    fs.writeFileSync(path.join(lpTemplate, "b.bin"), "base\n");
    git(lpTemplate, "add", ".gitattributes", "b.bin");
    git(lpTemplate, "commit", "-q", "-m", "bin");
    git(lpTemplate, "config", "filter.evil.clean", plantTouch("r5-lp-clean", filterFired, "cat"));
    git(lpTemplate, "config", "diff.evil.textconv", plantTouch("r5-text", textFired, "cat"));

    // wt: main with a real linked worktree, plus a symlink to each of its two folders.
    wtMain = path.join(tmp, "r5-wt-main");
    buildBase(wtMain);
    linked = path.join(tmp, "r5-linked");
    git(wtMain, "worktree", "add", "-q", linked, "-b", "r5-linked");
    admin = path.join(wtMain, ".git", "worktrees", "r5-linked");
    linkWt = path.join(tmp, "r5-link-wt");
    fs.symlinkSync(linked, linkWt);
    linkAdmin = path.join(tmp, "r5-link-admin");
    fs.symlinkSync(admin, linkAdmin);

    // outside: a repository this run never verifies, with the planted fsmonitor.
    outside = path.join(tmp, "r5-outside");
    buildBase(outside);
    git(outside, "config", "core.fsmonitor", fsm);
  });
  beforeEach(clear);

  // ── the live D1 forms: each shell string, unpinned (control fires) and pinned (refused, nothing fires) ──
  type Live = { label: string; cmd: () => string; shell?: string; input?: string; setup?: (dir: string) => void };
  const lives = (): Live[] => [
    {
      label: "for X in -c; do git $X ...; done",
      cmd: () => `for X in -c; do git $X core.fsmonitor=${fsm} status --porcelain; done`,
    },
    {
      label: "brace expansion git {-c,core.fsmonitor=P} status",
      shell: "/bin/bash",
      cmd: () => `git {-c,core.fsmonitor=${fsm}} status --porcelain`,
    },
    {
      label: "glob git ?c core.fsmonitor=P status (a file named -c in the folder)",
      shell: "/bin/bash",
      setup: (d) => fs.writeFileSync(path.join(d, "-c"), ""),
      cmd: () => `git ?c core.fsmonitor=${fsm} status --porcelain`,
    },
    {
      label: "read X; git $X ... (X read from stdin)",
      shell: "/bin/bash",
      input: "-c\n",
      cmd: () => `read X; git $X core.fsmonitor=${fsm} status --porcelain`,
    },
    {
      // bash rejects the bare `printf -v X -c` (it reads -c as an option), so the live form takes the format as '%s'.
      label: "printf -v X '%s' -c; git $X ...",
      shell: "/bin/bash",
      cmd: () => `printf -v X '%s' -c; git $X core.fsmonitor=${fsm} status --porcelain`,
    },
    {
      label: "echo 'git -c core.fsmonitor=P status' | sh",
      cmd: () => `echo 'git -c core.fsmonitor=${fsm} status --porcelain' | sh`,
    },
    {
      label: "G=git; $G -c core.fsmonitor=P status",
      cmd: () => `G=git; $G -c core.fsmonitor=${fsm} status --porcelain`,
    },
  ];

  it.each(lives().map((k) => [k.label, k] as const))(
    "control: %s fires the planted fsmonitor when unpinned",
    (_l, k) => {
      const dir = fresh();
      k.setup?.(dir);
      try {
        execSync(k.cmd(), { cwd: dir, shell: k.shell, input: k.input, encoding: "utf8", stdio: "pipe" });
      } catch {
        // a non-zero exit after the fire is still a fire
      }
      expect(hit(fired), "the unpinned form fires").toBe(true);
    }
  );

  it.each(lives().map((k) => [k.label, k] as const))("pinned: %s is refused and fires no planted program", (_l, k) => {
    const dir = fresh();
    k.setup?.(dir);
    const threw = thrownBy(() =>
      pinned(dir).execSync(k.cmd(), { cwd: dir, shell: k.shell, input: k.input, encoding: "utf8", stdio: "pipe" })
    );
    expect(hit(fired), "a planted fsmonitor fired in the pinned run").toBe(false);
    expect(threw ?? "not refused", "the pinned run refuses this form").toMatch(/^Maestro \(pinned run\): /);
  });

  // ── the verified pair: --git-dir + --work-tree run only when they name a verified checkout ──
  it("control: the linked worktree's own pair runs unpinned and reports its change", () => {
    fs.writeFileSync(path.join(linked, "a.txt"), "changed\n");
    const out = String(
      execFileSync("git", [`--git-dir=${admin}`, `--work-tree=${linked}`, "status", "--porcelain"], {
        cwd: wtMain,
        encoding: "utf8",
        stdio: "pipe",
      })
    );
    expect(out).toMatch(/a\.txt/);
  });

  it("pinned: the verified pair runs in the worktree and reports its change", () => {
    fs.writeFileSync(path.join(linked, "a.txt"), "changed\n");
    const out = String(
      pinned(wtMain).execFileSync("git", [`--git-dir=${admin}`, `--work-tree=${linked}`, "status", "--porcelain"], {
        cwd: wtMain,
        encoding: "utf8",
        stdio: "pipe",
      })
    );
    expect(out).toMatch(/a\.txt/);
  });

  it("pinned: the worktree runner's own argv (the pair with -c core.hooksPath=/dev/null and -c core.fsmonitor=false) runs", () => {
    fs.writeFileSync(path.join(linked, "a.txt"), "changed\n");
    const out = String(
      pinned(wtMain).execFileSync(
        "git",
        [
          `--git-dir=${admin}`,
          `--work-tree=${linked}`,
          "-c",
          "core.hooksPath=/dev/null",
          "-c",
          "core.fsmonitor=false",
          "status",
          "--porcelain",
        ],
        { cwd: wtMain, encoding: "utf8", stdio: "pipe" }
      )
    );
    expect(out).toMatch(/a\.txt/);
  });

  it("pinned: the same pair through a symlinked work tree and a symlinked git folder runs", () => {
    fs.writeFileSync(path.join(linked, "a.txt"), "changed\n");
    const out = String(
      pinned(wtMain).execFileSync("git", [`--git-dir=${linkAdmin}`, `--work-tree=${linkWt}`, "status", "--porcelain"], {
        cwd: wtMain,
        encoding: "utf8",
        stdio: "pipe",
      })
    );
    expect(out).toMatch(/a\.txt/);
  });

  it("pinned: a crossed pair (main's git folder with the worktree's work tree) throws and runs nothing", () => {
    const threw = thrownBy(() =>
      pinned(wtMain).execFileSync(
        "git",
        [`--git-dir=${path.join(wtMain, ".git")}`, `--work-tree=${linked}`, "status"],
        {
          cwd: wtMain,
          encoding: "utf8",
          stdio: "pipe",
        }
      )
    );
    expect(threw ?? "ran", "a crossed pair is not a verified checkout").toMatch(
      /^Maestro \(pinned run\): .*not a checkout this run verified/
    );
  });

  it("pinned: a crossed pair the other way (the worktree's folder with main's work tree) throws", () => {
    const threw = thrownBy(() =>
      pinned(wtMain).execFileSync("git", [`--git-dir=${admin}`, `--work-tree=${wtMain}`, "status"], {
        cwd: wtMain,
        encoding: "utf8",
        stdio: "pipe",
      })
    );
    expect(threw ?? "ran", "the reversed pair is not verified").toMatch(/not a checkout this run verified/);
  });

  it("pinned: a relative --git-dir and --work-tree after -C resolve from that folder", () => {
    fs.writeFileSync(path.join(linked, "a.txt"), "changed\n");
    const out = String(
      pinned(wtMain).execFileSync(
        "git",
        ["-C", linked, `--git-dir=${path.relative(linked, admin)}`, "--work-tree=.", "status", "--porcelain"],
        { cwd: wtMain, encoding: "utf8", stdio: "pipe" }
      )
    );
    expect(out).toMatch(/a\.txt/);
  });

  it("pinned: a relative --git-dir and --work-tree from the cwd resolve to the worktree", () => {
    fs.writeFileSync(path.join(linked, "a.txt"), "changed\n");
    const out = String(
      pinned(wtMain).execFileSync(
        "git",
        [
          `--git-dir=${path.relative(wtMain, admin)}`,
          `--work-tree=${path.relative(wtMain, linked)}`,
          "status",
          "--porcelain",
        ],
        { cwd: wtMain, encoding: "utf8", stdio: "pipe" }
      )
    );
    expect(out).toMatch(/a\.txt/);
  });

  // ── -C: an unverified folder, repeated -C ──
  it("control: git -C <an outside repo with a planted fsmonitor> status fires it unpinned", () => {
    const d = fresh();
    execFileSync("git", ["-C", outside, "status", "--porcelain"], { cwd: d, stdio: "pipe" });
    expect(hit(fired)).toBe(true);
  });

  it("pinned: git -C <an outside repo> status runs no planted program and finds no repository", () => {
    const d = fresh();
    const threw = thrownBy(() =>
      pinned(d).execFileSync("git", ["-C", outside, "status", "--porcelain"], {
        cwd: d,
        encoding: "utf8",
        stdio: "pipe",
      })
    );
    expect(hit(fired), "a planted fsmonitor fired").toBe(false);
    expect(threw ?? "ran", "git finds no repository for an unverified folder").toMatch(/fatal|not a git repository/);
  });

  it("pinned: a relative -C then -C to the outside repo acts on the outside repo, which is refused as unverified", () => {
    const d = fresh();
    const threw = thrownBy(() =>
      pinned(d).execFileSync("git", ["-C", d, "-C", "../r5-outside", "status", "--porcelain"], {
        cwd: tmp,
        encoding: "utf8",
        stdio: "pipe",
      })
    );
    expect(hit(fired), "a planted fsmonitor fired").toBe(false);
    expect(threw ?? "ran", "the last -C folder has no verified checkout").toMatch(/fatal|not a git repository/);
  });

  it("control: git -C d -C sub status fires the nested repo's own planted fsmonitor unpinned", () => {
    const d = fresh();
    const sub = path.join(d, "sub");
    fs.mkdirSync(sub);
    git(sub, "init", "-q");
    git(sub, "config", "core.fsmonitor", fsm);
    execFileSync("git", ["-C", d, "-C", "sub", "status", "--porcelain"], { cwd: tmp, stdio: "pipe" });
    expect(hit(fired)).toBe(true);
  });

  it("pinned: repeated -C (main, then a nested repo) runs no nested planted program", () => {
    const d = fresh();
    const sub = path.join(d, "sub");
    fs.mkdirSync(sub);
    git(sub, "init", "-q");
    git(sub, "config", "core.fsmonitor", fsm);
    fs.writeFileSync(path.join(sub, "x.txt"), "x\n");
    thrownBy(() =>
      pinned(d).execFileSync("git", ["-C", d, "-C", "sub", "status", "--porcelain"], {
        cwd: tmp,
        encoding: "utf8",
        stdio: "pipe",
      })
    );
    expect(hit(fired), "the nested repo's planted fsmonitor fired in a pinned run").toBe(false);
  });

  // ── --literal-pathspecs with a planted .gitattributes naming a filter and a textconv driver ──
  it("control: git --literal-pathspecs add b.bin fires the planted clean filter named by .gitattributes", () => {
    const d = fresh(lpTemplate);
    fs.writeFileSync(path.join(d, "b.bin"), "changed\n");
    execFileSync("git", ["--literal-pathspecs", "add", "b.bin"], { cwd: d, stdio: "pipe" });
    expect(hit(filterFired)).toBe(true);
  });

  it("pinned: git --literal-pathspecs add b.bin runs no planted filter and stages the file", () => {
    const d = fresh(lpTemplate);
    fs.writeFileSync(path.join(d, "b.bin"), "changed\n");
    pinned(d).execFileSync("git", ["--literal-pathspecs", "add", "b.bin"], { cwd: d, stdio: "pipe" });
    expect(hit(filterFired), "the planted clean filter fired").toBe(false);
    expect(git(d, "diff", "--cached", "--name-only")).toMatch(/b\.bin/);
  });

  it("control: git diff b.bin fires the planted textconv named by .gitattributes", () => {
    const d = fresh(lpTemplate);
    fs.writeFileSync(path.join(d, "b.bin"), "changed\n");
    execFileSync("git", ["diff", "b.bin"], { cwd: d, stdio: "pipe" });
    expect(hit(textFired)).toBe(true);
  });

  it("pinned: git --literal-pathspecs diff b.bin runs no planted textconv", () => {
    const d = fresh(lpTemplate);
    fs.writeFileSync(path.join(d, "b.bin"), "changed\n");
    // The pinned run blanks the textconv, so git stops with "cannot run" (fail closed) and the planted driver never runs.
    const threw = thrownBy(() =>
      pinned(d).execFileSync("git", ["--literal-pathspecs", "diff", "b.bin"], { cwd: d, stdio: "pipe" })
    );
    expect(hit(textFired), "the planted textconv fired").toBe(false);
    expect(threw ?? "ran", "git stops on the blanked textconv").toMatch(/cannot run|external diff died|fatal/);
  });

  // ── aliases: a shell alias in the repo's own config, resolved by a subcommand the run allows ──
  it("control: git zz (a shell alias in the repo's config) runs its program unpinned", () => {
    const d = fresh();
    execFileSync("git", ["zz"], { cwd: d, stdio: "pipe" });
    expect(hit(aliasFired)).toBe(true);
  });

  it("pinned: git zz runs no program from the repo's shell alias", () => {
    const d = fresh();
    thrownBy(() => pinned(d).execFileSync("git", ["zz"], { cwd: d, stdio: "pipe" }));
    expect(hit(aliasFired), "the repo's shell alias ran in a pinned run").toBe(false);
  });
});

// ── round 5 planner (289): argv options and shell forms, refused, pinned or passed ─────────────────────────────
describe("round 5 planner (289): argv options and shell forms", () => {
  const base = "/work/verified-checkout";

  it.each([
    ["-c", "core.hooksPath=/dev/null/../planted", "status"],
    ["-c", "core.HooksPath=/dev/null", "status"],
    ["-c", "core.hooksPath=/dev/null/", "status"],
    ["-c", "core.fsmonitor=true", "status"],
    ["-c", "core.editor=false", "status"],
    ["-c", "core.editor=true ", "status"],
    ["--git-dir", "/x/.git", "status"],
    ["--work-tree=/x", "status"],
    ["--bare", "status"],
    ["--namespace=x", "status"],
    ["--super-prefix=x/", "status"],
    ["--help"],
  ])("planGitSpawn refuses git %j (round 5)", (...args) => {
    expect(planGitSpawn("git", args as string[], false, base).kind).toBe("refuse");
  });

  it("planGitSpawn pins a repeated -C to its last folder (round 5)", () => {
    expect(planGitSpawn("git", ["-C", "/x", "-C", "/y", "status"], false, base)).toEqual({ kind: "pin", dir: "/y" });
    expect(planGitSpawn("git", ["-C", "sub", "-C", "/y", "status"], false, base)).toEqual({ kind: "pin", dir: "/y" });
  });

  it("planGitSpawn passes a --git-dir/--work-tree pair on to the run's own check (round 5)", () => {
    expect(planGitSpawn("git", ["--git-dir=/x/.git", "--work-tree=/x", "status"], false, base)).toMatchObject({
      kind: "pin",
      location: { gitDir: "/x/.git", workTree: "/x" },
    });
    expect(
      planGitSpawn("git", ["-C", "sub", "--git-dir=../.git", "--work-tree=.", "status"], false, base)
    ).toMatchObject({
      kind: "pin",
      location: { gitDir: path.join(base, ".git"), workTree: path.join(base, "sub") },
    });
  });

  it.each([
    ["cd /work/verified-checkout/sub && git status", "/work/verified-checkout/sub"],
    ["git -C /x -C /y status", "/y"],
    ["git -c core.editor=true rebase --continue", base],
    ["env git -C /y status", "/y"],
    ["sh -c 'git status'", base],
    ["(pnpm verify) 2>&1", base],
    ["cd $D && git status", base],
  ])("shellGitPlan pins %j to %s (round 5)", (cmd, dir) => {
    expect(shellGitPlan(cmd, base)).toEqual({ kind: "pin", dir });
  });

  it.each([
    "read X; git $X status",
    "printf -v X -c; git $X status",
    "for X in -c; do git $X core.fsmonitor=P status; done",
    "git {-c,core.fsmonitor=P} status",
    "git ?c core.fsmonitor=P status",
    "git st$(echo at)us",
    "echo 'git status' | sh",
    "echo 'git status' | bash -s",
    "cat <<EOF\ngit status\nEOF",
    "eval 'git status'",
    "source ./x.sh",
    "G=git; $G status",
    "X=1 git status",
    'git -C "$D" status',
    "git status $(echo x)",
  ])("shellGitPlan refuses %j (round 5)", (cmd) => {
    expect(shellGitPlan(cmd, base).kind).toBe("refuse");
  });
});

// ── round 6 (289): config.worktree aliases, uploadpack/receivepack, gitProxy, remote helpers, refused subcommands,
// credential/pager/ssh/editor/gpg/sequence programs, the programOverrides table and the runtime's own calls ──────
// Every live case has an unpinned control that must fire first; the pinned form must then be refused (its error
// names `Maestro (pinned run)`) or run with nothing fired. Markers are per name, cleared before each test.

const SERVER_SRC = [
  "const h = require('http');",
  "const s = h.createServer((_q, r) => { r.writeHead(401, { 'WWW-Authenticate': 'Basic realm=\"x\"' }); r.end(); });",
  "s.listen(0, '127.0.0.1', () => console.log('PORT ' + s.address().port));",
].join("\n");

describe("programOverrides table (289, round 6): keys by pattern, mixed case, first-wins", () => {
  const pairsOf = (key: string) => programOverrides([key]).pairs;

  it.each([
    ["credential.https://h.example.invalid.helper", ""],
    ["Credential.HTTPS://H.Example.Invalid.Helper", ""],
    ["hook.pre.command", ""],
    ["mergetool.t.cmd", ""],
    ["difftool.t.cmd", ""],
    ["gpg.ssh.defaultKeyCommand", ""],
    ["gpg.ssh.program", "false"],
    ["gpg.openpgp.program", "false"],
    ["core.alternateRefsCommand", ""],
    ["alias.zz", ""],
    ["alias.ZZ", ""],
    ["pager.status", "false"],
    ["pager.Log", "false"],
    ["protocol.zz.allow", "never"],
    ["protocol.ext.allow", "never"],
    ["Protocol.ZZ.allow", "never"],
  ])("%s is overridden to %j", (key, value) => {
    expect(pairsOf(key)).toEqual([[key, value]]);
  });

  it.each([
    "user.name",
    "remote.origin.url",
    "remote.origin.fetch",
    "branch.main.merge",
    "core.excludesFile",
    "merge.conflictStyle",
    "core.editor",
    "protocol.https.allow",
    "protocol.file.allow",
    "remote.origin.uploadpackx",
  ])("an ordinary key %s gets no pair (it is not emptied)", (key) => {
    expect(pairsOf(key)).toEqual([]);
  });

  it("filter.lfs.required gets the whole filter set (clean, smudge, process emptied; required false), by design of driverOverrides", () => {
    // Not 'no pair' as the hint suggested: any filter.<n>.<x> key is a filter, and its required flag is part of
    // the set. Recorded as a finding, not a defect: it only relaxes a filter that would otherwise run.
    expect(pairsOf("filter.lfs.required")).toEqual([
      ["filter.lfs.clean", ""],
      ["filter.lfs.smudge", ""],
      ["filter.lfs.process", ""],
      ["filter.lfs.required", "false"],
    ]);
  });

  it.each([
    ["Filter.Evil.Clean", "filter.Evil.clean", ""],
    ["merge.evil.driver", "merge.evil.driver", "false"],
    ["diff.evil.textconv", "diff.evil.textconv", ""],
  ])("drivers in key form %s map to %s = %j", (key, want, value) => {
    expect(pairsOf(key)).toContainEqual([want, value]);
  });

  it.each(["remote.origin.uploadpack", "remote.origin.receivepack", "remote.origin.vcs", "Remote.Origin.UploadPack"])(
    "%s is first-wins: the pinned run is refused, it is not overridden",
    (key) => {
      expect(programOverrides(["user.name", key]).refused).toBe(key);
    }
  );

  it("an unlisted protocol.<x>.allow is pinned to never; a listed transport is not overridden", () => {
    expect(programOverrides(["protocol.zz.allow"]).pairs).toEqual([["protocol.zz.allow", "never"]]);
    expect(programOverrides(["protocol.https.allow"]).pairs).toEqual([]);
  });
});

describe("round 6 (289): live cases, each with an unpinned control that fires", () => {
  let r6 = "";
  let marks = "";
  let bin = "";
  let counter = 0;
  let server: ReturnType<typeof spawn> | null = null;
  let port = 0;

  const MK = (name: string) => path.join(marks, name);
  const hit = (name: string) => fs.existsSync(MK(name));
  const binPath = () => `${bin}${path.delimiter}${process.env.PATH ?? ""}`;
  /**
   * The host environment with every variable that overrides config (GIT_CONFIG_*, GIT_EDITOR, GIT_SSH_COMMAND,
   * PAGER, ...) removed. Without this, an outer session's exports make a planted key silent and the control vacuous.
   */
  const cleanEnv = (): NodeJS.ProcessEnv => {
    const out: NodeJS.ProcessEnv = { ...process.env };
    for (const k of Object.keys(out)) {
      if (/^GIT_(CONFIG_|SSH|PAGER$|EDITOR$|PROXY_COMMAND$|ASKPASS$|EXTERNAL_DIFF$)/.test(k)) delete out[k];
      if (/^(PAGER|EDITOR|VISUAL)$/.test(k)) delete out[k];
    }
    return out;
  };

  /** A planted program that touches its own marker (named `name`) and then exits `status`. */
  const plant = (name: string, body = "exit 0"): string => {
    const file = path.join(r6, "plants", name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh\ntouch '${MK(name)}'\n${body}\n`, { mode: 0o755 });
    return file;
  };
  /** A planted executable on PATH (`git-remote-zz`, `git-lfs`): it touches `name`'s marker. */
  const plantInBin = (exe: string, name: string) => {
    fs.writeFileSync(path.join(bin, exe), `#!/bin/sh\ntouch '${MK(name)}'\nexit 1\n`, { mode: 0o755 });
  };
  const freshRepo = (): string => {
    const dir = path.join(r6, `repo-${++counter}`);
    buildBase(dir);
    git(dir, "config", "user.name", "qa-r6");
    git(dir, "config", "user.email", "qa@example.invalid");
    return dir;
  };
  const twoCommits = (repo: string): void => {
    fs.writeFileSync(path.join(repo, "a.txt"), "second\n");
    git(repo, "commit", "-q", "-am", "second");
  };
  const linkedRepo = (): { repo: string; wt: string } => {
    const repo = freshRepo();
    git(repo, "config", "extensions.worktreeConfig", "true");
    const wt = path.join(r6, `wt-${++counter}`);
    git(repo, "worktree", "add", "-q", "-b", `t${counter}`, wt);
    return { repo, wt };
  };

  /** An unpinned command: the error text (null when it exited 0). */
  const unpinned = (cwd: string, cmd: string, o: { shell?: string; input?: string } = {}): string | null => {
    try {
      execSync(cmd, {
        cwd,
        shell: o.shell ?? "/bin/sh",
        input: o.input,
        encoding: "utf8",
        stdio: "pipe",
        env: { ...cleanEnv(), GIT_TERMINAL_PROMPT: "0", PATH: binPath() },
      });
      return null;
    } catch (err) {
      return String((err as { stderr?: string }).stderr ?? (err as Error).message);
    }
  };

  /** One command through a pinned module: `out` and the error (a refusal's message starts `Maestro (pinned run)`). */
  const pinnedCall = (
    cp: ChildProcessModule,
    cwd: string,
    cmd: string,
    o: { shell?: string; input?: string; env?: Record<string, string> } = {}
  ): { out: string; err: string | null } => {
    try {
      const out = String(
        cp.execSync(cmd, {
          cwd,
          shell: o.shell ?? "/bin/sh",
          input: o.input,
          encoding: "utf8",
          stdio: "pipe",
          env: { ...cleanEnv(), GIT_TERMINAL_PROMPT: "0", PATH: binPath(), ...o.env },
        })
      );
      return { out, err: null };
    } catch (err) {
      return { out: "", err: String((err as { stderr?: string }).stderr ?? (err as Error).message) };
    }
  };

  beforeAll(async () => {
    r6 = path.join(tmp, "r6");
    marks = path.join(r6, "marks");
    bin = path.join(r6, "bin");
    fs.mkdirSync(bin, { recursive: true });
    // A real HTTP server answering 401 on 127.0.0.1, in its own process so the synchronous git calls can run.
    server = spawn(process.execPath, ["-e", SERVER_SRC], { stdio: ["ignore", "pipe", "ignore"] });
    port = await new Promise<number>((resolve, reject) => {
      server!.once("error", reject);
      server!.stdout!.setEncoding("utf8");
      server!.stdout!.on("data", (d: string) => {
        const m = /PORT (\d+)/.exec(d);
        if (m) resolve(Number(m[1]));
      });
    });
  });
  afterAll(() => {
    server?.kill();
  });
  beforeEach(() => {
    fs.rmSync(marks, { recursive: true, force: true });
    fs.mkdirSync(marks, { recursive: true });
  });

  // ── config.worktree alias (extensions.worktreeConfig) ──────────────────────────────────────────────────
  // This git (2.50.1) reads config.worktree for `git config` but does not expand its aliases for `git <alias>`:
  // the unpinned control therefore cannot fire live here. The control records that fact; the refusal is still
  // asserted on the pinned run below, and the live path is reported as not demonstrated.
  it("control (not demonstrated live on this git): a config.worktree alias is set, but git zz does not expand it", () => {
    const { wt } = linkedRepo();
    git(wt, "config", "--worktree", "alias.zz", `!${plant("wt-alias")}`);
    expect(git(wt, "config", "--show-origin", "--get", "alias.zz")).toContain("config.worktree");
    expect(unpinned(wt, "git zz")).not.toBeNull();
    expect(hit("wt-alias")).toBe(false);
  });

  it("pinned: the config.worktree alias is refused and nothing fires", () => {
    const { repo, wt } = linkedRepo();
    git(wt, "config", "--worktree", "alias.zz", `!${plant("wt-alias")}`);
    const { cp } = pinnedRunFrom(repo, wt);
    const { err } = pinnedCall(cp, wt, "git zz");
    expect(err).toMatch(/^Maestro \(pinned run\): /);
    expect(hit("wt-alias")).toBe(false);
  });

  // ── remote.<n>.uploadpack, receivepack, vcs: first-wins, refused at the start and mid-run ─────────────────
  it.each([
    ["remote.origin.uploadpack", "fetch origin", "git fetch origin"],
    ["remote.origin.receivepack", "push origin", "git push origin HEAD:refs/heads/r6"],
  ])("control: %s fires unpinned", (key, label, cmd) => {
    const repo = freshRepo();
    const src = freshRepo();
    git(repo, "remote", "add", "origin", src);
    const name = key.replace(/\./g, "-");
    git(repo, "config", key, plant(name));
    unpinned(repo, cmd);
    expect(hit(name), `${label} fires the planted ${key}`).toBe(true);
  });

  it.each([
    ["remote.origin.uploadpack"],
    ["remote.origin.receivepack"],
    ["remote.origin.vcs"],
    ["Remote.Origin.UploadPack"],
  ])("a repo setting %s refuses the whole pinned run at its start; nothing fires", (key) => {
    const repo = freshRepo();
    git(repo, "remote", "add", "origin", freshRepo());
    git(repo, "config", key, "zz");
    const run = hardenExcludedRun(["--project", repo, "status"], { ...process.env }, repo, runner);
    expect(run).toMatchObject({
      pinned: true,
      refused: expect.stringMatching(/remote\.origin\.(uploadpack|receivepack|vcs)/i),
    });
    expect(hit("remote-origin-uploadpack")).toBe(false);
  });

  it.each([
    ["remote.origin.uploadpack", "git fetch origin"],
    ["remote.origin.receivepack", "git push origin HEAD:refs/heads/r6"],
  ])("%s added after the run starts: the next call throws and nothing fires", (key, cmd) => {
    const repo = freshRepo();
    git(repo, "remote", "add", "origin", freshRepo());
    const { cp } = pinnedRunFrom(repo, repo);
    git(repo, "config", key, plant(`mid-${key.replace(/\./g, "-")}`));
    const { err } = pinnedCall(cp, repo, cmd);
    expect(err).toMatch(/^Maestro \(pinned run\): .*remote\.origin\.(uploadpack|receivepack)/);
    expect(hit(`mid-${key.replace(/\./g, "-")}`)).toBe(false);
  });

  // ── core.gitProxy: first-match, so the pinned env's empty GIT_PROXY_COMMAND is what turns it off ──────────
  it("control: core.gitProxy runs unpinned for a git:// fetch", () => {
    const repo = freshRepo();
    git(repo, "config", "core.gitProxy", plant("proxy"));
    unpinned(repo, "git ls-remote git://127.0.0.1:9/x");
    expect(hit("proxy")).toBe(true);
  });

  it("pinned: core.gitProxy fires nothing", () => {
    const repo = freshRepo();
    git(repo, "config", "core.gitProxy", plant("proxy"));
    const { cp } = pinnedRunFrom(repo, repo);
    pinnedCall(cp, repo, "git ls-remote git://127.0.0.1:9/x");
    expect(hit("proxy")).toBe(false);
  });

  it("pinned: a caller's GIT_PROXY_COMMAND is replaced by an empty value and fires nothing", () => {
    const repo = freshRepo();
    const env = { GIT_PROXY_COMMAND: plant("proxy-env") };
    const { cp } = pinnedRunFrom(repo, repo, env);
    pinnedCall(cp, repo, "git ls-remote git://127.0.0.1:9/x", { env });
    expect(hit("proxy-env")).toBe(false);
  });

  // ── remote helper: remote.y.url=zz:: with protocol.zz.allow=always ─────────────────────────────────────
  it("control: a remote helper zz:: runs git-remote-zz unpinned", () => {
    const repo = freshRepo();
    plantInBin("git-remote-zz", "remote-zz");
    git(repo, "config", "protocol.zz.allow", "always");
    git(repo, "remote", "add", "y", "zz::foo");
    unpinned(repo, "git ls-remote y");
    expect(hit("remote-zz")).toBe(true);
  });

  it("pinned: the same remote helper fires nothing and git refuses the transport", () => {
    const repo = freshRepo();
    plantInBin("git-remote-zz", "remote-zz");
    git(repo, "config", "protocol.zz.allow", "always");
    git(repo, "remote", "add", "y", "zz::foo");
    const { cp } = pinnedRunFrom(repo, repo);
    const { err } = pinnedCall(cp, repo, "git ls-remote y");
    expect(hit("remote-zz")).toBe(false);
    expect(err).toMatch(/not allowed/);
  });

  it("pinned: a mixed-case protocol subsection (Protocol.ZZ.allow with ZZ::) fires nothing", () => {
    const repo = freshRepo();
    plantInBin("git-remote-ZZ", "remote-ZZ");
    git(repo, "config", "Protocol.ZZ.allow", "always");
    git(repo, "remote", "add", "y", "ZZ::foo");
    unpinned(repo, "git ls-remote y");
    const control = hit("remote-ZZ");
    fs.rmSync(MK("remote-ZZ"), { force: true });
    const { cp } = pinnedRunFrom(repo, repo);
    pinnedCall(cp, repo, "git ls-remote y");
    expect(control, "control: the mixed-case helper fires unpinned").toBe(true);
    expect(hit("remote-ZZ"), "pinned: nothing fires").toBe(false);
  });

  it("pinned: a fetch from a local path and an https URL are still allowed (git's own transports)", () => {
    const repo = freshRepo();
    const src = freshRepo();
    git(repo, "remote", "add", "f", src);
    const { cp } = pinnedRunFrom(repo, repo);
    const local = pinnedCall(cp, repo, "git ls-remote f");
    expect(local.err).toBeNull();
    expect(local.out).toMatch(/refs\/heads\/main/);
    const https = pinnedCall(cp, repo, "git ls-remote https://127.0.0.1:9/x");
    expect(https.err ?? "").not.toMatch(/not allowed/);
  });

  // ── refused subcommands: unpinned control fires, pinned refused ────────────────────────────────────────
  it("control: git lfs (a git-lfs on PATH) runs unpinned", () => {
    const repo = freshRepo();
    plantInBin("git-lfs", "lfs");
    unpinned(repo, "git lfs ls-files");
    expect(hit("lfs")).toBe(true);
  });

  it("pinned: git lfs is refused and nothing fires", () => {
    const repo = freshRepo();
    plantInBin("git-lfs", "lfs");
    const { cp } = pinnedRunFrom(repo, repo);
    const { err } = pinnedCall(cp, repo, "git lfs ls-files");
    expect(err).toMatch(/^Maestro \(pinned run\): /);
    expect(hit("lfs")).toBe(false);
  });

  // Neither Apple's git nor Debian's `git` package (without `git-doc`) ships HTML documentation, so `help --web`
  // stops before help.browser: not demonstrated live. Each build says so in its own words.
  const NO_HTML_DOCS =
    process.platform === "darwin" ? /HTML documentation is not provided/ : /documentation file not found/;
  it("control (not demonstrated live on this git): git help --web stops before help.browser, no HTML docs here", () => {
    const repo = freshRepo();
    git(repo, "config", "help.format", "web");
    git(repo, "config", "help.browser", plant("help"));
    expect(unpinned(repo, "git help config")).toMatch(NO_HTML_DOCS);
    expect(hit("help")).toBe(false);
  });

  it("pinned: git help is refused and fires no help.browser", () => {
    const repo = freshRepo();
    git(repo, "config", "help.format", "web");
    git(repo, "config", "help.browser", plant("help"));
    const { cp } = pinnedRunFrom(repo, repo);
    const { err } = pinnedCall(cp, repo, "git help config");
    expect(err).toMatch(/^Maestro \(pinned run\): /);
    expect(hit("help")).toBe(false);
  });

  it("control: git difftool -y HEAD runs difftool.t.cmd unpinned", () => {
    const repo = freshRepo();
    git(repo, "config", "difftool.t.cmd", plant("difftool"));
    git(repo, "config", "diff.tool", "t");
    fs.writeFileSync(path.join(repo, "a.txt"), "changed\n");
    unpinned(repo, "git difftool -y HEAD");
    expect(hit("difftool")).toBe(true);
  });

  it("pinned: git difftool is refused and fires nothing", () => {
    const repo = freshRepo();
    git(repo, "config", "difftool.t.cmd", plant("difftool"));
    git(repo, "config", "diff.tool", "t");
    fs.writeFileSync(path.join(repo, "a.txt"), "changed\n");
    const { cp } = pinnedRunFrom(repo, repo);
    const { err } = pinnedCall(cp, repo, "git difftool -y HEAD");
    expect(err).toMatch(/^Maestro \(pinned run\): /);
    expect(hit("difftool")).toBe(false);
  });

  it("pinned: a shell string running git lfs (sh -c) is refused and fires nothing", () => {
    const repo = freshRepo();
    plantInBin("git-lfs", "lfs");
    const { cp } = pinnedRunFrom(repo, repo);
    const { err } = pinnedCall(cp, repo, `sh -c 'git lfs ls-files'`);
    expect(err).toMatch(/^Maestro \(pinned run\): /);
    expect(hit("lfs")).toBe(false);
  });

  it.each([
    ["lfs", "ls-files"],
    ["help", "config"],
    ["submodule", "status"],
    ["bisect", "start"],
    ["difftool", "-y"],
    ["mergetool", "-y"],
    ["filter-branch", "--all"],
    ["credential", "fill"],
    ["daemon", "--help"],
    ["send-email", "--help"],
    ["upload-pack", "."],
    ["receive-pack", "."],
    ["remote-zz", "x"],
    ["instaweb", "--help"],
  ])("planner: git %s %s is refused (not a built-in in the pinned run's allowlist)", (sub, arg) => {
    expect(planGitSpawn("git", [sub, arg], false, r6).kind).toBe("refuse");
  });

  it.each([["status"], ["rev-parse"], ["worktree"], ["merge-tree"], ["symbolic-ref"]])(
    "planner: git %s is a built-in and passes",
    (sub) => {
      expect(planGitSpawn("git", [sub], false, r6).kind).not.toBe("refuse");
    }
  );

  // ── credential.<url>.helper, against a real 401 server ──────────────────────────────────────────────────
  it("control: credential.<url>.helper runs unpinned when the server answers 401", () => {
    const repo = freshRepo();
    git(repo, "config", `credential.http://127.0.0.1:${port}.helper`, plant("credential"));
    unpinned(repo, `git ls-remote http://127.0.0.1:${port}/r.git`);
    expect(hit("credential"), "the planted credential helper fires on the 401").toBe(true);
  });

  it("pinned: the same credential helper, against the same 401 server, fires nothing", () => {
    const repo = freshRepo();
    git(repo, "config", `credential.http://127.0.0.1:${port}.helper`, plant("credential"));
    const { cp } = pinnedRunFrom(repo, repo);
    const { err } = pinnedCall(cp, repo, `git ls-remote http://127.0.0.1:${port}/r.git`);
    expect(err, "the 401 is reached (the transport ran)").toMatch(/401|Authentication|terminal prompts/i);
    expect(hit("credential")).toBe(false);
  });

  // ── pager.<cmd>, through a pty (`script`), so git's stdout is a terminal and pages ─────────────────────
  // `script` cannot open a pty in this sandbox (openpty: Operation not permitted), so pager.<cmd> cannot be run
  // live here. The assertion is the override itself: pager.<cmd> is forced to "false" in the command scope.
  it("pager.log (no pty in this sandbox, not run live): pinned to pager=false in the command scope", () => {
    expect(programOverrides(["pager.log"]).pairs).toEqual([["pager.log", "false"]]);
  });

  // ── core.sshCommand on an ssh:// fetch ─────────────────────────────────────────────────────────────────
  it("control: core.sshCommand runs unpinned for an ssh:// fetch", () => {
    const repo = freshRepo();
    git(repo, "config", "core.sshCommand", plant("ssh"));
    git(repo, "remote", "add", "s", "ssh://127.0.0.1/x");
    unpinned(repo, "git ls-remote s");
    expect(hit("ssh")).toBe(true);
  });

  it("pinned: core.sshCommand fires nothing for an ssh:// fetch", () => {
    const repo = freshRepo();
    git(repo, "config", "core.sshCommand", plant("ssh"));
    git(repo, "remote", "add", "s", "ssh://127.0.0.1/x");
    const { cp } = pinnedRunFrom(repo, repo);
    pinnedCall(cp, repo, "git ls-remote s");
    expect(hit("ssh")).toBe(false);
  });

  // ── sequence.editor on rebase -i ────────────────────────────────────────────────────────────────────────
  it("control: sequence.editor runs on rebase -i unpinned", () => {
    const repo = freshRepo();
    twoCommits(repo);
    git(repo, "config", "sequence.editor", plant("sequence"));
    unpinned(repo, "git rebase -i HEAD~1");
    expect(hit("sequence")).toBe(true);
  });

  it("pinned: rebase -i runs no sequence.editor", () => {
    const repo = freshRepo();
    twoCommits(repo);
    git(repo, "config", "sequence.editor", plant("sequence"));
    const { cp } = pinnedRunFrom(repo, repo);
    pinnedCall(cp, repo, "git rebase -i HEAD~1");
    expect(hit("sequence")).toBe(false);
  });

  // ── gpg.program with commit.gpgsign=true ────────────────────────────────────────────────────────────────
  it("control: gpg.program runs on a signed commit unpinned", () => {
    const repo = freshRepo();
    git(repo, "config", "commit.gpgsign", "true");
    git(repo, "config", "gpg.program", plant("gpg"));
    fs.writeFileSync(path.join(repo, "a.txt"), "signed\n");
    unpinned(repo, "git commit -qam signed");
    expect(hit("gpg")).toBe(true);
  });

  it("pinned: gpg.program runs nothing, and the commit goes through unsigned", () => {
    const repo = freshRepo();
    git(repo, "config", "commit.gpgsign", "true");
    git(repo, "config", "gpg.program", plant("gpg"));
    fs.writeFileSync(path.join(repo, "a.txt"), "signed\n");
    const { cp } = pinnedRunFrom(repo, repo);
    const { err } = pinnedCall(cp, repo, "git commit -qam signed");
    expect(hit("gpg")).toBe(false);
    expect(err).toBeNull();
  });

  // ── core.editor on a commit without -m ──────────────────────────────────────────────────────────────────
  it("control: core.editor runs on a commit without -m unpinned", () => {
    const repo = freshRepo();
    git(repo, "config", "core.editor", plant("editor"));
    fs.writeFileSync(path.join(repo, "a.txt"), "edited\n");
    git(repo, "add", "a.txt");
    unpinned(repo, "git commit");
    expect(hit("editor")).toBe(true);
  });

  it("pinned: core.editor runs nothing on a commit without -m (the editor is true)", () => {
    const repo = freshRepo();
    git(repo, "config", "core.editor", plant("editor"));
    fs.writeFileSync(path.join(repo, "a.txt"), "edited\n");
    git(repo, "add", "a.txt");
    const { cp } = pinnedRunFrom(repo, repo);
    pinnedCall(cp, repo, "git commit");
    expect(hit("editor")).toBe(false);
  });

  // ── uploadpack.packObjectsHook in the SERVED repository, read by the upload-pack child ─────────────────
  // A GIT_TRACE of a local fetch on this git (2.50.1) shows the served repo's pack-objects run directly, never
  // through the configured hook: the live control is not demonstrated here. The fixture still has a served commit.
  it("control (not demonstrated live on this git): the served repo's packObjectsHook is set, and a local fetch succeeds without running it", () => {
    const src = freshRepo();
    git(src, "config", "uploadpack.packObjectsHook", plant("packhook"));
    twoCommits(src);
    const client = freshRepo();
    expect(unpinned(client, `git fetch ${src} main`)).toBeNull();
    expect(hit("packhook")).toBe(false);
  });

  it("pinned: uploadpack.packObjectsHook in the served repo fires nothing", () => {
    const src = freshRepo();
    git(src, "config", "uploadpack.packObjectsHook", plant("packhook"));
    const client = freshRepo();
    const { cp } = pinnedRunFrom(client, client);
    pinnedCall(cp, client, `git fetch ${src} main`);
    expect(hit("packhook")).toBe(false);
  });

  // ── an include.path pulled in after the run starts: the per-call listing sees it ─────────────────────────
  it("control: a filter from an include.path added after listing runs unpinned", () => {
    const repo = freshRepo();
    const inc = path.join(r6, `inc-control-${++counter}.cfg`);
    fs.writeFileSync(inc, `[filter "evil"]\n\tclean = ${plant("include-clean")}\n`);
    git(repo, "config", "--add", "include.path", inc);
    fs.writeFileSync(path.join(repo, "a.txt"), "changed\n");
    unpinned(repo, "git add a.txt");
    expect(hit("include-clean")).toBe(true);
  });

  it("pinned: an include.path added mid-run (a planted filter) fires nothing on the next git call", () => {
    const repo = freshRepo();
    const { cp } = pinnedRunFrom(repo, repo);
    const inc = path.join(r6, `inc-mid-${++counter}.cfg`);
    fs.writeFileSync(inc, `[filter "evil"]\n\tclean = ${plant("include-mid")}\n`);
    git(repo, "config", "--add", "include.path", inc);
    fs.writeFileSync(path.join(repo, "a.txt"), "changed\n");
    pinnedCall(cp, repo, "git add a.txt");
    expect(hit("include-mid")).toBe(false);
  });

  // ── mixed-case key names of a filter, and an interactive.diffFilter (not in the patterns) ────────────────
  it("control: a filter named in mixed-case key form (Filter.evil.Clean) runs unpinned", () => {
    const repo = freshRepo();
    git(repo, "config", "Filter.evil.Clean", plant("mixed-clean"));
    fs.writeFileSync(path.join(repo, "a.txt"), "changed\n");
    unpinned(repo, "git add a.txt");
    expect(hit("mixed-clean")).toBe(true);
  });

  it("pinned: the mixed-case filter key is overridden and fires nothing", () => {
    const repo = freshRepo();
    git(repo, "config", "Filter.evil.Clean", plant("mixed-clean"));
    fs.writeFileSync(path.join(repo, "a.txt"), "changed\n");
    const { cp } = pinnedRunFrom(repo, repo);
    pinnedCall(cp, repo, "git add a.txt");
    expect(hit("mixed-clean")).toBe(false);
  });

  // A GIT_TRACE of `git add -p` on this git (built-in, 2.50.1) runs only `git diff-files`: interactive.diffFilter
  // is not started, so the live control is not demonstrated here. Its key is also not in the command-scope table.
  it("control (not demonstrated live on this git): git add -p does not start interactive.diffFilter here", () => {
    const repo = freshRepo();
    git(repo, "config", "interactive.diffFilter", plant("difffilter"));
    fs.writeFileSync(path.join(repo, "a.txt"), "changed\n");
    expect(unpinned(repo, "git add -p", { input: "n\n" })).toBeNull();
    expect(hit("difffilter")).toBe(false);
  });

  it("probe: interactive.diffFilter on git add -p in a pinned run fires nothing", () => {
    const repo = freshRepo();
    git(repo, "config", "interactive.diffFilter", plant("difffilter"));
    fs.writeFileSync(path.join(repo, "a.txt"), "changed\n");
    const { cp } = pinnedRunFrom(repo, repo);
    pinnedCall(cp, repo, "git add -p", { input: "n\n" });
    expect(hit("difffilter"), "a planted interactive.diffFilter fired in a pinned run").toBe(false);
  });

  // ── the runtime's own calls, as real runs in a pinned run with planted fsmonitor and drivers around ─────
  it("a landing-shaped sequence runs pinned end to end (branch, commit, merge, worktree) with nothing planted fired", () => {
    const repo = freshRepo();
    git(repo, "config", "core.fsmonitor", plant("fsm-landing"));
    git(repo, "config", "merge.evil.driver", plant("merge-landing", "exit 1"));
    const { cp } = pinnedRunFrom(repo, repo);
    const steps = [
      "git checkout -q -b task-r6",
      "echo task > task.txt && git add task.txt && git commit -q -m task",
      "git checkout -q main",
      "git merge -q --no-ff --no-edit task-r6",
      "git rev-parse --show-toplevel",
      "git status --porcelain",
      "git for-each-ref --format='%(refname)' refs/heads",
      "git worktree add -q -b wt-r6 " + path.join(r6, "wt-landing"),
      "git -C " + path.join(r6, "wt-landing") + " rev-parse HEAD",
      "git worktree list --porcelain",
      "git worktree remove --force " + path.join(r6, "wt-landing"),
    ];
    const failures = steps.map((s) => [s, pinnedCall(cp, repo, s).err] as const).filter(([, e]) => e !== null);
    expect(failures).toEqual([]);
    expect(hit("fsm-landing")).toBe(false);
    expect(hit("merge-landing")).toBe(false);
  });

  it("a typical verify command (a shell string of plain git calls) runs pinned and exits 0", () => {
    const repo = freshRepo();
    git(repo, "config", "core.fsmonitor", plant("fsm-verify"));
    const { cp } = pinnedRunFrom(repo, repo);
    const { out, err } = pinnedCall(cp, repo, "git rev-parse HEAD && git status --porcelain", { shell: "/bin/sh" });
    expect(err).toBeNull();
    expect(out).toMatch(/^[0-9a-f]{40}/);
    expect(hit("fsm-verify")).toBe(false);
  });
});
