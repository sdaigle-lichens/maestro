// `310` through the REAL installed maestro-task-status.cjs: the host worker's prepare step (`worker-worktree`)
// runs outside the sandbox once a sandboxed manager may run it itself, so it must not write through a link the
// worktree holds, must resolve the commit grant's git paths from the main checkout, must run its git calls in
// the worktree with hooks and fsmonitor off and an explicit git folder, and must print a SANDBOX-BLOCKED re-run
// command in the same relative form `ready` prints. Real git repos under os.tmpdir(); nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { prepareCommandFor } from "../../src/core/epics.js";
import {
  copyFileNoFollow,
  copyTreeNoFollow,
  isLinkRefusal,
  linkOnTheWay,
  mkdirNoFollow,
  plantedLinkAt,
  plantedLinksUnder,
  provisionExcludedDirs,
  provisionWorktreeInclude,
  readFileNoFollow,
  removeNoFollow,
  setAfterFolderCheckForTests,
  writeFileNoFollow,
  type GitRunner,
} from "../../src/core/worktree-footprint.js";
import { pinnedEnv } from "../helpers/env.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION = "sess-worker-310";
const TASK = "001-a.md";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-310-")));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function cli(root: string, args: string[], extraEnv: Record<string, string> = {}, sessionId = SESSION) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: root,
    HOME: tmp,
    CLAUDE_CODE_SESSION_ID: sessionId,
    ...extraEnv,
  };
  delete env.MAESTRO_WORKER_RUNTIME;
  const script = args[0] === "create" || args[0] === "link" ? "maestro-epic.cjs" : "maestro-task-status.cjs";
  const res = runScript([path.join(root, ".claude", "scripts", script), ...args], { cwd: root, encoding: "utf8", env });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

const prepare = (root: string, extraEnv: Record<string, string> = {}) => cli(root, ["worker-worktree", TASK], extraEnv);

async function repo(): Promise<string> {
  return fromTemplate("repo-310", path.join(tmp, "repo"), async (root) => {
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "r.sqlite"),
      path.join(path.dirname(root), "p.sqlite"),
      path.join(path.dirname(root), "h.sqlite")
    );
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), "# a\n\n## Blocked by\n\nNone\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    cli(root, ["create", "e1"], {}, "sess-mgr");
    cli(root, ["link", "e1", TASK], {}, "sess-mgr");
  });
}

