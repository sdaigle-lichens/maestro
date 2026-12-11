// `218` through the REAL installed maestro-task-status.cjs: under the Linux (bubblewrap) sandbox a host
// worker cannot update refs/heads/task-NNN (bwrap binds only paths that exist, and git creates the ref's
// .lock in refs/heads/), so `worker-worktree` also writes a sandbox exclusion for the worktree's own
// `advance-branch` helper. The worker commits on a detached HEAD inside the sandbox; the helper, run
// excluded, moves only its task branch, fast-forward only, and re-attaches HEAD. Real git repos under
// os.tmpdir(); nothing is mocked. The bubblewrap check at the end skips where bwrap is missing or cannot
// nest (e.g. inside Claude Code's own sandbox).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION = "sess-worker-218";
const EDIT_DENY = "Edit(/.claude/scripts/**)";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-218-")));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ID = ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false"];

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", [...ID, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function run(script: string, cwd: string, args: string[], extraEnv: NodeJS.ProcessEnv = {}) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: cwd,
    HOME: tmp,
    CLAUDE_CODE_SESSION_ID: SESSION,
    ...extraEnv,
  };
  delete env.MAESTRO_WORKER_RUNTIME;
  const res = spawnSync("node", [script, ...args], { cwd, encoding: "utf8", env });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const scriptIn = (dir: string) => path.join(dir, ".claude", "scripts", "maestro-task-status.cjs");
