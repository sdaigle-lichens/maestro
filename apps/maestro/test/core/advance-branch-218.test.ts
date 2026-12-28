// `218` through the REAL installed maestro-task-status.cjs and the plugin's maestro-advance-branch.cjs:
// under the Linux (bubblewrap) sandbox a host worker cannot update refs/heads/task-NNN (bwrap binds only
// paths that exist, and git creates the ref's .lock in refs/heads/), so `worker-worktree` also writes a
// sandbox exclusion for the `advance-branch` helper. The worker commits on a detached HEAD inside the
// sandbox; the helper, run excluded, moves only its task branch, fast-forward only, and re-attaches HEAD.
// The helper runs from the INSTALLED plugin (a fake ~/.claude/plugins here), never from a folder the
// worker can write or rename, and its identity is the command text. Real git repos under os.tmpdir();
// nothing is mocked. The bubblewrap check at the end skips where bwrap is missing or cannot nest
// (e.g. inside Claude Code's own sandbox).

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
import { runScript } from "../helpers/run-script.js";
import { skipInClaudeTemp } from "../helpers/sandbox-skip.js";

// 420: skipped only where it breaks, with this reason (.claude/rules/sandbox-skipped-tests.md).
const CLAUDE_TEMP = skipInClaudeTemp(
  "advanceHelperFor refuses a plugin copy under it (a folder a sandboxed session can write), and these fixtures put the plugin there"
);

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION = "sess-worker-218";
const EDIT_DENY = "Edit(/.claude/scripts/**)";
const HELPER = "maestro-advance-branch.cjs";

// tmp/w holds the repo and its worktrees (their shared parent), tmp/home the fake HOME with the
// installed plugin, tmp/t the child processes' TMPDIR: three separate trees, as on a real machine.
let tmp: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-218-")));
  home = path.join(tmp, "home");
  for (const d of ["w", "home", "t"]) fs.mkdirSync(path.join(tmp, d));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ID = ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false"];

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", [...ID, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

const childEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, TMPDIR: path.join(tmp, "t"), ...extra };
  delete env.MAESTRO_WORKER_RUNTIME;
  // `309`: run as outside the sandbox even when the suite itself runs sandboxed, or the fake HOME's
  // missing user settings files count as hidden and no helper is granted.
  if (!("SANDBOX_RUNTIME" in extra)) delete env.SANDBOX_RUNTIME;
  return env;
};