const wtOf = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-001`);
const grantFile = (root: string) => path.join(wtOf(root), ".claude", "settings.local.json");

/** A repo whose worktree prepare already made, with its grant file removed again. */
async function preparedRepo(): Promise<string> {
  const root = await repo();
  const first = prepare(root);
  expect(first.out).toContain("is ready");
  fs.rmSync(grantFile(root), { force: true });
  return root;
}

describe("prepare refuses to write through a symlink in the worktree (310)", () => {
  it("a linked settings.local.json: NOT ready, the link named, its target unchanged, no grant written", async () => {
    const root = await preparedRepo();
    const outside = path.join(tmp, "outside.json");
    fs.writeFileSync(outside, "untouched\n");
    fs.symlinkSync(outside, grantFile(root));

    const res = prepare(root);
    expect(res.out).toContain("is NOT ready");
    expect(res.out).toContain(grantFile(root));
    expect(res.out).not.toContain("is ready:");
    expect(fs.readFileSync(outside, "utf8")).toBe("untouched\n");
    expect(fs.lstatSync(grantFile(root)).isSymbolicLink()).toBe(true);
  });

  it("a linked .claude folder: NOT ready, the link named, nothing written into its target", async () => {
    const root = await preparedRepo();
    const wt = wtOf(root);
    const outsideDir = path.join(tmp, "outside-dir");
    fs.mkdirSync(outsideDir);
    fs.rmSync(path.join(wt, ".claude"), { recursive: true, force: true });
    fs.symlinkSync(outsideDir, path.join(wt, ".claude"));

    const res = prepare(root);
    expect(res.out).toContain("is NOT ready");
    expect(res.out).toContain(path.join(wt, ".claude"));
    expect(fs.readdirSync(outsideDir)).toEqual([]);
  });

  it("a link prepare itself copied in (.worktreeinclude) is accepted on a re-run", async () => {
    const root = await repo();
    fs.appendFileSync(path.join(root, ".gitignore"), "\ncfg-link\nlocal.env.txt\n");
    fs.writeFileSync(path.join(root, ".worktreeinclude"), "cfg-link\nlocal.env.txt\n");
    git(root, "add", ".gitignore", ".worktreeinclude");
    git(root, "commit", "-q", "-m", "include");
    fs.writeFileSync(path.join(root, "local.env.txt"), "v=1\n");
    fs.symlinkSync("app.txt", path.join(root, "cfg-link"));

    const first = prepare(root);
    expect(first.out).toContain("is ready");
    const copiedLink = path.join(wtOf(root), "cfg-link");
    expect(fs.lstatSync(copiedLink).isSymbolicLink()).toBe(true);

    const again = prepare(root);
    expect(again.out).toContain("is ready");
    expect(again.out).not.toContain("is NOT ready");
    expect(fs.readlinkSync(copiedLink)).toBe("app.txt");
    expect(fs.existsSync(grantFile(root))).toBe(true);
  });

  it("a .worktreeinclude copy whose folder is a link in the worktree is refused, its target unchanged", async () => {
    const root = await repo();
    fs.appendFileSync(path.join(root, ".gitignore"), "\nconf/\n");
    fs.writeFileSync(path.join(root, ".worktreeinclude"), "conf/\n");
    git(root, "add", ".gitignore", ".worktreeinclude");
    git(root, "commit", "-q", "-m", "include");
    fs.mkdirSync(path.join(root, "conf"));
    fs.writeFileSync(path.join(root, "conf", "a.txt"), "from main\n");
    // Plant the link before the first prepare can copy: make the worktree by hand.
    git(root, "worktree", "add", "-q", "-b", "task-001", wtOf(root));
    const outsideDir = path.join(tmp, "elsewhere");
    fs.mkdirSync(outsideDir);
    fs.symlinkSync(outsideDir, path.join(wtOf(root), "conf"));

    const res = prepare(root);
    expect(res.out).toContain("is NOT ready");
    expect(res.out).toContain(path.join(wtOf(root), "conf"));
    expect(fs.readdirSync(outsideDir)).toEqual([]);
    expect(fs.existsSync(grantFile(root))).toBe(false);
  });
});

describe("the commit grant's git paths come from the main checkout (310)", () => {
  it("a .git file re-pointed at another worktree's admin folder: NOT ready, no grant written", async () => {
    const root = await preparedRepo();
    const other = path.join(tmp, "other");
    git(root, "worktree", "add", "-q", "-b", "other", other);
    const otherGitFile = fs.readFileSync(path.join(other, ".git"), "utf8");
    fs.writeFileSync(path.join(wtOf(root), ".git"), otherGitFile);

    const res = prepare(root);
    expect(res.out).toContain("NOT ready");
    expect(res.out).toContain("git worktree repair");
    expect(fs.existsSync(grantFile(root))).toBe(false);
  });

  it("the written grant names the main checkout's admin folder and common folder", async () => {
    const root = await repo();
    expect(prepare(root).out).toContain("is ready");
    const grant = fs.readFileSync(grantFile(root), "utf8");
    const common = fs.realpathSync(path.join(root, ".git"));
    expect(grant).toContain(path.join(common, "worktrees", path.basename(wtOf(root))));
  });
});

describe("git calls inside the worktree run with hooks and fsmonitor off and an explicit git folder (310)", () => {
  it.skipIf(process.platform === "win32")(
    "every git call prepare makes in the worktree carries the flags",
    async () => {
      const root = await repo();
      // A nested ignored .claude folder, so prepare's copy check runs `git status` in the worktree.
      fs.appendFileSync(path.join(root, ".gitignore"), "\napps/web/.claude/\n");
      git(root, "add", ".gitignore");
      git(root, "commit", "-q", "-m", "ignore nested");
      fs.mkdirSync(path.join(root, "apps", "web", ".claude"), { recursive: true });
      fs.writeFileSync(path.join(root, "apps", "web", ".claude", "local.md"), "x\n");
      // A fsmonitor hook in the main repo's shared config would run for any worktree call without the flags.
      const marker = path.join(tmp, "fsmonitor-ran");
      const monitor = path.join(tmp, "monitor.sh");
      fs.writeFileSync(monitor, `#!/bin/sh\npwd >> '${marker}'\nexit 1\n`, { mode: 0o755 });

      const realGit = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
      const bin = path.join(tmp, "bin");
      const log = path.join(tmp, "git-calls.log");
      fs.mkdirSync(bin);
      fs.writeFileSync(
        path.join(bin, "git"),
        `#!/bin/sh\nprintf '%s\\t%s\\n' "$PWD" "$*" >> '${log}'\nexec '${realGit}' "$@"\n`,
        { mode: 0o755 }
      );

      const res = prepare(root, { PATH: `${bin}${path.delimiter}${process.env.PATH ?? ""}` });
      expect(res.out).toContain("is ready");
      expect(fs.existsSync(path.join(wtOf(root), "apps", "web", ".claude", "local.md"))).toBe(true);

      const wt = wtOf(root);
      const inWorktree = fs
        .readFileSync(log, "utf8")
        .split("\n")
        .filter((l) => l.startsWith(`${wt}\t`));
      expect(inWorktree.length).toBeGreaterThan(0);
      for (const line of inWorktree) {
        expect(line).toContain("--git-dir=");
        expect(line).toContain(`--work-tree=${wt}`);
        expect(line).toContain("core.hooksPath=/dev/null");
        expect(line).toContain("core.fsmonitor=false");
      }
      expect(inWorktree.some((l) => l.includes(" status "))).toBe(true);

      // And a planted fsmonitor in the worktree's own config is not run by a re-run.
      git(root, "config", "extensions.worktreeConfig", "true");
      git(wt, "config", "--worktree", "core.fsmonitor", monitor);
      fs.rmSync(grantFile(root), { force: true });
      const again = prepare(root);
      expect(again.out).toContain("is ready");
      const ran = fs.existsSync(marker) ? fs.readFileSync(marker, "utf8").split("\n") : [];
      expect(ran).not.toContain(wt);
    }
  );
});