const wtOf = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-001`);
const advance = (wt: string, args: string[] = [], env: NodeJS.ProcessEnv = {}) =>
  run(scriptIn(wt), wt, ["advance-branch", ...args], env);

async function prepared(dirName = "repo"): Promise<{ root: string; wt: string }> {
  const root = await fromTemplate("repo", path.join(tmp, dirName), async (r) => {
    fs.mkdirSync(path.join(r, ".claude", "maestro-tasks"), { recursive: true });
    git(r, "init", "-q", "-b", "main");
    writeConfig(r, defaultish);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "r.sqlite"),
      path.join(path.dirname(r), "p.sqlite"),
      path.join(path.dirname(r), "h.sqlite")
    );
    fs.writeFileSync(path.join(r, "app.txt"), "main\n");
    fs.writeFileSync(path.join(r, ".claude", "maestro-tasks", "001-a.md"), "# a\n\n## Blocked by\n\nNone\n");
    git(r, "add", "-A");
    git(r, "commit", "-q", "-m", "init");
    git(r, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    const epic = path.join(r, ".claude", "scripts", "maestro-epic.cjs");
    run(epic, r, ["create", "e1"]);
    run(epic, r, ["link", "e1", "001-a.md"]);
  });
  const res = run(scriptIn(root), root, ["worker-worktree", "001-a.md"]);
  expect(res.stdout, res.stderr).toContain("is ready");
  const wt = fs.realpathSync(wtOf(root));
  expect(fs.existsSync(scriptIn(wt))).toBe(true);
  return { root, wt };
}

const settingsOf = (wt: string) =>
  JSON.parse(fs.readFileSync(path.join(wt, ".claude", "settings.local.json"), "utf8")) as {
    sandbox: { excludedCommands: string[]; filesystem: { allowWrite: string[]; denyWrite: string[] } };
    permissions: { deny: string[]; allow?: string[] };
  };

/** Commit on a detached HEAD, as the worker does inside the sandbox; returns the new commit. */
function detachedCommit(wt: string, file: string): string {
  git(wt, "switch", "-q", "--detach");
  fs.writeFileSync(path.join(wt, file), `${file}\n`);
  git(wt, "add", file);
  git(wt, "commit", "-q", "-m", `add ${file}`);
  return git(wt, "rev-parse", "HEAD");
}

describe("the worker-worktree grant names the advance-branch helper (218)", () => {
  it("writes the exclusion for the worktree's own script, the scripts deny, and prints the sequence", async () => {
    const { root, wt } = await prepared();
    const s = settingsOf(wt);
    const command = `node ${scriptIn(wt)} advance-branch`;
    expect(s.sandbox.excludedCommands).toEqual([command]);
    expect(s.sandbox.filesystem.denyWrite).toContain(path.join(wt, ".claude", "scripts"));
    expect(s.permissions.deny).toContain(EDIT_DENY);
    // The ref grants stay (macOS Seatbelt honours them), packed-refs is never granted.
    const common = fs.realpathSync(path.join(root, ".git"));
    expect(s.sandbox.filesystem.allowWrite).toEqual(
      expect.arrayContaining([
        path.join(common, "refs", "heads", "task-001"),
        path.join(common, "refs", "heads", "task-001.lock"),
      ])
    );
    expect(JSON.stringify(s)).not.toContain("packed-refs");
    expect(JSON.stringify(s)).not.toContain(path.join(common, "refs", "heads", "main"));
    // The exclusion is never relative: a relative one would run whichever .claude/scripts the cwd holds.
    expect(s.sandbox.excludedCommands.every((c) => c.startsWith(`node ${path.sep}`))).toBe(true);

    const again = run(scriptIn(root), root, ["worker-worktree", "001-a.md"]);
    expect(again.stdout).toContain(command);
    expect(again.stdout).toContain("git switch --detach");
  });

  it("re-running prepare is idempotent and keeps the user's own exclusions and denies", async () => {
    const { root, wt } = await prepared();
    const file = path.join(wt, ".claude", "settings.local.json");
    const s = settingsOf(wt);
    s.sandbox.excludedCommands.push("docker *");
    s.permissions.deny.push("Bash(curl:*)");
    s.permissions.allow = ["Bash(ls)"];
    fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n");

    run(scriptIn(root), root, ["worker-worktree", "001-a.md"]);
    const once = fs.readFileSync(file, "utf8");
    run(scriptIn(root), root, ["worker-worktree", "001-a.md"]);
    expect(fs.readFileSync(file, "utf8")).toBe(once);

    const after = settingsOf(wt);
    expect(after.sandbox.excludedCommands).toEqual([`node ${scriptIn(wt)} advance-branch`, "docker *"]);
    expect(after.permissions.deny).toEqual([EDIT_DENY, "Bash(curl:*)"]);
    expect(after.permissions.allow).toContain("Bash(ls)");
    const deny = after.sandbox.filesystem.denyWrite;
    expect(new Set(deny).size).toBe(deny.length);
  });
});

describe("advance-branch (218)", () => {
  it("moves task-001 to the detached commit, re-attaches HEAD and writes the branch reflog", async () => {
    const { root, wt } = await prepared();
    const mainBefore = git(root, "rev-parse", "main");
    const old = git(wt, "rev-parse", "task-001");
    const next = detachedCommit(wt, "one.txt");

    const res = advance(wt);
    expect(res.code, res.stderr).toBe(0);
    expect(res.stdout).toContain("task-001");
    expect(git(root, "rev-parse", "task-001")).toBe(next);
    expect(git(wt, "symbolic-ref", "HEAD")).toBe("refs/heads/task-001");
    expect(git(wt, "status", "--porcelain")).toBe("");
    expect(git(root, "reflog", "-1", "--format=%H %gs", "task-001")).toBe(`${next} commit: add one.txt`);
    expect(git(root, "merge-base", "--is-ancestor", old, "task-001")).toBe("");
    expect(git(root, "rev-parse", "main")).toBe(mainBefore);
  });

  it("with HEAD already on the branch it changes nothing", async () => {
    const { root, wt } = await prepared();
    const tip = git(root, "rev-parse", "task-001");
    const res = advance(wt);
    expect(res.code).toBe(0);
    expect(res.stdout).toContain("nothing to advance");
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
  });

  it("works when the branch is only in packed-refs, without rewriting packed-refs", async () => {
    const { root, wt } = await prepared();
    git(root, "pack-refs", "--all", "--prune");
    const packed = path.join(root, ".git", "packed-refs");
    const packedBefore = fs.readFileSync(packed, "utf8");
    expect(fs.existsSync(path.join(root, ".git", "refs", "heads", "task-001"))).toBe(false);
    const next = detachedCommit(wt, "two.txt");
    const res = advance(wt);
    expect(res.code, res.stderr).toBe(0);
    expect(git(root, "rev-parse", "task-001")).toBe(next);
    expect(fs.readFileSync(packed, "utf8")).toBe(packedBefore);
  });

  it("creates the branch when it does not exist yet (first commit on a new branch)", async () => {
    const { root, wt } = await prepared();
    const next = detachedCommit(wt, "three.txt");
    git(root, "update-ref", "-d", "refs/heads/task-001");
    const res = advance(wt);
    expect(res.code, res.stderr).toBe(0);
    expect(res.stdout).toContain("(new)");
    expect(git(root, "rev-parse", "task-001")).toBe(next);
    expect(git(wt, "symbolic-ref", "HEAD")).toBe("refs/heads/task-001");
  });

  it("refuses a non-fast-forward, leaving the branch and HEAD as they were", async () => {
    const { root, wt } = await prepared();
    detachedCommit(wt, "four.txt");
    git(wt, "switch", "-q", "task-001");
    git(wt, "commit", "-q", "--allow-empty", "-m", "on the branch");
    const tip = git(root, "rev-parse", "task-001");
    git(wt, "switch", "-q", "--detach", "HEAD~1");
    const side = detachedCommit(wt, "five.txt");
    const res = advance(wt);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("not a fast-forward");
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
    expect(git(wt, "rev-parse", "HEAD")).toBe(side);
  });

  it("refuses when HEAD names another branch (main), moving nothing", async () => {
    const { root, wt } = await prepared();
    const mainBefore = git(root, "rev-parse", "main");
    const tip = git(root, "rev-parse", "task-001");
    git(wt, "symbolic-ref", "HEAD", "refs/heads/main");
    const res = advance(wt);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("refs/heads/main");
    expect(git(root, "rev-parse", "main")).toBe(mainBefore);
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
  });

  it("takes no arguments: a named ref or commit is refused", async () => {
    const { root, wt } = await prepared();
    detachedCommit(wt, "six.txt");
    const mainBefore = git(root, "rev-parse", "main");
    for (const args of [["main"], ["refs/heads/main", "HEAD"], ["--force"]]) {
      const res = advance(wt, args);
      expect(res.code).toBe(1);
      expect(res.stderr).toContain("no arguments");
    }
    expect(git(root, "rev-parse", "main")).toBe(mainBefore);
  });

  it("refuses when HEAD names another task's branch, moving neither branch", async () => {
    const { root, wt } = await prepared();
    git(root, "branch", "task-002", "main");
    const tip2 = git(root, "rev-parse", "task-002");
    const tip1 = git(root, "rev-parse", "task-001");
    git(wt, "symbolic-ref", "HEAD", "refs/heads/task-002");
    const res = advance(wt);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("refs/heads/task-002");
    expect(git(root, "rev-parse", "task-002")).toBe(tip2);
    expect(git(root, "rev-parse", "task-001")).toBe(tip1);
  });

  it("refuses from a linked worktree whose name is not task-NNN, even with a copy of the script", async () => {
    const { root, wt } = await prepared();
    const tip = git(root, "rev-parse", "task-001");
    const other = path.join(tmp, "scratch-wt");
    git(root, "worktree", "add", "-q", "--detach", other, "main");
    fs.mkdirSync(path.dirname(scriptIn(other)), { recursive: true });
    fs.copyFileSync(scriptIn(wt), scriptIn(other));
    detachedCommit(other, "scratch.txt");
    const res = run(scriptIn(other), other, ["advance-branch"]);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("is not a task worktree");
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
    expect(git(root, "rev-parse", "main")).not.toBe(git(other, "rev-parse", "HEAD"));
  });

  it("the main checkout's script refuses, even with the worktree as cwd: the worktree is where the script is", async () => {
    const { root, wt } = await prepared();
    detachedCommit(wt, "seven.txt");
    const tip = git(root, "rev-parse", "task-001");
    const fromMain = run(scriptIn(root), root, ["advance-branch"]);
    expect(fromMain.code).toBe(1);
    expect(fromMain.stderr).toContain("is not a task worktree");
    const mainScriptInWt = run(scriptIn(root), wt, ["advance-branch"]);
    expect(mainScriptInWt.code).toBe(1);
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
  });

  it("never trusts the worktree's .git file: repointed at task-002's admin dir it refuses and moves nothing", async () => {
    const { root, wt } = await prepared();
    const wt2 = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    git(root, "worktree", "add", "-q", "-b", "task-002", wt2, "main");
    const next2 = detachedCommit(wt2, "two.txt");
    const common = fs.realpathSync(path.join(root, ".git"));
    const admin2 = path.join(common, "worktrees", path.basename(wt2));
    const head2Before = fs.readFileSync(path.join(admin2, "HEAD"), "utf8");
    expect(head2Before.trim()).toBe(next2);
    const tip1 = git(root, "rev-parse", "task-001");
    const tip2 = git(root, "rev-parse", "task-002");
    fs.writeFileSync(path.join(wt, ".git"), `gitdir: ${admin2}\n`);

    const res = advance(wt);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("REFUSED");
    expect(git(root, "rev-parse", "task-001")).toBe(tip1);
    expect(git(root, "rev-parse", "task-002")).toBe(tip2);
    expect(fs.readFileSync(path.join(admin2, "HEAD"), "utf8")).toBe(head2Before);
  });

  it("refuses when the .git file is repointed at the main git dir, with its own detached commit pending", async () => {
    const { root, wt } = await prepared();
    const mainBefore = git(root, "rev-parse", "main");
    detachedCommit(wt, "own.txt");
    const tip1 = git(root, "rev-parse", "task-001");
    fs.writeFileSync(path.join(wt, ".git"), `gitdir: ${fs.realpathSync(path.join(root, ".git"))}\n`);
    const res = advance(wt);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("does not name");
    expect(git(root, "rev-parse", "task-001")).toBe(tip1);
    expect(git(root, "rev-parse", "main")).toBe(mainBefore);
  });

  it("refuses when its admin dir's back-pointer names another checkout", async () => {
    const { root, wt } = await prepared();
    detachedCommit(wt, "back.txt");
    const tip = git(root, "rev-parse", "task-001");
    const admin = path.join(fs.realpathSync(path.join(root, ".git")), "worktrees", path.basename(wt));
    fs.writeFileSync(path.join(admin, "gitdir"), `${path.join(tmp, "elsewhere", ".git")}\n`);
    const res = advance(wt);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("points back at");
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
  });

  it("quotes the excluded command when the worktree path has a space, and that exact command runs", async () => {
    const { root, wt } = await prepared("my repo");
    const cmd = settingsOf(wt).sandbox.excludedCommands.find((c) => c.endsWith(" advance-branch"));
    expect(cmd).toBe(`node '${scriptIn(wt)}' advance-branch`);
    const next = detachedCommit(wt, "space.txt");
    const res = spawnSync("sh", ["-c", cmd!], { cwd: wt, encoding: "utf8", env: { ...process.env, HOME: tmp } });
    expect(res.status, res.stderr).toBe(0);
    expect(git(root, "rev-parse", "task-001")).toBe(next);
  });

  it("ignores GIT_* variables pointing it elsewhere", async () => {
    const { root, wt } = await prepared();
    const mainBefore = git(root, "rev-parse", "main");
    const next = detachedCommit(wt, "eight.txt");
    const res = advance(wt, [], { GIT_DIR: path.join(root, ".git"), GIT_WORK_TREE: root, GIT_INDEX_FILE: "/dev/null" });
    expect(res.code, res.stderr).toBe(0);
    expect(git(root, "rev-parse", "task-001")).toBe(next);
    expect(git(root, "rev-parse", "main")).toBe(mainBefore);
  });

  it("runs no hook the worker could have edited (reference-transaction under core.hooksPath)", async () => {
    const { root, wt } = await prepared();
    const hooks = path.join(wt, "hooks");
    fs.mkdirSync(hooks);
    const marker = path.join(tmp, "hook-ran");
    for (const name of ["reference-transaction", "post-checkout"]) {
      fs.writeFileSync(path.join(hooks, name), `#!/bin/sh\ntouch '${marker}'\n`, { mode: 0o755 });
    }
    git(root, "config", "core.hooksPath", hooks);
    const next = detachedCommit(wt, "nine.txt");
    fs.rmSync(marker, { force: true }); // the worker's own (sandboxed) commit may run it; only the helper is checked
    const res = advance(wt);
    expect(res.code, res.stderr).toBe(0);
    expect(git(root, "rev-parse", "task-001")).toBe(next);
    expect(fs.existsSync(marker)).toBe(false);
  });
});

