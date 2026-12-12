// Task 192, test round 6 (QA after the third review): switch-back never loses a local file. Independent
// probes against real temp git repositories: an ignored or untracked local file, an ignored directory and
// symlinks in the way, never-commit files, the printed `!` command, and the forbidden-command sweep.
// The installed .claude/scripts/maestro-task-status.cjs runs as a child process; nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const IS_ROOT = typeof process.getuid === "function" && process.getuid() === 0;

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-192-r6-")));
});
afterEach(() => {
  // Restore any directory a test made read-only so the temp tree can be removed.
  for (const dir of ["ro"]) {
    const p = path.join(tmp, "repo", dir);
    if (fs.existsSync(p)) fs.chmodSync(p, 0o755);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function status(root: string, ...args: string[]) {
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
  const res = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: e,
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

function write(root: string, rel: string, content: string) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};

const NEVER = "data/keep/**";

async function installed(landing: object = { never_commit_paths: [NEVER] }): Promise<string> {
  return fromTemplate(JSON.stringify(landing), path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    const cfg = JSON.parse(read(root, ".claude/maestro.json"));
    write(root, ".claude/maestro.json", JSON.stringify({ ...cfg, landing }, null, 2));
    write(root, ".gitignore", `${fs.existsSync(path.join(root, ".gitignore")) ? read(root, ".gitignore") : ""}data/\n`);
    write(root, "app.txt", "app\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    expect(status(root, "sync").code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
}

/**
 * A feature branch cut from main BEFORE `mainChange` runs on main, then checked out. So the default
 * branch tracks something the feature checkout does not.
 */
function featureBeforeMainChange(root: string, mainChange: (root: string) => void): void {
  git(root, "branch", "feature");
  mainChange(root);
  commitAll(root, "main change");
  git(root, "switch", "-q", "feature");
}

/** Every `! ` command the output prints for the user. */
function printedCommands(out: string): string[] {
  return out
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("! "))
    .map((l) => l.slice(2).trim());
}

/** Run a printed `!` command the way the user would, from a shell. Its exit status. */
function runPrinted(cmd: string): number {
  const r = spawnSync("sh", ["-c", cmd], { encoding: "utf8" });
  return r.status ?? -1;
}

const FORBIDDEN =
  /--force\b|(?:^|\s)-f\b|--discard-changes|reset --hard|checkout -f|(?<!no-)overwrite-ignore|clean -f|--overwrite\b/;

describe("R6 (1): an ignored local file in the way stops switch-back and is never overwritten", () => {
  it("an ignored file git would overwrite: refused, named, content kept, and the printed command cannot overwrite it", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => {
      write(r, "data/shared.txt", "main\n");
      git(r, "add", "-f", "data/shared.txt");
    });
    write(root, "data/shared.txt", "mine\n");
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("feature");
    expect(read(root, "data/shared.txt")).toBe("mine\n");
    expect(r.out).toContain("FAILED");
    expect(r.out).toContain("data/shared.txt");
    expect(r.out).toContain("the main checkout is unchanged on feature");
    const cmds = printedCommands(r.out);
    expect(cmds.length).toBeGreaterThan(0);
    for (const c of cmds) expect(c, c).not.toMatch(FORBIDDEN);
    for (const c of cmds) {
      expect(runPrinted(c), c).not.toBe(0);
      expect(read(root, "data/shared.txt")).toBe("mine\n");
      expect(git(root, "branch", "--show-current")).toBe("feature");
    }
  });

  it("an ignored file in a nested ignored subdirectory the branch tracks is named by its full path", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => {
      write(r, "data/sub/shared.txt", "main\n");
      git(r, "add", "-f", "data/sub/shared.txt");
    });
    write(root, "data/sub/shared.txt", "mine\n");
    write(root, "data/keep.txt", "other\n");
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("data/sub/shared.txt");
    expect(read(root, "data/sub/shared.txt")).toBe("mine\n");
    expect(read(root, "data/keep.txt")).toBe("other\n");
  });

  it("an untracked (not ignored) local file in the way is refused and kept", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => write(r, "newfile.txt", "main\n"));
    write(root, "newfile.txt", "mine\n");
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("feature");
    expect(read(root, "newfile.txt")).toBe("mine\n");
    expect(r.out).toContain("newfile.txt");
  });
});

describe("R6 (2): ignored directories in the way", () => {
  it("an ignored directory where the default branch tracks a FILE of the same name: refused, the directory kept", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => write(r, "data", "a file\n"));
    write(root, "data/deep/notes", "mine\n");
    write(root, "data/node_modules/pkg/i.js", "x\n");
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("feature");
    expect(fs.statSync(path.join(root, "data")).isDirectory()).toBe(true);
    expect(read(root, "data/deep/notes")).toBe("mine\n");
    expect(read(root, "data/node_modules/pkg/i.js")).toBe("x\n");
    expect(r.out).toContain("data");
  });

  it("an ignored directory the default branch tracks files inside: refused, the local files inside kept", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => {
      write(r, "data/a.txt", "main a\n");
      git(r, "add", "-f", "data/a.txt");
    });
    write(root, "data/a.txt", "mine a\n");
    write(root, "data/extra/e.txt", "mine e\n");
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(read(root, "data/a.txt")).toBe("mine a\n");
    expect(read(root, "data/extra/e.txt")).toBe("mine e\n");
    expect(r.out).toContain("data/a.txt");
  });
});