// 289: the re-run is the absolute prepare command with the project folder, printed as the user's `!` command.
// The relative `node .claude/scripts/...` form is only the no-folder fallback, which no production caller uses.
describe("the SANDBOX-BLOCKED re-run command is the absolute form with the project folder (310)", () => {
  it.skipIf(process.getuid?.() === 0)(
    "names the absolute prepare command with --project, no CLAUDE_PROJECT_DIR prefix",
    async () => {
      const root = await repo();
      const metaDir = path.join(root, ".git", "worktrees");
      fs.mkdirSync(metaDir, { recursive: true });
      fs.chmodSync(metaDir, 0o555);
      try {
        const res = prepare(root);
        expect(res.out).toContain("SANDBOX-BLOCKED");
        const rerun = res.out.match(/`(! node \S+maestro-task-status\.cjs --project \S+ worker-worktree '001-a\.md')`/);
        expect(rerun, res.out).not.toBeNull();
        expect(rerun![1]).toContain(`--project ${root} `);
        expect(rerun![1]).not.toContain("CLAUDE_PROJECT_DIR=");
        expect(res.out).not.toContain("node .claude/scripts/maestro-task-status.cjs worker-worktree");
      } finally {
        fs.chmodSync(metaDir, 0o755);
      }
    }
  );
});

describe("prepare installs nothing (310)", () => {
  it("creates no node_modules in the worktree even when main has a package.json", async () => {
    const root = await repo();
    fs.writeFileSync(path.join(root, "package.json"), '{"name":"x","version":"1.0.0"}\n');
    git(root, "add", "package.json");
    git(root, "commit", "-q", "-m", "pkg");
    expect(prepare(root).out).toContain("is ready");
    expect(fs.existsSync(path.join(wtOf(root), "node_modules"))).toBe(false);
  });
});