// ── live bubblewrap check (skips where bwrap is missing or cannot nest) ─────────────────────────────

function bwrapUsable(): boolean {
  if (process.platform !== "linux") return false;
  const r = spawnSync("bwrap", ["--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "true"], {
    stdio: "ignore",
  });
  return r.status === 0;
}

const BWRAP = bwrapUsable();

/**
 * Runs `sh -c script` in bubblewrap the way Claude Code's Linux sandbox applies the worktree's settings:
 * read-only root, the worktree writable, each allowWrite path bound when it exists (missing ones cannot
 * be bound, which is the whole bug), each denyWrite path read-only when it exists.
 */
function inSandbox(wt: string, script: string) {
  const s = settingsOf(wt).sandbox.filesystem;
  const args = ["--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--unshare-net", "--die-with-parent"];
  args.push("--bind", wt, wt);
  for (const p of s.allowWrite) if (path.isAbsolute(p) && fs.existsSync(p)) args.push("--bind", p, p);
  for (const p of s.denyWrite) if (fs.existsSync(p)) args.push("--ro-bind", p, p);
  args.push("--chdir", wt, "sh", "-c", script);
  const r = spawnSync("bwrap", args, { encoding: "utf8", env: { ...process.env, HOME: tmp } });
  // stdout and stderr stay separate: git's non-fatal warnings (packed-refs.lock) go to stderr and must never be read as a result.
  return {
    code: r.status ?? -1,
    stdout: r.stdout ?? "",
    stderr: r.stderr ?? "",
    out: `${r.stdout ?? ""}${r.stderr ?? ""}`,
  };
}