function run(script: string, cwd: string, args: string[], extraEnv: NodeJS.ProcessEnv = {}) {
  const env = childEnv({ CLAUDE_PROJECT_DIR: cwd, CLAUDE_CODE_SESSION_ID: SESSION, ...extraEnv });
  const res = runScript([script, ...args], { cwd, encoding: "utf8", env });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

/** A shell command line, as Claude Code's Bash tool runs an excluded command. */
function sh(command: string, cwd: string, extraEnv: NodeJS.ProcessEnv = {}) {
  const res = spawnSync("sh", ["-c", command], { cwd, encoding: "utf8", env: childEnv(extraEnv) });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const scriptIn = (dir: string) => path.join(dir, ".claude", "scripts", "maestro-task-status.cjs");
const wtOf = (root: string, n = "001") => path.join(path.dirname(root), `${path.basename(root)}-task-${n}`);
const pluginDir = (version = "9.9.9") => path.join(home, ".claude", "plugins", "cache", "maestro", "maestro", version);
const helperOf = (version = "9.9.9") => path.join(pluginDir(version), "scripts", HELPER);

/** Installs the plugin's helper as Claude Code would: a versioned cache folder named by installed_plugins.json. */
function installPlugin(version = "9.9.9", installPath = pluginDir(version)) {
  fs.mkdirSync(path.join(installPath, "scripts"), { recursive: true });
  fs.copyFileSync(path.join(PLUGIN_ROOT, "scripts", HELPER), path.join(installPath, "scripts", HELPER));
  const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
  fs.writeFileSync(
    file,
    JSON.stringify({ version: 2, plugins: { "maestro@maestro": [{ scope: "user", installPath, version }] } })
  );
}

/** Installs the helper under a CLAUDE_CONFIG_DIR folder, named by that folder's installed_plugins.json. */
function installPluginAt(configDir: string, version = "9.9.9"): string {
  const installPath = path.join(configDir, "plugins", "cache", "maestro", "maestro", version);
  fs.mkdirSync(path.join(installPath, "scripts"), { recursive: true });
  fs.copyFileSync(path.join(PLUGIN_ROOT, "scripts", HELPER), path.join(installPath, "scripts", HELPER));
  fs.writeFileSync(
    path.join(configDir, "plugins", "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins: { "maestro@maestro": [{ scope: "user", installPath, version }] } })
  );
  return path.join(installPath, "scripts", HELPER);
}

const advanceArgs = (wt: string, n = "001") => ["--task", n, "--worktree", wt];
/** Runs the installed helper the way the exclusion names it (or with `args` instead). */
const advance = (wt: string, args: string[] = advanceArgs(wt), env: NodeJS.ProcessEnv = {}, helper = helperOf()) =>
  run(helper, wt, args, env);

async function prepared(dirName = "repo", plugin = true): Promise<{ root: string; wt: string }> {
  const root = await fromTemplate("repo", path.join(tmp, "w", dirName), async (r) => {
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
  if (plugin) installPlugin();
  const res = run(scriptIn(root), root, ["worker-worktree", "001-a.md"]);
  expect(res.stdout, res.stderr).toContain("is ready");
  const wt = fs.realpathSync(wtOf(root));
  return { root, wt };
}

const settingsOf = (wt: string) =>
  JSON.parse(fs.readFileSync(path.join(wt, ".claude", "settings.local.json"), "utf8")) as {
    sandbox: { excludedCommands: string[]; filesystem: { allowWrite: string[]; denyWrite: string[] } };
    permissions: { deny: string[]; allow?: string[]; additionalDirectories?: string[] };
  };

type SandboxFs = ReturnType<typeof settingsOf>["sandbox"]["filesystem"];

const excludedOf = (wt: string) => settingsOf(wt).sandbox.excludedCommands.filter((c) => c.includes(HELPER));

/** Commit on a detached HEAD, as the worker does inside the sandbox; returns the new commit. */
function detachedCommit(wt: string, file: string): string {
  git(wt, "switch", "-q", "--detach");
  fs.writeFileSync(path.join(wt, file), `${file}\n`);
  git(wt, "add", file);
  git(wt, "commit", "-q", "-m", `add ${file}`);
  return git(wt, "rev-parse", "HEAD");
}

describe("the worker-worktree grant names the installed advance-branch helper (218)", () => {
  CLAUDE_TEMP(
    "writes the exclusion for the installed plugin's helper with the task and worktree, and prints the sequence",
    async () => {
      const { root, wt } = await prepared();
      const s = settingsOf(wt);
      const command = `node ${helperOf()} --task 001 --worktree ${wt}`;
      expect(s.sandbox.excludedCommands).toEqual([command]);
      expect(s.sandbox.filesystem.denyWrite).toEqual(
        expect.arrayContaining([path.join(wt, ".git"), path.join(wt, ".claude", "scripts")])
      );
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
      // Nothing the worker can write runs outside the sandbox: no exclusion names the worktree's or project's scripts.
      expect(JSON.stringify(s.sandbox.excludedCommands)).not.toContain(".claude/scripts");

      const again = run(scriptIn(root), root, ["worker-worktree", "001-a.md"]);
      expect(again.stdout).toContain(command);
      expect(again.stdout).toContain("git switch --detach");
      // `293`: the general rule, with both errors a worker can see.
      expect(again.stdout).toContain("the branch ref cannot be updated");
      expect(again.stdout).toContain("couldn't set 'refs/heads/task-001'");
      expect(again.stdout).toContain("refs/heads/task-001.lock': Read-only file system");
    }
  );

  CLAUDE_TEMP(
    "re-running prepare is idempotent, keeps the user's own entries, and replaces an older helper entry",
    async () => {
      const { root, wt } = await prepared();
      const file = path.join(wt, ".claude", "settings.local.json");
      const s = settingsOf(wt);
      // The retired in-worktree form and an older plugin version's entry are both stale.
      s.sandbox.excludedCommands = [
        `node ${scriptIn(wt)} advance-branch`,
        `node ${helperOf("0.0.1")} --task 001 --worktree ${wt}`,
        "docker *",
      ];
      s.permissions.deny.push("Bash(curl:*)");
      s.permissions.allow = ["Bash(ls)"];
      fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n");

      run(scriptIn(root), root, ["worker-worktree", "001-a.md"]);
      const once = fs.readFileSync(file, "utf8");
      run(scriptIn(root), root, ["worker-worktree", "001-a.md"]);
      expect(fs.readFileSync(file, "utf8")).toBe(once);

      const after = settingsOf(wt);
      expect(after.sandbox.excludedCommands).toEqual(["docker *", `node ${helperOf()} --task 001 --worktree ${wt}`]);
      expect(after.permissions.deny).toEqual([EDIT_DENY, "Bash(curl:*)"]);
      expect(after.permissions.allow).toContain("Bash(ls)");
      const deny = after.sandbox.filesystem.denyWrite;
      expect(new Set(deny).size).toBe(deny.length);
    }
  );

  CLAUDE_TEMP("writes no exclusion, and says why, when the plugin is not installed or has no helper", async () => {
    const { root, wt } = await prepared("repo", false);
    expect(excludedOf(wt)).toEqual([]);
    const out = run(scriptIn(root), root, ["worker-worktree", "001-a.md"]).stdout;
    expect(out).toContain("advance-branch NOT granted");
    expect(out).toContain("not installed");

    installPlugin();
    fs.rmSync(helperOf());
    const old = run(scriptIn(root), root, ["worker-worktree", "001-a.md"]).stdout;
    expect(old).toContain("advance-branch NOT granted");
    expect(old).toContain("update the plugin");
    expect(excludedOf(wt)).toEqual([]);
  });

  it("writes no exclusion when a folder the worker can write holds the helper (allowWrite, an added directory, TMPDIR, the worktrees' parent)", async () => {
    const { root, wt } = await prepared();
    const file = path.join(wt, ".claude", "settings.local.json");
    const base = fs.readFileSync(file, "utf8");
    const cases: Array<[string, (s: ReturnType<typeof settingsOf>) => void, NodeJS.ProcessEnv]> = [
      ["~/.claude", (s) => s.sandbox.filesystem.allowWrite.push("~/.claude"), {}],
      ["a glob", (s) => s.sandbox.filesystem.allowWrite.push(`${home}/.claude/plugins/**`), {}],
      ["additionalDirectories", (s) => (s.permissions.additionalDirectories = [home]), {}],
      // An ancestor of the helper's folder: renaming `home` needs write access to its parent, so that counts too.
      ["an ancestor of the helper (the folder holding home)", (s) => s.sandbox.filesystem.allowWrite.push(tmp), {}],
      ["TMPDIR", () => {}, { TMPDIR: home }],
    ];
    for (const [label, edit, env] of cases) {
      const s = JSON.parse(base);
      edit(s);
      fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n");
      const out = run(scriptIn(root), root, ["worker-worktree", "001-a.md"], env).stdout;
      expect(out, label).toContain("advance-branch NOT granted");
      expect(out, label).toContain("which the worker can write");
      expect(excludedOf(wt), label).toEqual([]);
    }

    // A plugin installed beside the worktrees (e.g. a checkout in an added folder) is never used.
    fs.writeFileSync(file, base);
    installPlugin("1.0.0", path.join(tmp, "w", "maestro-plugin"));
    const out = run(scriptIn(root), root, ["worker-worktree", "001-a.md"]).stdout;
    expect(out).toContain("advance-branch NOT granted");
    expect(excludedOf(wt)).toEqual([]);
  });

  CLAUDE_TEMP(
    "reads the plugin and the settings of CLAUDE_CONFIG_DIR, and an allowWrite there holding the helper gives NOT granted",
    async () => {
      const { root, wt } = await prepared("repo", false);
      const cfg = path.join(tmp, "cfg");
      const helper = installPluginAt(cfg);
      const env = { CLAUDE_CONFIG_DIR: cfg };
      run(scriptIn(root), root, ["worker-worktree", "001-a.md"], env);
      expect(excludedOf(wt)).toEqual([`node ${helper} --task 001 --worktree ${wt}`]);

      // A settings file in that folder whose allowWrite covers the plugin's folder: the grant is withdrawn.
      fs.writeFileSync(
        path.join(cfg, "settings.json"),
        JSON.stringify({ sandbox: { filesystem: { allowWrite: [path.join(cfg, "plugins", "**")] } } })
      );
      const out = run(scriptIn(root), root, ["worker-worktree", "001-a.md"], env).stdout;
      expect(out).toContain("advance-branch NOT granted");
      expect(out).toContain("which the worker can write");
      expect(excludedOf(wt)).toEqual([]);
    }
  );

  it("reads the home folder's settings too, so an allowWrite there holding the helper gives NOT granted under CLAUDE_CONFIG_DIR", async () => {
    const { root, wt } = await prepared("repo", false);
    const cfg = path.join(tmp, "cfg");
    installPluginAt(cfg);
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".claude", "settings.json"),
      JSON.stringify({ sandbox: { filesystem: { allowWrite: [cfg] } } })
    );
    const out = run(scriptIn(root), root, ["worker-worktree", "001-a.md"], { CLAUDE_CONFIG_DIR: cfg }).stdout;
    expect(out).toContain("advance-branch NOT granted");
    expect(excludedOf(wt)).toEqual([]);
  });

  CLAUDE_TEMP("quotes a worktree path with a space, and that exact command runs", async () => {
    const { root, wt } = await prepared("my repo");
    const [cmd] = excludedOf(wt);
    expect(cmd).toBe(`node ${helperOf()} --task 001 --worktree '${wt}'`);
    const next = detachedCommit(wt, "space.txt");
    const res = sh(cmd, wt);
    expect(res.code, res.stderr).toBe(0);
    expect(git(root, "rev-parse", "task-001")).toBe(next);
  });
});

describe("advance-branch (218)", () => {
  CLAUDE_TEMP("moves task-001 to the detached commit, re-attaches HEAD and writes the branch reflog", async () => {
    const { root, wt } = await prepared();
    const mainBefore = git(root, "rev-parse", "main");
    const old = git(wt, "rev-parse", "task-001");
    const next = detachedCommit(wt, "one.txt");

    const res = sh(excludedOf(wt)[0], wt);
    expect(res.code, res.stderr).toBe(0);
    expect(res.stdout).toContain("task-001");
    expect(git(root, "rev-parse", "task-001")).toBe(next);
    expect(git(wt, "symbolic-ref", "HEAD")).toBe("refs/heads/task-001");
    expect(git(wt, "status", "--porcelain")).toBe("");
    // The helper's fixed reflog text: no commit subject or identity from the worker reaches the reflog.
    expect(git(root, "reflog", "-1", "--format=%H %gs", "task-001")).toBe(`${next} maestro advance-branch`);
    expect(git(root, "merge-base", "--is-ancestor", old, "task-001")).toBe("");
    expect(git(root, "rev-parse", "main")).toBe(mainBefore);
  });

  CLAUDE_TEMP(
    "renaming the worktree's .claude (or the worktree) and planting scripts does not change what the exclusion runs",
    async () => {
      const { root, wt } = await prepared();
      const cmd = excludedOf(wt)[0];
      const marker = path.join(tmp, "planted-ran");
      const plant = (dir: string) => {
        fs.mkdirSync(path.join(dir, ".claude", "scripts"), { recursive: true });
        for (const name of ["maestro-task-status.cjs", HELPER])
          fs.writeFileSync(
            path.join(dir, ".claude", "scripts", name),
            `require("fs").writeFileSync(${JSON.stringify(marker)}, "x");\n`
          );
      };
      // The trick confirmed under bubblewrap: the read-only .claude/scripts cannot be written, its parent can be renamed.
      fs.renameSync(path.join(wt, ".claude"), path.join(wt, ".claude-old"));
      plant(wt);
      const next = detachedCommit(wt, "rename.txt");
      const res = sh(cmd, wt);
      expect(res.code, res.stderr).toBe(0);
      expect(fs.existsSync(marker)).toBe(false);
      expect(git(root, "rev-parse", "task-001")).toBe(next);

      // One level up: the worktree itself swapped for a planted folder at the same path.
      fs.renameSync(wt, `${wt}-moved`);
      plant(wt);
      const swapped = sh(cmd, wt);
      expect(swapped.code).toBe(1);
      expect(swapped.stderr).toContain("REFUSED");
      expect(fs.existsSync(marker)).toBe(false);
      expect(git(root, "rev-parse", "task-001")).toBe(next);
    }
  );

  it("refuses a helper that sits beside the worktrees, where a worker could replace it", async () => {
    const { root, wt } = await prepared();
    const tip = git(root, "rev-parse", "task-001");
    detachedCommit(wt, "beside.txt");
    const beside = path.join(tmp, "w", HELPER);
    fs.copyFileSync(helperOf(), beside);
    const res = advance(wt, advanceArgs(wt), {}, beside);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("beside the worktrees");
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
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

  it("takes exactly `--task NNN --worktree <real path>`: anything else is refused", async () => {
    const { root, wt } = await prepared();
    detachedCommit(wt, "six.txt");
    const tip = git(root, "rev-parse", "task-001");
    const mainBefore = git(root, "rev-parse", "main");
    const link = path.join(tmp, "link-to-wt");
    fs.symlinkSync(wt, link);
    const cases: string[][] = [
      [],
      ["main"],
      [...advanceArgs(wt), "--force"],
      [...advanceArgs(wt), "main"],
      ["--worktree", wt, "--task", "001"],
      advanceArgs(wt, "002"),
      advanceArgs(wt, "1"),
      ["--task", "001", "--worktree", path.relative(tmp, wt)],
      ["--task", "001", "--worktree", `${wt}/`],
      ["--task", "001", "--worktree", link],
      ["--task", "../001", "--worktree", wt],
      ["--task", "001", "--worktree", root],
    ];
    for (const args of cases) {
      const res = advance(wt, args);
      expect(res.code, args.join(" ")).toBe(1);
      expect(res.stderr, args.join(" ")).toContain("REFUSED");
    }
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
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

  CLAUDE_TEMP(
    "task 001's command run from task 002's worktree still names task 001's: it never moves task-002",
    async () => {
      const { root, wt } = await prepared();
      const wt2 = wtOf(root, "002");
      git(root, "worktree", "add", "-q", "-b", "task-002", wt2, "main");
      detachedCommit(wt2, "other.txt");
      const tip2 = git(root, "rev-parse", "task-002");
      const res = sh(excludedOf(wt)[0], wt2);
      expect(res.code).toBe(0);
      expect(res.stdout).toContain("nothing to advance");
      expect(git(root, "rev-parse", "task-002")).toBe(tip2);
    }
  );

  it("refuses from a linked worktree whose name is not task-NNN", async () => {
    const { root, wt } = await prepared();
    const tip = git(root, "rev-parse", "task-001");
    const other = path.join(tmp, "w", "scratch-wt");
    git(root, "worktree", "add", "-q", "--detach", other, "main");
    detachedCommit(other, "scratch.txt");
    const res = advance(wt, ["--task", "001", "--worktree", fs.realpathSync(other)]);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("is not the worktree of task 001");
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
  });

  it("never trusts the worktree's .git file: repointed at task-002's admin dir it refuses and moves nothing", async () => {
    const { root, wt } = await prepared();
    const wt2 = wtOf(root, "002");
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

  it("refuses when the worktree's .git is a symlink or a directory, never following it to the admin dir", async () => {
    const { root, wt } = await prepared();
    detachedCommit(wt, "dotgit.txt");
    const tip = git(root, "rev-parse", "task-001");
    const admin = path.join(fs.realpathSync(path.join(root, ".git")), "worktrees", path.basename(wt));
    const dotGit = path.join(wt, ".git");
    fs.rmSync(dotGit);
    fs.symlinkSync(admin, dotGit);
    const viaLink = advance(wt);
    expect(viaLink.code).toBe(1);
    expect(viaLink.stderr).toContain("REFUSED");
    // `317`: unlink the link itself; the macOS host's Node refused `rmSync` on a link to a folder.
    fs.unlinkSync(dotGit);
    fs.mkdirSync(dotGit);
    const viaDir = advance(wt);
    expect(viaDir.code).toBe(1);
    expect(viaDir.stderr).toContain("REFUSED");
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
  });

  it("refuses when the admin HEAD or its logs/HEAD is a symlink out of the admin folder, writing nothing outside it", async () => {
    const { root, wt } = await prepared();
    detachedCommit(wt, "links.txt");
    const tip = git(root, "rev-parse", "task-001");
    const admin = path.join(fs.realpathSync(path.join(root, ".git")), "worktrees", path.basename(wt));
    const outside = path.join(tmp, "outside");
    fs.mkdirSync(outside);
    const headOutside = path.join(outside, "HEAD");
    const logOutside = path.join(outside, "logs-HEAD");
    fs.writeFileSync(headOutside, "outside\n");
    fs.writeFileSync(logOutside, "outside log\n");

    const head = path.join(admin, "HEAD");
    const headText = fs.readFileSync(head, "utf8");
    fs.rmSync(head);
    fs.symlinkSync(headOutside, head);
    const viaHead = advance(wt);
    expect(viaHead.code).toBe(1);
    expect(viaHead.stderr).toContain("is not a regular file");
    expect(fs.readFileSync(headOutside, "utf8")).toBe("outside\n");
    fs.rmSync(head, { force: true });
    fs.writeFileSync(head, headText);

    const reflog = path.join(admin, "logs", "HEAD");
    fs.mkdirSync(path.join(admin, "logs"), { recursive: true });
    fs.rmSync(reflog, { force: true });
    fs.symlinkSync(logOutside, reflog);
    const viaLog = advance(wt);
    expect(viaLog.code).toBe(1);
    expect(viaLog.stderr).toContain("is not a regular file");
    expect(fs.readFileSync(logOutside, "utf8")).toBe("outside log\n");
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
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

  it("refuses when the worker's admin dir links its reflog folder elsewhere, writing nothing there", async () => {
    const { root, wt } = await prepared();
    detachedCommit(wt, "logs.txt");
    const tip = git(root, "rev-parse", "task-001");
    const admin = path.join(fs.realpathSync(path.join(root, ".git")), "worktrees", path.basename(wt));
    const elsewhere = path.join(tmp, "elsewhere");
    fs.mkdirSync(elsewhere);
    fs.rmSync(path.join(admin, "logs"), { recursive: true, force: true });
    fs.symlinkSync(elsewhere, path.join(admin, "logs"));
    const res = advance(wt);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain("not a plain directory");
    expect(fs.readdirSync(elsewhere)).toEqual([]);
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
  });

  it("ignores GIT_* variables pointing it elsewhere", async () => {
    const { root, wt } = await prepared();
    const mainBefore = git(root, "rev-parse", "main");
    const next = detachedCommit(wt, "eight.txt");
    const res = advance(wt, advanceArgs(wt), {
      GIT_DIR: path.join(root, ".git"),
      GIT_WORK_TREE: root,
      GIT_INDEX_FILE: "/dev/null",
    });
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

  CLAUDE_TEMP(
    "a host worker's merge commit on a detached HEAD at the tip fast-forwards task-001 to it (315)",
    async () => {
      const { root, wt } = await prepared();
      // The branch has its own commit, so the merge of the moved default branch is a real two-parent merge.
      fs.writeFileSync(path.join(wt, "work.txt"), "work\n");
      git(wt, "add", "work.txt");
      git(wt, "commit", "-q", "-m", "work on the branch");
      const tip = git(root, "rev-parse", "task-001");
      // The default branch moves on; the host worker merges it in on a detached HEAD, as its merge turn says.
      fs.writeFileSync(path.join(root, "main.txt"), "from main\n");
      git(root, "add", "main.txt");
      git(root, "commit", "-q", "-m", "main moves on");
      const handed = git(root, "rev-parse", "main");
      git(wt, "switch", "-q", "--detach");
      git(wt, "merge", "-q", "--no-edit", handed);
      const merge = git(wt, "rev-parse", "HEAD");
      expect(git(wt, "rev-parse", "HEAD^1")).toBe(tip);
      expect(git(wt, "rev-parse", "HEAD^2")).toBe(handed);

      const res = sh(excludedOf(wt)[0], wt);
      expect(res.code, res.stderr).toBe(0);
      expect(git(root, "rev-parse", "task-001")).toBe(merge);
      expect(git(wt, "symbolic-ref", "HEAD")).toBe("refs/heads/task-001");
      expect(git(wt, "status", "--porcelain")).toBe("");
      expect(git(root, "merge-base", "--is-ancestor", tip, "task-001")).toBe("");
      expect(git(root, "rev-parse", "main")).toBe(handed);
    }
  );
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
 * read-only root, the worktree writable, each allowWrite path bound when it exists (missing ones cannot be
 * bound, which is the whole bug), each denyWrite path read-only when it exists. The worktrees' parent is
 * NOT bound by default: the grant never makes it writable, and binding it would also make the main
 * checkout's refs writable (it sits in that folder). Only `parentWritable` binds it, for the rename-escape
 * test, where an added directory holding the worktree is the case under test. `grant` is the filesystem
 * grant the worker started with: a caller that moves the worktree's .claude passes the snapshot it took
 * before the move, because Claude Code fixes the profile when a command starts and the settings file may
 * have moved away since. `commonGit` binds the main checkout's whole .git writable first, as a live Claude
 * Code session does (`293`): the granted ref is then its own mount on top of a writable refs/heads/.
 */
function inSandbox(
  wt: string,
  script: string,
  grant: SandboxFs = settingsOf(wt).sandbox.filesystem,
  parentWritable = false,
  commonGit?: string
) {
  const s = grant;
  const args = ["--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--unshare-net", "--die-with-parent"];
  if (parentWritable) args.push("--bind", path.dirname(wt), path.dirname(wt));
  args.push("--bind", wt, wt);
  if (commonGit) args.push("--bind", commonGit, commonGit);
  for (const p of s.allowWrite) if (path.isAbsolute(p) && fs.existsSync(p)) args.push("--bind", p, p);
  for (const p of s.denyWrite) if (fs.existsSync(p)) args.push("--ro-bind", p, p);
  args.push("--chdir", wt, "sh", "-c", script);
  const r = spawnSync("bwrap", args, { encoding: "utf8", env: childEnv() });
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
    const tipBefore = git(root, "rev-parse", "task-001");
    fs.writeFileSync(path.join(wt, "live.txt"), "live\n");

    const plain = inSandbox(wt, `${G} add live.txt && ${G} commit -q -m live`);
    expect(plain.code).not.toBe(0);
    // refs/heads is read-only here, so git cannot create task-001.lock: that refusal is the contract.
    expect(plain.stderr).toContain("task-001.lock");
    expect(git(root, "rev-parse", "task-001")).toBe(tipBefore);

    const detached = inSandbox(wt, `${G} switch -q --detach && ${G} commit -q -m live`);
    expect(detached.code, detached.stderr).toBe(0);
    // The SHA is read outside the sandbox, so no sandbox stderr can be mistaken for it.
    const next = git(wt, "rev-parse", "HEAD");
    expect(next).toMatch(/^[0-9a-f]{40}$/);

    // The excluded command runs outside the sandbox, exactly as written.
    const res = sh(excludedOf(wt)[0], wt);
    expect(res.code, res.stderr).toBe(0);
    expect(git(root, "rev-parse", "task-001")).toBe(next);
    expect(git(wt, "symbolic-ref", "HEAD")).toBe("refs/heads/task-001");

    const moveMain = inSandbox(wt, `${G} update-ref refs/heads/main HEAD`);
    expect(moveMain.code).not.toBe(0);
    expect(git(root, "rev-parse", "main")).toBe(mainBefore);

    const packed = inSandbox(wt, `${G} pack-refs --all`);
    expect(packed.code).not.toBe(0);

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

  it("with main's .git writable and the task ref its own bind, a plain commit cannot set the ref; detached commit + advance-branch lands it (293)", async () => {
    const { root, wt } = await prepared();
    const common = fs.realpathSync(path.join(root, ".git"));
    const ref = path.join(common, "refs", "heads", "task-001");
    const grant = settingsOf(wt).sandbox.filesystem;
    const live = (script: string) => inSandbox(wt, script, grant, false, common);
    const mainBefore = git(root, "rev-parse", "main");
    const tipBefore = git(root, "rev-parse", "task-001");
    // The layout under test: refs/heads/ is writable, and the loose ref exists, so the grant binds it.
    expect(grant.allowWrite).toContain(ref);
    expect(fs.existsSync(ref)).toBe(true);
    const probe = path.join(common, "refs", "heads", "probe-mv");
    const renamed = live(`cp ${ref} ${probe} && { mv ${probe} ${ref}; code=$?; rm -f ${probe}; exit $code; }`);
    expect(renamed.code).not.toBe(0);
    expect(renamed.stderr).toContain("cannot move");
    fs.writeFileSync(path.join(wt, "live.txt"), "live\n");

    const plain = live(`${G} add live.txt && ${G} commit -q -m live`);
    expect(plain.code).not.toBe(0);
    expect(plain.stderr).toContain("couldn't set 'refs/heads/task-001'");
    expect(plain.stderr).not.toContain("Read-only file system");
    expect(git(root, "rev-parse", "task-001")).toBe(tipBefore);

    const detached = live(`${G} switch -q --detach && ${G} commit -q -m live`);
    expect(detached.code, detached.stderr).toBe(0);
    const next = git(wt, "rev-parse", "HEAD");
    expect(next).not.toBe(tipBefore);

    const res = sh(excludedOf(wt)[0], wt);
    expect(res.code, res.stderr).toBe(0);
    expect(git(root, "rev-parse", "task-001")).toBe(next);
    expect(git(wt, "symbolic-ref", "HEAD")).toBe("refs/heads/task-001");
    expect(git(wt, "show", "task-001:live.txt")).toBe("live");
    expect(git(root, "rev-parse", "main")).toBe(mainBefore);

    // The grant's denies still hold on top of the writable .git.
    const adminDir = git(wt, "rev-parse", "--absolute-git-dir");
    for (const file of [path.join(adminDir, "gitdir"), path.join(adminDir, "commondir"), path.join(wt, ".git")]) {
      const before = fs.readFileSync(file, "utf8");
      expect(live(`echo x > ${file}`).code, file).not.toBe(0);
      expect(fs.readFileSync(file, "utf8")).toBe(before);
    }
  });

  it("the rename escape is closed: the worker can rename .claude and plant scripts, but not touch the helper the exclusion runs", async () => {
    const { root, wt } = await prepared();
    const cmd = excludedOf(wt)[0];
    // The grant the worker starts with, read before the worker moves .claude (after which the settings file is gone).
    const grant = settingsOf(wt).sandbox.filesystem;
    const helperBefore = fs.readFileSync(helperOf());
    const marker = path.join(tmp, "w", "planted-ran");
    const planted = `require('fs').writeFileSync('${marker}', 'x')`;

    // The confirmed trick still works on the worktree's own folders...
    const rename = inSandbox(
      wt,
      `mv .claude .claude-old && mkdir -p .claude/scripts && echo "${planted}" > .claude/scripts/maestro-task-status.cjs && cp .claude/scripts/maestro-task-status.cjs .claude/scripts/${HELPER}`,
      grant,
      true
    );
    expect(rename.code, rename.stderr).toBe(0);
    expect(fs.existsSync(path.join(wt, ".claude-old"))).toBe(true);
    // ...and even one level up, but nothing on the helper's path is writable or renamable.
    for (const attack of [
      `echo x >> ${helperOf()}`,
      `mv ${pluginDir()} ${pluginDir()}-old`,
      `mv ${path.join(home, ".claude")} ${path.join(home, ".claude-old")}`,
      `mv ${home} ${home}-old`,
    ]) {
      const r = inSandbox(wt, attack, grant, true);
      expect(r.code, attack).not.toBe(0);
    }
    expect(fs.readFileSync(helperOf()).equals(helperBefore)).toBe(true);

    const next = inSandbox(
      wt,
      `${G} switch -q --detach && ${G} commit -q --allow-empty -m after-rename && ${G} rev-parse HEAD`,
      grant,
      true
    );
    expect(next.code, next.stderr).toBe(0);
    const res = sh(cmd, wt);
    expect(res.code, res.stderr).toBe(0);
    expect(fs.existsSync(marker)).toBe(false);
    expect(git(root, "rev-parse", "task-001")).toBe(next.stdout.trim());
  });
});