describe("no-follow primitives (310)", () => {
  const setup = () => {
    const wt = path.join(tmp, "wt");
    const outside = path.join(tmp, "out");
    fs.mkdirSync(wt);
    fs.mkdirSync(outside);
    return { wt, outside };
  };

  it("linkOnTheWay names the first link at or above the target, the target itself when outside, else null", () => {
    const { wt, outside } = setup();
    fs.symlinkSync(outside, path.join(wt, "a"));
    expect(linkOnTheWay(wt, path.join(wt, "a", "b", "c"))).toBe(path.join(wt, "a"));
    expect(linkOnTheWay(wt, path.join(wt, "x", "y"))).toBeNull();
    expect(linkOnTheWay(wt, path.join(outside, "f"))).toBe(path.join(outside, "f"));
    expect(linkOnTheWay(wt, wt)).toBeNull();
  });

  it("mkdirNoFollow and writeFileNoFollow refuse a linked folder; nothing lands in its target", () => {
    const { wt, outside } = setup();
    fs.symlinkSync(outside, path.join(wt, "a"));
    let err: unknown;
    try {
      mkdirNoFollow(wt, path.join(wt, "a", "b"));
    } catch (e) {
      err = e;
    }
    expect(isLinkRefusal(err)).toBe(true);
    expect(() => writeFileNoFollow(wt, path.join(wt, "a", "f.txt"), "x")).toThrow(/a/);
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  it("writeFileNoFollow refuses a linked file and leaves its target unchanged; copyFileNoFollow keeps the mode", () => {
    const { wt, outside } = setup();
    const target = path.join(outside, "t.txt");
    fs.writeFileSync(target, "keep\n");
    fs.symlinkSync(target, path.join(wt, "f.txt"));
    let err: unknown;
    try {
      writeFileNoFollow(wt, path.join(wt, "f.txt"), "changed\n");
    } catch (e) {
      err = e;
    }
    expect(isLinkRefusal(err)).toBe(true);
    expect(fs.readFileSync(target, "utf8")).toBe("keep\n");

    const src = path.join(tmp, "src.sh");
    fs.writeFileSync(src, "echo\n", { mode: 0o750 });
    copyFileNoFollow(wt, src, path.join(wt, "deep", "copy.sh"));
    expect(fs.readFileSync(path.join(wt, "deep", "copy.sh"), "utf8")).toBe("echo\n");
    expect(fs.statSync(path.join(wt, "deep", "copy.sh")).mode & 0o777).toBe(0o750);
  });

  it("provisionExcludedDirs reports a linked parent as refused and writes nothing through it", () => {
    const { wt, outside } = setup();
    const main = path.join(tmp, "main");
    fs.mkdirSync(path.join(main, "apps", "web", ".claude"), { recursive: true });
    fs.writeFileSync(path.join(main, "apps", "web", ".claude", "x.md"), "x\n");
    fs.symlinkSync(outside, path.join(wt, "apps"));
    const runner: GitRunner = (_cwd, args) =>
      args[0] === "ls-files" ? { ok: true, out: "apps/web/.claude/\0" } : { ok: true, out: "" };
    const r = provisionExcludedDirs(runner, main, wt);
    expect(r.copied).toEqual([]);
    expect(r.refused).toEqual([path.join(wt, "apps")]);
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  it("provisionWorktreeInclude refuses a linked settings.local.json and leaves its target unchanged", () => {
    const { wt, outside } = setup();
    const main = path.join(tmp, "main");
    fs.mkdirSync(path.join(main, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(main, ".worktreeinclude"), ".claude/settings.local.json\n");
    fs.writeFileSync(path.join(main, ".claude", "settings.local.json"), '{"a":1}\n');
    const target = path.join(outside, "s.json");
    fs.writeFileSync(target, "{}\n");
    fs.mkdirSync(path.join(wt, ".claude"));
    fs.symlinkSync(target, path.join(wt, ".claude", "settings.local.json"));
    const runner: GitRunner = (_cwd, args) =>
      args.includes("--cached") ? { ok: true, out: "" } : { ok: true, out: ".claude/settings.local.json\0" };
    const r = provisionWorktreeInclude(runner, main, wt);
    expect(r.refused).toEqual([path.join(wt, ".claude", "settings.local.json")]);
    expect(fs.readFileSync(target, "utf8")).toBe("{}\n");
  });
});

// `317`: removeNoFollow unlinks a link itself. The host (macOS) once refused fs.rmSync on a link to a folder
// ("Path is a directory"), so these assertions check the outcome on disk (lstat), not any rmSync behaviour.
describe("removeNoFollow on a link to a folder, a link to a file and an absent path (317)", () => {
  const isGone = (p: string) => {
    try {
      fs.lstatSync(p);
      return false;
    } catch {
      return true;
    }
  };

  it("removes a link to a folder and leaves the folder and its contents where they were", () => {
    const { wt, outside } = { wt: path.join(tmp, "wt"), outside: path.join(tmp, "out") };
    fs.mkdirSync(wt);
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, "keep.txt"), "keep\n");
    fs.symlinkSync(outside, path.join(wt, "l"), "dir");
    removeNoFollow(wt, path.join(wt, "l"));
    expect(isGone(path.join(wt, "l"))).toBe(true);
    expect(fs.readFileSync(path.join(outside, "keep.txt"), "utf8")).toBe("keep\n");
  });

  it("removes a folder holding a link to a folder, and deletes nothing in the link's target", () => {
    const { wt, outside } = { wt: path.join(tmp, "wt"), outside: path.join(tmp, "out") };
    fs.mkdirSync(path.join(wt, "d"), { recursive: true });
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, "keep.txt"), "keep\n");
    fs.symlinkSync(outside, path.join(wt, "d", "l"), "dir");
    fs.writeFileSync(path.join(wt, "d", "f.txt"), "f\n");
    removeNoFollow(wt, path.join(wt, "d"));
    expect(isGone(path.join(wt, "d"))).toBe(true);
    expect(fs.readFileSync(path.join(outside, "keep.txt"), "utf8")).toBe("keep\n");
  });

  it("removes a link to a file, leaving the file", () => {
    const { wt, outside } = { wt: path.join(tmp, "wt"), outside: path.join(tmp, "out") };
    fs.mkdirSync(wt);
    fs.mkdirSync(outside);
    const target = path.join(outside, "t.txt");
    fs.writeFileSync(target, "t\n");
    fs.symlinkSync(target, path.join(wt, "f.txt"));
    removeNoFollow(wt, path.join(wt, "f.txt"));
    expect(isGone(path.join(wt, "f.txt"))).toBe(true);
    expect(fs.readFileSync(target, "utf8")).toBe("t\n");
  });

  it("an absent path is no error", () => {
    const wt = path.join(tmp, "wt");
    fs.mkdirSync(wt);
    expect(() => removeNoFollow(wt, path.join(wt, "nothing", "here"))).not.toThrow();
    expect(() => removeNoFollow(wt, path.join(wt, "gone"))).not.toThrow();
  });
});

describe("more re-pointed .git, planted git config and removal refusals (310)", () => {
  it(".git replaced by a symlink: NOT ready, no grant written, the link's target unchanged", async () => {
    const root = await preparedRepo();
    const wt = wtOf(root);
    const target = path.join(tmp, "dotgit-target");
    fs.writeFileSync(target, "gitdir: /nowhere\n");
    fs.rmSync(path.join(wt, ".git"));
    fs.symlinkSync(target, path.join(wt, ".git"));

    const res = prepare(root);
    expect(res.out).toContain("NOT ready");
    expect(fs.readFileSync(target, "utf8")).toBe("gitdir: /nowhere\n");
    expect(fs.existsSync(grantFile(root))).toBe(false);
  });

  it(".git replaced by a folder: NOT ready, no grant written", async () => {
    const root = await preparedRepo();
    const wt = wtOf(root);
    fs.rmSync(path.join(wt, ".git"));
    fs.mkdirSync(path.join(wt, ".git"));
    fs.writeFileSync(path.join(wt, ".git", "HEAD"), "ref: refs/heads/main\n");

    const res = prepare(root);
    expect(res.out).toContain("NOT ready");
    expect(fs.existsSync(grantFile(root))).toBe(false);
  });

  it.skipIf(process.platform === "win32")(
    "a planted core.hooksPath in the worktree's config runs no hook on a re-run",
    async () => {
      const root = await repo();
      expect(prepare(root).out).toContain("is ready");
      const wt = wtOf(root);
      const hookDir = path.join(tmp, "planted-hooks");
      fs.mkdirSync(hookDir);
      const marker = path.join(tmp, "hookspath-ran");
      for (const name of ["post-checkout", "post-index-change", "post-status", "pre-commit", "post-merge"]) {
        fs.writeFileSync(path.join(hookDir, name), `#!/bin/sh\necho ${name} >> '${marker}'\n`, { mode: 0o755 });
      }
      git(root, "config", "extensions.worktreeConfig", "true");
      git(wt, "config", "--worktree", "core.hooksPath", hookDir);
      fs.rmSync(grantFile(root), { force: true });

      const again = prepare(root);
      expect(again.out).toContain("is ready");
      expect(fs.existsSync(marker)).toBe(false);
    }
  );

  it("a copy git does not ignore is removed only if no folder on its path became a link before the removal", () => {
    const main = path.join(tmp, "main-rm");
    const wt = path.join(tmp, "wt-rm");
    fs.mkdirSync(path.join(main, "conf"), { recursive: true });
    fs.writeFileSync(path.join(main, "conf", "x.txt"), "m\n");
    fs.writeFileSync(path.join(main, ".worktreeinclude"), "conf/x.txt\n");
    fs.mkdirSync(wt);
    const outside = path.join(tmp, "outside-rm");
    fs.mkdirSync(outside);
    const runner: GitRunner = (_cwd, args) => {
      if (args.includes("check-ignore")) {
        // The worker swaps the copy's folder for a link between the copy and the removal (the race case).
        fs.renameSync(path.join(wt, "conf"), path.join(tmp, "conf-moved"));
        fs.symlinkSync(outside, path.join(wt, "conf"));
        return { ok: false, out: "" };
      }
      return args.includes("--cached") ? { ok: true, out: "" } : { ok: true, out: "conf/x.txt\0" };
    };

    const r = provisionWorktreeInclude(runner, main, wt);
    expect(r.copied).toEqual([]);
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  it("a link planted at the worktree's .claude/maestro.json is never written through; its target is unchanged", async () => {
    const root = await preparedRepo();
    const wt = wtOf(root);
    const target = path.join(tmp, "outside-maestro.json");
    fs.writeFileSync(target, '{"keep":true}\n');
    fs.rmSync(path.join(wt, ".claude", "maestro.json"), { force: true });
    fs.symlinkSync(target, path.join(wt, ".claude", "maestro.json"));

    const res = prepare(root);
    expect(fs.readFileSync(target, "utf8")).toBe('{"keep":true}\n');
    // Acceptance criterion (copied file pointing outside the worktree): refused, named, NOT ready.
    expect(res.out).toContain("NOT ready");
    expect(res.out).toContain(path.join(wt, ".claude", "maestro.json"));
  });
});

describe("a link prepare copied in, pointing outside the repository, in ignored mode (310)", () => {
  function ignoredRepo(): string {
    const root = path.join(tmp, "repo-ign");
    fs.mkdirSync(root);
    git(root, "init", "-q", "-b", "main");
    const r = runScript([path.join(PLUGIN_ROOT, "scripts", "maestro-install.js"), root, "--ignore-mode", "ignored"], {
      encoding: "utf8",
      env: pinnedEnv(tmp),
    });
    if (r.status !== 0) throw new Error(`install failed: ${r.stdout}\n${r.stderr}`);
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), "# a\n\n## Blocked by\n\nNone\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    cli(root, ["create", "e1"], {}, "sess-mgr");
    cli(root, ["link", "e1", TASK], {}, "sess-mgr");
    return root;
  }

  it("a re-run is ready and does not write through the copied link; the outside target is unchanged", () => {
    const root = ignoredRepo();
    const outsideFile = path.join(tmp, "outside-tool.cjs");
    fs.writeFileSync(outsideFile, "keep\n");
    fs.symlinkSync(outsideFile, path.join(root, ".claude", "scripts", "ext-tool.cjs"));

    const first = prepare(root);
    expect(first.out).toContain("is ready");
    const copied = path.join(wtOf(root), ".claude", "scripts", "ext-tool.cjs");
    expect(fs.readlinkSync(copied)).toBe(outsideFile);

    const again = prepare(root);
    expect(again.out).toContain("is ready");
    expect(again.out).not.toContain("NOT ready");
    expect(fs.readFileSync(outsideFile, "utf8")).toBe("keep\n");
    expect(fs.readlinkSync(copied)).toBe(outsideFile);
  });

  it("a link planted at a runtime copy path (main has a file there): NOT ready, the link named, target unchanged", () => {
    const root = ignoredRepo();
    expect(prepare(root).out).toContain("is ready");
    const wt = wtOf(root);
    const copy = path.join(wt, ".claude", "scripts", "maestro-task-status.cjs");
    const outsideFile = path.join(tmp, "outside-script.cjs");
    fs.writeFileSync(outsideFile, "keep\n");
    fs.rmSync(copy, { force: true });
    fs.symlinkSync(outsideFile, copy);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res.out).toContain("NOT ready");
    expect(res.out).toContain(copy);
    expect(fs.existsSync(grantFile(root))).toBe(false);
    expect(fs.readFileSync(outsideFile, "utf8")).toBe("keep\n");
  });

  it("a link planted at the ignored task file's copy path: NOT ready, the link named", () => {
    const root = ignoredRepo();
    expect(prepare(root).out).toContain("is ready");
    const copy = path.join(wtOf(root), ".claude", "maestro-tasks", TASK);
    const outsideFile = path.join(tmp, "outside-task.md");
    fs.writeFileSync(outsideFile, "keep\n");
    fs.rmSync(copy, { force: true });
    fs.symlinkSync(outsideFile, copy);

    const res = prepare(root);
    expect(res.out).toContain("NOT ready");
    expect(res.out).toContain(copy);
    expect(fs.readFileSync(outsideFile, "utf8")).toBe("keep\n");
  });

  it("a copied link whose text was changed in the worktree is refused on the re-run", () => {
    const root = ignoredRepo();
    const outsideFile = path.join(tmp, "outside-tool.cjs");
    fs.writeFileSync(outsideFile, "keep\n");
    fs.symlinkSync(outsideFile, path.join(root, ".claude", "scripts", "ext-tool.cjs"));
    expect(prepare(root).out).toContain("is ready");
    const copied = path.join(wtOf(root), ".claude", "scripts", "ext-tool.cjs");
    const other = path.join(tmp, "other-target.cjs");
    fs.writeFileSync(other, "other\n");
    fs.rmSync(copied);
    fs.symlinkSync(other, copied);

    const res = prepare(root);
    expect(res.out).toContain("NOT ready");
    expect(res.out).toContain(copied);
    expect(fs.readFileSync(other, "utf8")).toBe("other\n");
  });
});

describe("a link planted at a .worktreeinclude copy path (310)", () => {
  it("main has a file there: NOT ready, the link named, its target unchanged", async () => {
    const root = await repo();
    fs.appendFileSync(path.join(root, ".gitignore"), "\nlocal.cfg\n");
    fs.writeFileSync(path.join(root, ".worktreeinclude"), "local.cfg\n");
    git(root, "add", ".gitignore", ".worktreeinclude");
    git(root, "commit", "-q", "-m", "include");
    fs.writeFileSync(path.join(root, "local.cfg"), "v=1\n");
    expect(prepare(root).out).toContain("is ready");
    const copy = path.join(wtOf(root), "local.cfg");
    const outsideFile = path.join(tmp, "outside.cfg");
    fs.writeFileSync(outsideFile, "keep\n");
    fs.rmSync(copy);
    fs.symlinkSync(outsideFile, copy);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res.out).toContain("NOT ready");
    expect(res.out).toContain(copy);
    expect(fs.existsSync(grantFile(root))).toBe(false);
    expect(fs.readFileSync(outsideFile, "utf8")).toBe("keep\n");
  });
});