describe.skipIf(!BWRAP)("under bubblewrap with the written grant (218)", () => {
  const G = `git ${ID.join(" ")}`;

  it("a plain commit fails on the ref lock; detached commit + advance-branch lands it; main stays refused", async () => {
    const { root, wt } = await prepared();
    const mainBefore = git(root, "rev-parse", "main");
    fs.writeFileSync(path.join(wt, "live.txt"), "live\n");

    const plain = inSandbox(wt, `${G} add live.txt && ${G} commit -q -m live`);
    expect(plain.code).not.toBe(0);
    expect(plain.stderr).toContain("task-001.lock");

    const detached = inSandbox(wt, `${G} switch -q --detach && ${G} commit -q -m live`);
    expect(detached.code, detached.stderr).toBe(0);
    // The SHA is read outside the sandbox, so no sandbox stderr can be mistaken for it.
    const next = git(wt, "rev-parse", "HEAD");
    expect(next).toMatch(/^[0-9a-f]{40}$/);

    // The excluded helper runs outside the sandbox.
    const res = advance(wt);
    expect(res.code, res.stderr).toBe(0);
    expect(git(root, "rev-parse", "task-001")).toBe(next);
    expect(git(wt, "symbolic-ref", "HEAD")).toBe("refs/heads/task-001");

    const moveMain = inSandbox(wt, `${G} update-ref refs/heads/main HEAD`);
    expect(moveMain.code).not.toBe(0);
    expect(git(root, "rev-parse", "main")).toBe(mainBefore);

    const packed = inSandbox(wt, `${G} pack-refs --all`);
    expect(packed.code).not.toBe(0);

    const rewrite = inSandbox(wt, `echo x >> ${scriptIn(wt)}`);
    expect(rewrite.code).not.toBe(0);
    const gitdirFile = path.join(git(wt, "rev-parse", "--absolute-git-dir"), "gitdir");
    const repoint = inSandbox(wt, `echo x > ${gitdirFile}`);
    expect(repoint.code).not.toBe(0);
    const dotGit = inSandbox(wt, `echo x > ${path.join(wt, ".git")}`);
    expect(dotGit.code).not.toBe(0);
    // The read-only .git file does not get in the way of ordinary work in the worktree.
    fs.writeFileSync(path.join(wt, "after.txt"), "after\n");
    const after = inSandbox(wt, `${G} switch -q --detach && ${G} add after.txt && ${G} commit -q -m after`);
    expect(after.code, after.stderr).toBe(0);
  });
});