describe("R6 (3): symlinks in the way", () => {
  it("an ignored symlink to a real file, where the default branch tracks a file: refused, link and target intact", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => {
      write(r, "data/shared.txt", "main\n");
      git(r, "add", "-f", "data/shared.txt");
    });
    write(root, "precious.txt", "precious\n");
    fs.mkdirSync(path.join(root, "data"), { recursive: true });
    fs.symlinkSync("../precious.txt", path.join(root, "data/shared.txt"));
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("feature");
    expect(fs.lstatSync(path.join(root, "data/shared.txt")).isSymbolicLink()).toBe(true);
    expect(read(root, "precious.txt")).toBe("precious\n");
    expect(r.out).toContain("data/shared.txt");
  });

  it("an ignored DANGLING symlink in the way: refused, the link kept", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => {
      write(r, "data/shared.txt", "main\n");
      git(r, "add", "-f", "data/shared.txt");
    });
    fs.mkdirSync(path.join(root, "data"), { recursive: true });
    fs.symlinkSync(path.join(tmp, "nowhere.txt"), path.join(root, "data/shared.txt"));
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("feature");
    expect(fs.lstatSync(path.join(root, "data/shared.txt")).isSymbolicLink()).toBe(true);
  });

  it("an ignored symlink to a directory where the default branch tracks a directory: refused, the target intact", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => {
      write(r, "data/d/x.txt", "main x\n");
      git(r, "add", "-f", "data/d/x.txt");
    });
    write(root, "realdir/inner.txt", "real\n");
    fs.mkdirSync(path.join(root, "data"), { recursive: true });
    fs.symlinkSync("../realdir", path.join(root, "data/d"));
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("feature");
    expect(fs.lstatSync(path.join(root, "data/d")).isSymbolicLink()).toBe(true);
    expect(read(root, "realdir/inner.txt")).toBe("real\n");
  });
});

describe("R6 (4): never-commit files and the switch", () => {
  it("an ignored never-commit file in the way: refused and kept (ignored files are not held, so none is moved)", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => {
      write(r, "data/keep/cfg.txt", "main\n");
      git(r, "add", "-f", "data/keep/cfg.txt");
    });
    write(root, "data/keep/cfg.txt", "mine\n");
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("feature");
    expect(read(root, "data/keep/cfg.txt")).toBe("mine\n");
    expect(fs.existsSync(path.join(root, ".git", "maestro-held"))).toBe(false);
  });

  it("a tracked never-commit file the switch rewrites is set aside and the user's copy is put back", async () => {
    const root = await installed({ never_commit_paths: ["data/keep/**"] });
    // Tracked on both sides; the feature checkout has the user's local edit.
    write(root, "data/keep/cfg.txt", "base\n");
    git(root, "add", "-f", "data/keep/cfg.txt");
    git(root, "commit", "-q", "-m", "track cfg");
    featureBeforeMainChange(root, (r) => write(r, "data/keep/cfg.txt", "branch\n"));
    write(root, "data/keep/cfg.txt", "local\n");
    const r = status(root, "switch-back");
    expect(r.code, r.out).toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("main");
    expect(read(root, "data/keep/cfg.txt")).toBe("local\n");
    const parent = path.join(root, ".git", "maestro-held");
    expect(fs.existsSync(parent) ? fs.readdirSync(parent) : []).toEqual([]);
  });

  it("a tracked, modified, NON-never-commit file blocks the switch before anything is touched", async () => {
    const root = await installed({ never_commit_paths: ["data/keep/**"] });
    featureBeforeMainChange(root, (r) => write(r, "app.txt", "main\n"));
    write(root, "app.txt", "mine\n");
    const r = status(root, "switch-back");
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("app.txt");
    expect(git(root, "branch", "--show-current")).toBe("feature");
    expect(read(root, "app.txt")).toBe("mine\n");
  });
});

describe("R6 (5): the sandbox-blocked path names a command, changes nothing, and never offers an overwrite", () => {
  it.skipIf(IS_ROOT)(
    "a path the switch rewrites that this process cannot write: SANDBOX-BLOCKED, no switch attempted",
    async () => {
      const root = await installed();
      write(root, "ro/f.txt", "base\n");
      commitAll(root, "track ro");
      featureBeforeMainChange(root, (r) => write(r, "ro/f.txt", "main\n"));
      fs.chmodSync(path.join(root, "ro"), 0o555);
      const r = status(root, "switch-back");
      fs.chmodSync(path.join(root, "ro"), 0o755);
      expect(r.code, r.out).not.toBe(0);
      expect(r.out).toContain("SANDBOX-BLOCKED");
      expect(git(root, "branch", "--show-current")).toBe("feature");
      const cmds = printedCommands(r.out);
      expect(cmds.length).toBe(1);
      expect(cmds[0]).toMatch(/switch --no-overwrite-ignore main$/);
      for (const c of cmds) expect(c).not.toMatch(FORBIDDEN);
    }
  );
});

describe("R6 (6): the failure output agrees with itself and never offers a forbidden command", () => {
  it("every FAILED output names the file, says never delete or overwrite, and points at the ask-first rule", async () => {
    const root = await installed();
    featureBeforeMainChange(root, (r) => {
      write(r, "data/shared.txt", "main\n");
      git(r, "add", "-f", "data/shared.txt");
    });
    write(root, "data/shared.txt", "mine\n");
    const r = status(root, "switch-back");
    expect(r.out).toContain("never deleted or overwritten");
    expect(r.out).toContain("land-the-task");
    expect(r.out).toContain("Then run switch-back again");
    expect(r.out).not.toMatch(FORBIDDEN);
  });

  it("a switch-back that is already on the default branch prints nothing to overwrite", async () => {
    const root = await installed();
    const r = status(root, "switch-back");
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(FORBIDDEN);
  });
});