describe("a link planted inside a folder copied through a .worktreeinclude folder entry (310)", () => {
  it("NOT ready on the re-run, the link named, its target unchanged", async () => {
    const root = await repo();
    fs.appendFileSync(path.join(root, ".gitignore"), "\nconf/\n");
    fs.writeFileSync(path.join(root, ".worktreeinclude"), "conf/\n");
    git(root, "add", ".gitignore", ".worktreeinclude");
    git(root, "commit", "-q", "-m", "include");
    fs.mkdirSync(path.join(root, "conf", "deep"), { recursive: true });
    fs.writeFileSync(path.join(root, "conf", "deep", "a.txt"), "from main\n");
    expect(prepare(root).out).toContain("is ready");
    const copy = path.join(wtOf(root), "conf", "deep", "a.txt");
    expect(fs.readFileSync(copy, "utf8")).toBe("from main\n");
    const outsideFile = path.join(tmp, "outside-a.txt");
    fs.writeFileSync(outsideFile, "keep\n");
    fs.rmSync(copy);
    fs.symlinkSync(outsideFile, copy);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res.out).toContain("NOT ready");
    expect(res.out).toContain(copy);
    expect(fs.existsSync(grantFile(root))).toBe(false);
    expect(fs.readFileSync(outsideFile, "utf8")).toBe("keep\n");
  });
});

describe("plantedLinksUnder (310)", () => {
  it("finds a planted link at any depth, keeps main's own links, follows no link", () => {
    const main = path.join(tmp, "repo");
    const wt = path.join(tmp, "repo-task-001");
    fs.mkdirSync(path.join(main, "d", "e"), { recursive: true });
    fs.mkdirSync(path.join(wt, "d", "e"), { recursive: true });
    fs.writeFileSync(path.join(main, "d", "e", "f.txt"), "x");
    fs.symlinkSync("../e", path.join(main, "d", "own"));
    fs.symlinkSync("../e", path.join(wt, "d", "own"));
    const outside = path.join(tmp, "out");
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(wt, "d", "e", "f.txt"));
    fs.symlinkSync(outside, path.join(wt, "d", "extra"));
    const found = plantedLinksUnder(path.join(wt, "d"), path.join(main, "d"), main, wt).sort();
    expect(found).toEqual([path.join(wt, "d", "e", "f.txt"), path.join(wt, "d", "extra")].sort());
    expect(plantedLinksUnder(path.join(wt, "missing"), path.join(main, "missing"), main, wt)).toEqual([]);
  });
});

describe("plantedLinkAt (310)", () => {
  it("accepts main's link text and its re-pointed form, refuses any other link, ignores a plain file", () => {
    const main = path.join(tmp, "repo");
    const wt = path.join(tmp, "repo-task-001");
    fs.mkdirSync(main);
    fs.mkdirSync(wt);
    fs.symlinkSync(path.join(main, "docs"), path.join(main, "l"));
    // As copied before 222, and as re-pointed by 222.
    fs.symlinkSync(path.join(main, "docs"), path.join(wt, "a"));
    fs.symlinkSync(path.join(wt, "docs"), path.join(wt, "b"));
    fs.symlinkSync("/elsewhere", path.join(wt, "c"));
    fs.writeFileSync(path.join(wt, "f"), "x");
    const src = path.join(main, "l");
    expect(plantedLinkAt(path.join(wt, "a"), src, main, wt)).toBe(false);
    expect(plantedLinkAt(path.join(wt, "b"), src, main, wt)).toBe(false);
    expect(plantedLinkAt(path.join(wt, "c"), src, main, wt)).toBe(true);
    expect(plantedLinkAt(path.join(wt, "f"), src, main, wt)).toBe(false);
    // main has a plain file (or nothing) there: any link is planted.
    fs.writeFileSync(path.join(main, "plain"), "x");
    expect(plantedLinkAt(path.join(wt, "a"), path.join(main, "plain"), main, wt)).toBe(true);
    expect(plantedLinkAt(path.join(wt, "a"), path.join(main, "missing"), main, wt)).toBe(true);
  });
});

describe("the SANDBOX-BLOCKED re-run command quotes the task name (310)", () => {
  it("a task name with a single quote is shell-quoted in the absolute form with the project folder", () => {
    const root = fs.realpathSync(os.tmpdir());
    const cmd = prepareCommandFor(".claude/maestro-tasks/it's a.md", root);
    expect(cmd).toContain(`--project ${root} `);
    expect(cmd).toMatch(/maestro-task-status\.cjs --project \S+ worker-worktree 'it'\\''s a\.md'$/);
  });
});

describe("a parent folder swapped for a link after the check (310)", () => {
  // The swap a live worker could race in: once `<wt>/.claude` has been checked and opened, it is renamed
  // and a link to a folder outside the worktree is put in its place, before the file is opened.
  const setup = () => {
    const wt = path.join(tmp, "wt");
    const outside = path.join(tmp, "out");
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    fs.mkdirSync(outside);
    const claude = path.join(wt, ".claude");
    let swapped = false;
    setAfterFolderCheckForTests((dir) => {
      if (swapped || dir !== claude) return;
      swapped = true;
      fs.renameSync(claude, path.join(wt, ".claude-moved"));
      fs.symlinkSync(outside, claude);
    });
    return { wt, outside, file: path.join(claude, "settings.local.json"), wasSwapped: () => swapped };
  };
  afterEach(() => setAfterFolderCheckForTests(null));

  // `317`: Linux only. Without /proc/self/fd (macOS) a prepare act goes by path after the check, so a swap
  // in between can land outside: the race is narrowed, not closed. That is the accepted limit documented in
  // worktree-footprint.ts and guard-design ("macOS has no /proc, so each prepare act goes by path").
  it.runIf(process.platform === "linux")(
    "writeFileNoFollow writes nothing outside the worktree and reports the refusal",
    () => {
      const { wt, outside, file, wasSwapped } = setup();
      let err: unknown;
      try {
        writeFileNoFollow(wt, file, '{"swapped": true}\n');
      } catch (e) {
        err = e;
      }
      expect(wasSwapped()).toBe(true);
      expect(fs.readdirSync(outside)).toEqual([]);
      expect(isLinkRefusal(err)).toBe(true);
    }
  );

  it("writeFileNoFollow does not truncate a file outside the worktree reached through the swapped folder", () => {
    const { wt, outside, file } = setup();
    fs.writeFileSync(path.join(outside, "settings.local.json"), "keep\n");
    try {
      writeFileNoFollow(wt, file, "changed\n");
    } catch {
      // refused: checked below
    }
    expect(fs.readFileSync(path.join(outside, "settings.local.json"), "utf8")).toBe("keep\n");
  });

  it.runIf(process.platform === "linux")("readFileNoFollow reads nothing from outside the worktree", () => {
    const { wt, outside, file } = setup();
    fs.writeFileSync(path.join(outside, "settings.local.json"), '{"secret": 1}\n');
    // Absent from the pinned (moved) folder: the read says absent, it does not reach the outside file.
    expect(readFileNoFollow(wt, file)).toBeNull();
  });

  it.runIf(process.platform === "linux")(
    "readFileNoFollow refuses the swap when the file sits in the pinned folder",
    () => {
      const { wt, outside, file } = setup();
      fs.writeFileSync(file, '{"inside": 1}\n');
      fs.writeFileSync(path.join(outside, "settings.local.json"), '{"secret": 1}\n');
      let read: string | null = null;
      let err: unknown;
      try {
        read = readFileNoFollow(wt, file);
      } catch (e) {
        err = e;
      }
      expect(read).toBeNull();
      expect(isLinkRefusal(err)).toBe(true);
    }
  );

  // `317`: Linux only, for the same documented limit as the write above (no /proc/self/fd on macOS).
  it.runIf(process.platform === "linux")("mkdirNoFollow makes no folder outside the worktree", () => {
    const { wt, outside } = setup();
    try {
      mkdirNoFollow(wt, path.join(wt, ".claude", "a", "b"));
    } catch {
      // refused or made in the moved folder: either way nothing outside
    }
    expect(fs.readdirSync(outside)).toEqual([]);
  });
});

describe("readFileNoFollow and a hard link (310)", () => {
  it("refuses to read or write a file with a second hard link, and returns null for an absent file", () => {
    const wt = path.join(tmp, "wt");
    const outside = path.join(tmp, "out");
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    fs.mkdirSync(outside);
    const target = path.join(outside, "t.json");
    fs.writeFileSync(target, "keep\n");
    const file = path.join(wt, ".claude", "settings.local.json");
    fs.linkSync(target, file);
    expect(() => readFileNoFollow(wt, file)).toThrow(/hard link/);
    expect(() => writeFileNoFollow(wt, file, "changed\n")).toThrow(/hard link/);
    expect(fs.readFileSync(target, "utf8")).toBe("keep\n");
    expect(readFileNoFollow(wt, path.join(wt, ".claude", "absent.json"))).toBeNull();
    expect(readFileNoFollow(wt, path.join(wt, "nofolder", "absent.json"))).toBeNull();
  });
});

describe("a folder copy and a removal against a folder swapped mid-walk (310)", () => {
  afterEach(() => setAfterFolderCheckForTests(null));
  const dirs = () => {
    const wt = path.join(tmp, "wt");
    const main = path.join(tmp, "main");
    const outside = path.join(tmp, "out");
    for (const d of [wt, main, outside]) fs.mkdirSync(d);
    return { wt, main, outside };
  };
  // Swap `dir` for a link to `outside` the first time a folder check of `dir` completes.
  const swapOnFirstCheck = (dir: string, outside: string) => {
    let swapped = false;
    setAfterFolderCheckForTests((d) => {
      if (d !== dir || swapped) return;
      swapped = true;
      fs.renameSync(dir, `${dir}-moved`);
      fs.symlinkSync(outside, dir);
    });
    return () => swapped;
  };

  it("copyTreeNoFollow keeps link text, the file mode, and never overwrites what exists", () => {
    const { wt, main } = dirs();
    const src = path.join(main, "x");
    fs.mkdirSync(path.join(src, "sub"), { recursive: true });
    fs.writeFileSync(path.join(src, "run.sh"), "#!/bin/sh\n", { mode: 0o755 });
    fs.writeFileSync(path.join(src, "sub", "kept.txt"), "main\n");
    fs.symlinkSync(path.join("..", "elsewhere", "t"), path.join(src, "sub", "l"));
    fs.mkdirSync(path.join(wt, "x", "sub"), { recursive: true });
    fs.writeFileSync(path.join(wt, "x", "sub", "kept.txt"), "worktree\n");
    copyTreeNoFollow(wt, src, path.join(wt, "x"));
    expect(fs.readlinkSync(path.join(wt, "x", "sub", "l"))).toBe(path.join("..", "elsewhere", "t"));
    expect(fs.statSync(path.join(wt, "x", "run.sh")).mode & 0o777).toBe(0o755);
    expect(fs.readFileSync(path.join(wt, "x", "sub", "kept.txt"), "utf8")).toBe("worktree\n");
  });

  it.runIf(process.platform === "linux")(
    "copyTreeNoFollow creates nothing outside when the fresh top folder is swapped for a link mid-copy",
    () => {
      const { wt, main, outside } = dirs();
      const src = path.join(main, "x");
      fs.mkdirSync(path.join(src, "sub"), { recursive: true });
      for (const n of ["a.json", "b.json", "c.json"]) fs.writeFileSync(path.join(src, n), "{}\n");
      fs.writeFileSync(path.join(src, "sub", "d.json"), "{}\n");
      const swapped = swapOnFirstCheck(path.join(wt, "x"), outside);
      let err: unknown;
      try {
        copyTreeNoFollow(wt, src, path.join(wt, "x"));
      } catch (e) {
        err = e;
      }
      expect(swapped()).toBe(true);
      expect(isLinkRefusal(err)).toBe(true);
      expect(fs.readdirSync(outside)).toEqual([]);
    }
  );

  it.runIf(process.platform === "linux")(
    "copyTreeNoFollow creates nothing outside when a nested folder is swapped for a link mid-copy",
    () => {
      const { wt, main, outside } = dirs();
      const src = path.join(main, "x");
      fs.mkdirSync(path.join(src, "sub"), { recursive: true });
      for (const n of ["d.json", "e.json"]) fs.writeFileSync(path.join(src, "sub", n), "{}\n");
      const swapped = swapOnFirstCheck(path.join(wt, "x", "sub"), outside);
      expect(() => copyTreeNoFollow(wt, src, path.join(wt, "x"))).toThrow();
      expect(swapped()).toBe(true);
      expect(fs.readdirSync(outside)).toEqual([]);
    }
  );

  for (const nth of [1, 2])
    it(`removeNoFollow deletes nothing in a link target swapped in for a folder (check ${nth})`, () => {
      const { wt, outside } = dirs();
      fs.writeFileSync(path.join(outside, "keep.txt"), "keep\n");
      const d = path.join(wt, "d");
      const sub = path.join(d, "sub");
      fs.mkdirSync(sub, { recursive: true });
      fs.writeFileSync(path.join(sub, "f.txt"), "x\n");
      // 1: the swap lands before the entries of `d` are listed; 2: after `sub` was seen as a folder,
      // before it is opened.
      let seen = 0;
      setAfterFolderCheckForTests((dir) => {
        if (dir !== d || ++seen !== nth) return;
        fs.renameSync(sub, path.join(wt, "sub-moved"));
        fs.symlinkSync(outside, sub);
      });
      try {
        removeNoFollow(wt, d);
      } catch (e) {
        expect(isLinkRefusal(e)).toBe(true);
      }
      expect(seen).toBeGreaterThanOrEqual(nth);
      expect(fs.readFileSync(path.join(outside, "keep.txt"), "utf8")).toBe("keep\n");
    });
});

describe.runIf(process.platform === "linux")("the worktree folder itself swapped for a link (310)", () => {
  it("readFileNoFollow and writeFileNoFollow refuse; nothing outside is read or changed", () => {
    const wt = path.join(tmp, "wt");
    const outside = path.join(tmp, "out");
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(wt, ".claude", "settings.local.json"), '{"inside": 1}\n');
    fs.mkdirSync(path.join(outside, ".claude"), { recursive: true });
    const secret = path.join(outside, ".claude", "settings.local.json");
    fs.writeFileSync(secret, '{"secret": 1}\n');
    fs.renameSync(wt, path.join(tmp, "wt-moved"));
    fs.symlinkSync(outside, wt);
    const file = path.join(wt, ".claude", "settings.local.json");
    expect(() => readFileNoFollow(wt, file)).toThrow(/so nothing was written/);
    expect(() => writeFileNoFollow(wt, file, "changed\n")).toThrow(/so nothing was written/);
    expect(fs.readFileSync(secret, "utf8")).toBe('{"secret": 1}\n');
  });
});
