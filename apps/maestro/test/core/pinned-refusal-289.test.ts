// `289` (review fix): a command a pinned run refuses takes the call's own failure path. The host merge
// (`maestro-task-status.cjs --project <main> merge`) runs `landing.regenerate` and `verify_command`; when the pinned
// run refuses one of them the merge must end cleanly: no MERGE_HEAD left in the main checkout, the held user files
// restored, the verify outcome kept, and the reason printed. The end-to-end cases run the real script in a real
// process (MAESTRO_TEST_SPAWN) against real git repositories under a throwaway HOME. The wrapper contract cases
// (spawnSync, exec, execFile, spawn, execSync, execFileSync, the diffFilter pin) run in-process against a copy of
// child_process wrapped by `pinGitSpawns`.

import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import childProcess, { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import {
  darwinScratchParents,
  GETCONF,
  hardenExcludedRun,
  makeScratchObjects,
  PinnedRefusal,
  pinGitSpawns,
  pinnedGitEnv,
  rootOwnedProgramRefusal,
  SCRATCH_OBJECTS,
  verifiedCheckouts,
  type ChildProcessModule,
  type GitRun,
} from "../../src/core/protected-plugin.js";
import { runProjectCommand } from "../../src/core/worktree-teardown.js";

const TASK_STATUS = path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs");
const TASK = "001-a.md";
const GIT_ID = ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid"];

let tmp: string;
let home: string;
let savedSpawn: string | undefined;

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "pin289-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  savedSpawn = process.env.MAESTRO_TEST_SPAWN;
  process.env.MAESTRO_TEST_SPAWN = "1";
});
afterAll(() => {
  if (savedSpawn === undefined) delete process.env.MAESTRO_TEST_SPAWN;
  else process.env.MAESTRO_TEST_SPAWN = savedSpawn;
  fs.rmSync(tmp, { recursive: true, force: true });
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...GIT_ID, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const gitOk = (cwd: string, ...args: string[]) => spawnSync("git", args, { cwd, stdio: "ignore" }).status === 0;
const write = (root: string, rel: string, content: string) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};

/** The environment an installed script gets from the host, with the project it acts on. */
const scriptEnv = (root: string) => pinnedEnv(home, { CLAUDE_PROJECT_DIR: root });

interface Built {
  main: string;
  wt: string;
}

/**
 * A main checkout on `main` with task 001 finished on `task-001` (its own worktree) and main moved on. With
 * `conflict`, both sides change `gen/out.txt` (a path `landing.regenerate` owns); otherwise they change different files.
 */
function build(name: string, opts: { conflict: boolean; verify?: string; landing?: Record<string, unknown> }): Built {
  const main = path.join(tmp, name, "main");
  fs.mkdirSync(main, { recursive: true });
  git(main, "init", "-q", "-b", "main");
  // The pinned run drops every caller GIT_* (pinnedEnv's test identity included), so its commits read the identity
  // from the repository, as a real checkout's would. Without one, git on a machine with no name to fall back on
  // (a Docker worker) refuses the bookkeeping commit before the merge starts.
  git(main, "config", "user.name", "qa");
  git(main, "config", "user.email", "qa@example.invalid");
  writeConfig(main, {
    ...defaultish,
    verify_command: opts.verify ?? "true",
    landing: opts.landing ?? {},
  } as typeof defaultish);
  write(main, "app.txt", "one\n");
  write(main, "gen/out.txt", "base\n");
  write(main, "notes.txt", "clean\n");
  write(main, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
  expect(runScript([TASK_STATUS, "sync"], { cwd: main, env: scriptEnv(main) }).status).toBe(0);
  commitAll(main, "init");
  git(main, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");

  const wt = path.join(tmp, name, "wt-001");
  git(main, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  if (opts.conflict) write(wt, "gen/out.txt", "task\n");
  else write(wt, "work.txt", "w\n");
  commitAll(wt, "work");

  if (opts.conflict) write(main, "gen/out.txt", "main\n");
  else write(main, "other.txt", "m\n");
  commitAll(main, "main side");

  const done = runScript([TASK_STATUS, "done", TASK], { cwd: main, env: scriptEnv(main) });
  expect(done.status, done.stdout + done.stderr).toBe(0);
  return { main, wt };
}

/** The pinned host merge, as an excluded entry runs it: `--project <main> merge <task>`. */
function pinnedMerge(main: string): { code: number | null; out: string } {
  const r = runScript([TASK_STATUS, "--project", main, "merge", TASK], { cwd: main, env: scriptEnv(main) });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

describe("pinned host merge with a refused landing.regenerate (289 review)", () => {
  it("ends with no MERGE_HEAD, a clean main checkout, the held user file intact, and the reason printed", () => {
    const { main } = build("regen", {
      conflict: true,
      landing: { regenerate: [{ paths: ["gen/**"], command: "git lfs pull" }] },
    });
    // An untracked file under the regenerate path the user holds (regenerate snapshots such files and puts them
    // back): it must come back byte-identical. A tracked edit would stop the merge before regenerate runs.
    write(main, "gen/local.txt", "user draft\n");
    const headBefore = git(main, "rev-parse", "HEAD");
    const statusBefore = git(main, "status", "--porcelain");

    const r = pinnedMerge(main);

    expect(gitOk(main, "rev-parse", "-q", "--verify", "MERGE_HEAD")).toBe(false);
    expect(git(main, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(git(main, "rev-parse", "HEAD")).toBe(headBefore);
    expect(git(main, "status", "--porcelain")).toBe(statusBefore);
    expect(read(main, "gen/local.txt")).toBe("user draft\n");
    expect(read(main, "gen/out.txt")).toBe("main\n");
    expect(r.out).toContain("Maestro (pinned run): git `lfs`");
    expect(r.out).not.toMatch(/\n\s+at \S+ \(/);
    expect(r.code).not.toBe(0);
  });
});

describe("pinned host merge with a refused verify_command (289 review)", () => {
  it.each(["git lfs fsck", 'git diff --exit-code "$BASE"'])(
    "a refused verify (%s) ends verify-failed, prints the summary, and names the reason in the log",
    (verify) => {
      const { main } = build(`verify-${verify.length}`, { conflict: false, verify });

      const r = pinnedMerge(main);

      // The merge itself landed (the record commit follows it); the verification then failed.
      expect(git(main, "log", "--format=%s", "-5")).toContain("Merge task-001");
      expect(r.out).toContain("verifying the merged result");
      expect(r.out).toMatch(/failing file:/);
      const log = /output \(\d+ lines\) is in (\S+)/.exec(r.out)?.[1];
      expect(log, r.out).toBeTruthy();
      expect(fs.readFileSync(log!, "utf8")).toContain("Maestro (pinned run):");
      expect(r.code).toBe(1);
      expect(r.out).not.toMatch(/\n\s+at \S+ \(/);
    }
  );
});

describe("pinned host merge with a refused worktree teardown (289 review)", () => {
  it("reports the refused teardown and does not crash", () => {
    const { main } = build("teardown", { conflict: false, landing: { worktree_teardown: "git zz" } });

    const r = pinnedMerge(main);

    expect(r.out).toContain("Maestro (pinned run)");
    expect(r.out).not.toMatch(/\n\s+at \S+ \(/);
    expect(r.out).not.toMatch(/PinnedRefusal|TypeError/);
    expect(git(main, "log", "--format=%s", "-5")).toContain("Merge task-001");
  });
});

// ── the wrapper's contract, in-process ───────────────────────────────────────────────────────

const gitRun: GitRun = (args, cwd, env) => {
  const r = spawnSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return r.status === 0 ? r.stdout : null;
};

/** A copy of child_process wrapped by `pinGitSpawns` for a run pinned to `main` (its live env is a fresh object). */
function pinnedCp(main: string): { cp: ChildProcessModule; env: NodeJS.ProcessEnv } {
  const run = hardenExcludedRun(["--project", main], { ...process.env }, main, gitRun);
  if (!run.pinned || run.refused !== undefined) throw new Error(`the run did not pin: ${JSON.stringify(run)}`);
  const cp = { ...childProcess } as unknown as ChildProcessModule;
  pinGitSpawns(cp, { checkouts: run.checkouts, env: run.env }, () => main, {});
  return { cp, env: run.env };
}

const pairsOf = (env: NodeJS.ProcessEnv): [string, string][] => {
  const n = Number(env.GIT_CONFIG_COUNT) || 0;
  const out: [string, string][] = [];
  for (let i = 0; i < n; i++) out.push([env[`GIT_CONFIG_KEY_${i}`] ?? "", env[`GIT_CONFIG_VALUE_${i}`] ?? ""]);
  return out;
};

/** One plain repository for the contract cases, built on first use (each case may run alone). */
function contractMain(): string {
  const main = path.join(tmp, "contract", "main");
  if (!fs.existsSync(path.join(main, ".git"))) {
    fs.mkdirSync(main, { recursive: true });
    git(main, "init", "-q", "-b", "main");
    write(main, "a.txt", "a\n");
    commitAll(main, "first");
  }
  return main;
}

describe("a refused spawnSync returns a failed result, never throws (289 review)", () => {
  let main = "";
  beforeEach(() => {
    main = contractMain();
  });

  it("no encoding: status 1, error is the PinnedRefusal, stdout and stderr are Buffers carrying the reason", () => {
    const { cp } = pinnedCp(main);
    const r = cp.spawnSync("git", ["lfs", "fsck"], { cwd: main }) as unknown as {
      status: number;
      error: unknown;
      stdout: unknown;
      stderr: unknown;
    };
    expect(r.status).toBe(1);
    expect(r.error).toBeInstanceOf(PinnedRefusal);
    expect(Buffer.isBuffer(r.stdout)).toBe(true);
    expect(Buffer.isBuffer(r.stderr)).toBe(true);
    expect((r.stderr as Buffer).toString()).toMatch(/^Maestro \(pinned run\): git `lfs`/);
  });

  it("encoding utf8: the stdout and stderr are strings carrying the reason", () => {
    const { cp } = pinnedCp(main);
    const r = cp.spawnSync("git", ["lfs", "fsck"], { cwd: main, encoding: "utf8" }) as unknown as {
      status: number;
      stderr: unknown;
      stdout: unknown;
    };
    expect(r.status).toBe(1);
    expect(typeof r.stderr).toBe("string");
    expect(typeof r.stdout).toBe("string");
    expect(r.stderr as string).toMatch(/Maestro \(pinned run\): git `lfs`/);
  });

  it("stdio inherit: a refused call still returns a failed result without writing to the caller", () => {
    const { cp } = pinnedCp(main);
    const r = cp.spawnSync("git", ["lfs", "fsck"], { cwd: main, stdio: "inherit" }) as unknown as {
      status: number;
      error: unknown;
    };
    expect(r.status).toBe(1);
    expect(r.error).toBeInstanceOf(PinnedRefusal);
  });

  it("stdio inherit: an allowed call still runs and returns status 0 with no error", () => {
    const { cp } = pinnedCp(main);
    const r = cp.spawnSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: main,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
    }) as unknown as { status: number; error: unknown; stdout: string };
    expect(r.status).toBe(0);
    expect(r.error).toBeUndefined();
    expect(fs.realpathSync(r.stdout.trim())).toBe(fs.realpathSync(main));
  });

  it("execSync and execFileSync still throw a PinnedRefusal", () => {
    const { cp } = pinnedCp(main);
    expect(() => cp.execSync("git lfs fsck", { cwd: main })).toThrow(PinnedRefusal);
    expect(() => cp.execFileSync("git", ["lfs", "fsck"], { cwd: main })).toThrow(/^Maestro \(pinned run\): /);
  });

  it("runProjectCommand over a pinned spawnSync reports ok:false with the reason, never a throw", () => {
    const { cp } = pinnedCp(main);
    const res = runProjectCommand(cp.spawnSync as unknown as typeof spawnSync, "git zz", main);
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).toContain("Maestro (pinned run)");
  });

  it("exec: the callback gets err.code 1 and the reason on stderr", async () => {
    const { cp } = pinnedCp(main);
    await new Promise<void>((resolve, reject) => {
      cp.exec("git lfs fsck", { cwd: main }, (err: unknown, _o: unknown, stderr: unknown) => {
        try {
          expect((err as { code?: number }).code).toBe(1);
          expect(String(stderr)).toMatch(/Maestro \(pinned run\): git `lfs`/);
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
  });

  it("execFile: the callback gets err.code 1 and the reason on stderr", async () => {
    const { cp } = pinnedCp(main);
    await new Promise<void>((resolve, reject) => {
      cp.execFile("git", ["lfs", "fsck"], { cwd: main }, (err: unknown, _o: unknown, stderr: unknown) => {
        try {
          expect((err as { code?: number }).code).toBe(1);
          expect(String(stderr)).toMatch(/Maestro \(pinned run\): git `lfs`/);
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
  });

  it("spawn: the child emits 'exit' 1 with the reason on its stderr, and no 'error' event", async () => {
    const { cp } = pinnedCp(main);
    await new Promise<void>((resolve, reject) => {
      const child = cp.spawn("git", ["lfs", "fsck"], { cwd: main }) as unknown as {
        stderr: NodeJS.ReadableStream;
        on(ev: string, fn: (...a: unknown[]) => void): unknown;
      };
      let errText = "";
      child.stderr.on("data", (d: unknown) => (errText += String(d)));
      child.on("error", (e) => reject(e));
      child.on("exit", (code) => {
        try {
          expect(code).toBe(1);
          expect(errText).toMatch(/Maestro \(pinned run\): git `lfs`/);
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
  });
});

describe("the pinned run pins interactive.diffFilter (289 review)", () => {
  it("run.env holds interactive.diffFilter set to an empty program", () => {
    const { env } = pinnedCp(contractMain());
    expect(pairsOf(env)).toContainEqual(["interactive.diffFilter", ""]);
  });
});

// 289 (scratch objects, the 212 merge preview): a pinned run's object writes go to the scratch folder the spawn
// option names, never to main's objects. Real git under the temp folder; every object is a fresh blob, so the
// count of main's loose objects moves exactly when git writes one into main.
const realTmp = fs.realpathSync(os.tmpdir());
const objectCount = (root: string) => git(root, "count-objects", "-v");
const freshBlob = () => `probe-${Math.random()}\n`;
const blobPath = (folder: string, id: string) => path.join(folder, id.slice(0, 2), id.slice(2));
const sandboxFolders: string[] = [];
function tempFolder(name: string): string {
  const d = fs.mkdtempSync(path.join(realTmp, `${name}-`));
  sandboxFolders.push(d);
  return d;
}
// 289 round 6 review: a folder under the sandbox's own temp root, /tmp/claude-<uid>, which the code always counts as
// session-writable whatever TMPDIR says. tempFolder() is under os.tmpdir(): inside the sandbox that is the same root,
// but on a host it is the per-user T folder, which is not session-writable when TMPDIR names another folder. A
// probe that claims "the session's own temp root is refused" must build its candidate there, not with tempFolder().
function sessionRootFolder(name: string): string | null {
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  if (uid === null) return null;
  const root = path.join("/tmp", `claude-${uid}`);
  try {
    fs.mkdirSync(root, { recursive: true });
    const d = fs.mkdtempSync(path.join(fs.realpathSync(root), `${name}-`));
    sandboxFolders.push(d);
    return d;
  } catch {
    return null;
  }
}
afterAll(() => {
  for (const d of sandboxFolders.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
// 289 review: a scratch folder git may use is made where no sandboxed session can write (macOS's per-user temp
// folder, XDG_RUNTIME_DIR), never in TMPDIR. Null where none qualifies (inside the sandbox): the positive tests
// then skip, and the refusal tests below still run.
function safeScratch(main: string): string | null {
  const darwin = darwinScratchParents((file, args) => {
    try {
      return execFileSync(file, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return null;
    }
  });
  const made = makeScratchObjects(verifiedCheckouts(main) ?? [], process.env, darwin);
  if (made.dir) sandboxFolders.push(made.dir);
  return made.dir ?? null;
}

describe("pinnedGitEnv: a caller's object folders are dropped, a scratch folder is named (289)", () => {
  let main = "";
  beforeEach(() => {
    main = contractMain();
  });
  const checkouts = () => verifiedCheckouts(main)!;

  it("a caller's GIT_OBJECT_DIRECTORY and GIT_ALTERNATE_OBJECT_DIRECTORIES are dropped with no scratch folder", () => {
    const env = pinnedGitEnv(
      checkouts(),
      main,
      { GIT_OBJECT_DIRECTORY: "/evil/objects", GIT_ALTERNATE_OBJECT_DIRECTORIES: "/evil/alt", PATH: "/usr/bin" },
      {}
    );
    expect(env).not.toHaveProperty("GIT_OBJECT_DIRECTORY");
    expect(env).not.toHaveProperty("GIT_ALTERNATE_OBJECT_DIRECTORIES");
    expect(env.GIT_DIR).toBe(checkouts()[0]!.gitDir);
    expect(env.PATH).toBe("/usr/bin");
  });

  it("with a scratch folder: GIT_OBJECT_DIRECTORY is that folder and the alternate is main's objects folder", (ctx) => {
    const scratch = safeScratch(main);
    if (!scratch) return ctx.skip();
    const env = pinnedGitEnv(
      checkouts(),
      main,
      { GIT_OBJECT_DIRECTORY: "/evil/objects", GIT_ALTERNATE_OBJECT_DIRECTORIES: "/evil/alt" },
      {},
      undefined,
      scratch
    );
    expect(env.GIT_OBJECT_DIRECTORY).toBe(scratch);
    expect(env.GIT_ALTERNATE_OBJECT_DIRECTORIES).toBe(path.join(checkouts()[0]!.gitDir, "objects"));
  });

  it("a scratch folder inside a checkout is refused (a checkout that is the temp folder itself, so the folder can sit in it)", () => {
    const synthetic = [{ root: realTmp, gitDir: path.join(realTmp, ".git") }];
    const scratch = tempFolder("inside289");
    expect(() => pinnedGitEnv(synthetic, realTmp, {}, {}, undefined, scratch)).toThrow(
      /as its object folder: it is inside the checkout/
    );
  });
});

describe("pinGitSpawns: SCRATCH_OBJECTS is a scratch folder or the call is refused (289)", () => {
  let main = "";
  beforeEach(() => {
    main = contractMain();
  });

  it("control: a scratch folder makeScratchObjects made takes the object; main's count does not move", (ctx) => {
    const scratch = safeScratch(main);
    if (!scratch) return ctx.skip();
    const { cp } = pinnedCp(main);
    const before = objectCount(main);
    const r = cp.spawnSync("git", ["hash-object", "-w", "--stdin"], {
      cwd: main,
      input: freshBlob(),
      encoding: "utf8",
      [SCRATCH_OBJECTS]: scratch,
    }) as unknown as { status: number; stdout: string };
    expect(r.status).toBe(0);
    expect(fs.existsSync(blobPath(scratch, r.stdout.trim()))).toBe(true);
    expect(objectCount(main)).toBe(before);
  });

  it("negative control: the same pinned write with no scratch option lands in main (the 212 regression shape)", () => {
    const { cp } = pinnedCp(main);
    const before = objectCount(main);
    const r = cp.spawnSync("git", ["hash-object", "-w", "--stdin"], {
      cwd: main,
      input: freshBlob(),
      encoding: "utf8",
    }) as unknown as { status: number; stdout: string };
    expect(r.status).toBe(0);
    expect(fs.existsSync(blobPath(path.join(main, ".git", "objects"), r.stdout.trim()))).toBe(true);
    expect(objectCount(main)).not.toBe(before);
  });

  const refusals: [string, () => string][] = [
    ["main's .git/objects", () => path.join(main, ".git", "objects")],
    [
      "a link to main's .git/objects",
      () => {
        const link = path.join(realTmp, `link289-${Math.random().toString(36).slice(2)}`);
        fs.symlinkSync(path.join(main, ".git", "objects"), link);
        sandboxFolders.push(link);
        return link;
      },
    ],
    ["a relative path", () => "scratch289-relative"],
    [
      "a regular file in the temp folder",
      () => {
        const file = path.join(realTmp, `file289-${Math.random().toString(36).slice(2)}`);
        fs.writeFileSync(file, "not a folder\n");
        sandboxFolders.push(file);
        return file;
      },
    ],
    [
      "a link to a temp folder",
      () => {
        const target = tempFolder("linktarget289");
        const link = path.join(realTmp, `link289-${Math.random().toString(36).slice(2)}`);
        fs.symlinkSync(target, link);
        sandboxFolders.push(link);
        return link;
      },
    ],
    ["a nested temp folder (below the temp folder, not in it)", () => fs.mkdtempSync(path.join(tmp, "nested-"))],
    // The 289 review's race: TMPDIR is session-writable, so a folder made straight in it is refused too.
    ["a fresh mode-0700 folder made directly in TMPDIR", () => tempFolder("scratch289")],
    ["a missing folder", () => path.join(realTmp, `missing289-${Math.random().toString(36).slice(2)}`)],
    [
      "a folder inside a checkout",
      () => {
        const inside = path.join(main, "scratch-inside");
        fs.mkdirSync(inside, { recursive: true });
        return inside;
      },
    ],
  ];

  it.each(refusals)(
    "%s: the call is a failed spawnSync (status 1, PinnedRefusal) and main's count does not move",
    (_label, target) => {
      const { cp } = pinnedCp(main);
      const folder = target();
      const before = objectCount(main);
      const r = cp.spawnSync("git", ["hash-object", "-w", "--stdin"], {
        cwd: main,
        input: freshBlob(),
        encoding: "utf8",
        [SCRATCH_OBJECTS]: folder,
      }) as unknown as { status: number; error: unknown; stderr: string };
      expect(r.status).toBe(1);
      expect(r.error).toBeInstanceOf(PinnedRefusal);
      expect(r.stderr).toMatch(/is not run with .* as its object folder/);
      expect(objectCount(main)).toBe(before);
    }
  );

  it("a refused scratch folder makes execFileSync throw a PinnedRefusal, not return", () => {
    const { cp } = pinnedCp(main);
    const before = objectCount(main);
    expect(() =>
      cp.execFileSync("git", ["hash-object", "-w", "--stdin"], {
        cwd: main,
        input: freshBlob(),
        encoding: "utf8",
        [SCRATCH_OBJECTS]: path.join(realTmp, `missing289-${Math.random().toString(36).slice(2)}`),
      })
    ).toThrow(PinnedRefusal);
    expect(objectCount(main)).toBe(before);
  });
});

describe("same-class probes: a caller cannot reach the object folder of a pinned run (289)", () => {
  let main = "";
  beforeEach(() => {
    main = contractMain();
  });

  it("a caller's env GIT_OBJECT_DIRECTORY is dropped: the object lands in main, the caller's folder stays empty", () => {
    const { cp } = pinnedCp(main);
    const evil = tempFolder("evil289");
    const before = objectCount(main);
    const r = cp.spawnSync("git", ["hash-object", "-w", "--stdin"], {
      cwd: main,
      input: freshBlob(),
      encoding: "utf8",
      env: { ...process.env, GIT_OBJECT_DIRECTORY: evil, GIT_ALTERNATE_OBJECT_DIRECTORIES: evil },
    }) as unknown as { status: number };
    expect(r.status).toBe(0);
    expect(fs.readdirSync(evil)).toEqual([]);
    expect(objectCount(main)).not.toBe(before);
  });

  it("an argv `env GIT_OBJECT_DIRECTORY=... git` spawn is refused, not run", () => {
    const { cp } = pinnedCp(main);
    const evil = tempFolder("evil289");
    const r = cp.spawnSync("env", [`GIT_OBJECT_DIRECTORY=${evil}`, "git", "hash-object", "-w", "--stdin"], {
      cwd: main,
      input: freshBlob(),
      encoding: "utf8",
    }) as unknown as { status: number };
    expect(r.status).toBe(1);
    expect(fs.readdirSync(evil)).toEqual([]);
  });

  // A shell string with a variable assignment in it is refused outright (observed: execSync throws a
  // PinnedRefusal), so the assignment never reaches git. The evil folder stays empty.
  it("a shell string with an inline GIT_OBJECT_DIRECTORY= assignment is refused, and the folder stays empty", () => {
    const { cp } = pinnedCp(main);
    const evil = tempFolder("evil289");
    expect(() =>
      cp.execSync(`GIT_OBJECT_DIRECTORY=${evil} git hash-object -w --stdin`, {
        cwd: main,
        input: freshBlob(),
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"],
      })
    ).toThrow(/a shell command with a variable assignment is not run in a pinned run/);
    expect(fs.readdirSync(evil)).toEqual([]);
  });
});

// 289 QA: the candidate parents of a pinned merge preview's scratch folder (`makeScratchObjects`). Refusals that
// need only a mode or a link run here. A "safe" parent cannot exist inside the sandbox (every folder this test can
// create is a session-writable root), so no case here asserts that a parent is accepted; that is the `!` run.
describe("makeScratchObjects: candidate parents and same-class probes (289 QA)", () => {
  let repo = "";
  beforeEach(() => {
    repo = path.join(tmp, `qa289-${Math.random().toString(36).slice(2)}`, "main");
    fs.mkdirSync(repo, { recursive: true });
    git(repo, "init", "-q", "-b", "main");
    write(repo, "a.txt", "a\n");
    commitAll(repo, "first");
  });
  const checkouts = () => verifiedCheckouts(repo) ?? [];
  // The env of a host (unsandboxed) run: no SANDBOX_RUNTIME, so a missing user settings file is `absent` and
  // the roots are computed. Inside the sandbox the same call refuses everything ("hides a user settings file"),
  // which would hide the rule under test. The test HOME keeps the real settings out of it.
  const hostEnv = (extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv => {
    const e: NodeJS.ProcessEnv = { ...process.env, HOME: home, ...extra };
    delete e.SANDBOX_RUNTIME;
    return e;
  };

  it("a parent named in a settings allowWrite is refused", () => {
    const parent = tempFolder("qa289-allow");
    write(repo, ".claude/settings.json", JSON.stringify({ sandbox: { filesystem: { allowWrite: [parent] } } }));
    const r = makeScratchObjects(checkouts(), hostEnv(), parent);
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/which a sandboxed session can write/);
    expect(fs.readdirSync(parent)).toEqual([]);
  });

  it("a 0755 scratch folder is refused by a pinned run (its mode is checked before its place)", () => {
    const dir = tempFolder("qa289-755");
    fs.chmodSync(dir, 0o755);
    expect(() => pinnedGitEnv(checkouts(), repo, {}, {}, undefined, dir)).toThrow(
      /as its object folder: its mode is not 0700/
    );
  });

  it.each([0o770, 0o707, 0o775])("a candidate parent with mode %o (group or other writable) is skipped", (mode) => {
    const parent = tempFolder("qa289-writable");
    fs.chmodSync(parent, mode);
    const r = makeScratchObjects(checkouts(), hostEnv(), parent);
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/is not a folder only this user can write/);
    expect(fs.readdirSync(parent)).toEqual([]);
  });

  it("a link as the candidate parent is skipped (not followed to its target)", () => {
    const target = tempFolder("qa289-linktarget");
    const link = path.join(tmp, `qa289-link-${Math.random().toString(36).slice(2)}`);
    fs.symlinkSync(target, link);
    const r = makeScratchObjects(checkouts(), hostEnv(), link);
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/is not a folder only this user can write/);
    expect(fs.readdirSync(target)).toEqual([]);
  });

  it("with no candidate the result is refused", (ctx) => {
    if (fs.existsSync(`/run/user/${process.getuid?.()}`)) return ctx.skip();
    const r = makeScratchObjects(checkouts(), hostEnv({ XDG_RUNTIME_DIR: undefined }), null);
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/no folder outside the sandbox's writable folders was found/);
  });

  it("probe: XDG_RUNTIME_DIR naming a 0700 folder the session owns under TMPDIR is refused, and nothing is made in it", () => {
    const xdg = tempFolder("qa289-xdg");
    const r = makeScratchObjects(checkouts(), hostEnv({ XDG_RUNTIME_DIR: xdg }), null);
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/it is inside/);
    expect(fs.readdirSync(xdg)).toEqual([]);
  });

  it("probe: a session env that names another TMPDIR does not make the sandbox's own temp folder safe", (ctx) => {
    // The candidate is under /tmp/claude-<uid>, which is always a session-writable root. If that folder cannot be made,
    // the probe has nothing to test and skips with the reason.
    const darwin = sessionRootFolder("qa289-darwin");
    if (!darwin) return ctx.skip();
    const r = makeScratchObjects(checkouts(), hostEnv({ TMPDIR: "/elsewhere-qa289" }), darwin);
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/it is inside \/(private\/)?tmp\/claude-/);
    expect(fs.readdirSync(darwin)).toEqual([]);
  });

  it("probe: a darwin temp folder that is also TMPDIR is refused (the folder a host session writes)", () => {
    const darwin = tempFolder("qa289-same");
    const r = makeScratchObjects(checkouts(), hostEnv({ TMPDIR: darwin }), darwin);
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/it is inside/);
  });

  // 289 round 6: a link is never followed as a candidate, nor a candidate below one the user placed.
  it("round 6: XDG_RUNTIME_DIR set to a link is skipped, and the link's target stays empty", () => {
    const target = tempFolder("qa289-xdg-target");
    const link = path.join(tmp, `qa289-xdglink-${Math.random().toString(36).slice(2)}`);
    fs.symlinkSync(target, link);
    const r = makeScratchObjects(checkouts(), hostEnv({ XDG_RUNTIME_DIR: link }), null);
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/is a link\)/);
    expect(fs.readdirSync(target)).toEqual([]);
  });

  it.each(["darwin", "XDG_RUNTIME_DIR"] as const)(
    "round 6: a candidate `<user link>/sub` from %s is skipped as a link the user placed",
    (source) => {
      const target = tempFolder("qa289-sublink-target");
      const sub = path.join(target, "sub");
      fs.mkdirSync(sub, { mode: 0o700 });
      const link = path.join(tmp, `qa289-sl-${Math.random().toString(36).slice(2)}`);
      fs.symlinkSync(target, link);
      const candidate = path.join(link, "sub");
      const r =
        source === "darwin"
          ? makeScratchObjects(checkouts(), hostEnv(), candidate)
          : makeScratchObjects(checkouts(), hostEnv({ XDG_RUNTIME_DIR: candidate }), null);
      expect(r.dir).toBeUndefined();
      expect(r.refused).toMatch(/a link that root alone did not place/);
      expect(fs.readdirSync(sub)).toEqual([]);
    }
  );

  // Same class: a link in the middle of the path to a user-owned folder whose own folder is 0700, and a parent that
  // is 0755 (group and other cannot write it) above a 0700 candidate. The link is refused before any mode is read.
  it("probe: a link in the middle of the path to a user-owned 0755 folder with a 0700 child is refused", () => {
    const target = tempFolder("qa289-mid-target");
    fs.chmodSync(target, 0o755);
    const child = path.join(target, "child");
    fs.mkdirSync(child, { mode: 0o700 });
    const link = path.join(tmp, `qa289-mid-${Math.random().toString(36).slice(2)}`);
    fs.symlinkSync(target, link);
    const r = makeScratchObjects(checkouts(), hostEnv(), path.join(link, "child"));
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/a link that root alone did not place/);
    expect(fs.readdirSync(child)).toEqual([]);
  });

  it("probe: a user-owned 0755 candidate parent under /tmp/claude-<uid> is refused by its place, not by its mode; nothing is made in it", (ctx) => {
    const parent = sessionRootFolder("qa289-755parent");
    if (!parent) return ctx.skip();
    fs.chmodSync(parent, 0o755);
    const r = makeScratchObjects(checkouts(), hostEnv(), parent);
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/it is inside \/(private\/)?tmp\/claude-/);
    expect(r.refused).not.toMatch(/only this user can write/);
    expect(fs.readdirSync(parent)).toEqual([]);
  });

  // Same class: DARWIN_USER_CACHE_DIR (or TEMP) in the session's env is never a candidate. The cache folder comes
  // only from getconf, through darwinScratchParents (`darwin`), so an env value is not read at all.
  it("probe: DARWIN_USER_CACHE_DIR in the env names no candidate: a folder it names is left empty", () => {
    const target = tempFolder("qa289-envcache");
    const r = makeScratchObjects(
      checkouts(),
      hostEnv({ DARWIN_USER_CACHE_DIR: target, DARWIN_USER_TEMP_DIR: target, XDG_RUNTIME_DIR: undefined }),
      null
    );
    expect(r.dir).toBeUndefined();
    expect(r.refused).toMatch(/no folder outside the sandbox's writable folders was found/);
    expect(fs.readdirSync(target)).toEqual([]);
  });
});

// 289 round 6: the program that names the per-user folders, and what decides that it is root's.
describe("rootOwnedProgramRefusal: only a root-owned program, in a root-owned folder, is trusted (289 round 6)", () => {
  it("a user-owned regular file is refused", () => {
    const file = path.join(tmp, `qa289-prog-${Math.random().toString(36).slice(2)}`);
    fs.writeFileSync(file, "#!/bin/sh\n", { mode: 0o755 });
    expect(rootOwnedProgramRefusal(file)).toMatch(/is not a regular file only root can write/);
  });

  it("a user-owned file with mode 0775 (group writable) is refused", () => {
    const file = path.join(tmp, `qa289-prog775-${Math.random().toString(36).slice(2)}`);
    fs.writeFileSync(file, "x\n");
    fs.chmodSync(file, 0o775);
    expect(rootOwnedProgramRefusal(file)).toMatch(/is not a regular file only root can write/);
  });

  it("a link to a program (even root's) is refused: the link itself is not a regular file", () => {
    const link = path.join(tmp, `qa289-proglink-${Math.random().toString(36).slice(2)}`);
    fs.symlinkSync(GETCONF, link);
    expect(rootOwnedProgramRefusal(link)).toMatch(/is not a regular file only root can write/);
  });

  it("a missing file is refused as unreadable", () => {
    expect(rootOwnedProgramRefusal(path.join(tmp, "qa289-missing-prog"))).toMatch(/cannot be read/);
  });

  it("the real GETCONF is accepted on macOS (root-owned, no group or other write, in a root-owned folder)", (ctx) => {
    if (process.platform !== "darwin") return ctx.skip();
    expect(rootOwnedProgramRefusal(GETCONF)).toBeNull();
  });
});

describe("darwinScratchParents: only the absolute root-owned getconf, in the stated order (289 round 6)", () => {
  it("asks GETCONF for DARWIN_USER_TEMP_DIR then DARWIN_USER_CACHE_DIR, and nothing else; relative answers are dropped", (ctx) => {
    if (process.platform !== "darwin" || rootOwnedProgramRefusal(GETCONF)) return ctx.skip();
    const calls: [string, string[]][] = [];
    const answers: Record<string, string> = {
      DARWIN_USER_TEMP_DIR: "/var/folders/qa/T/\n",
      DARWIN_USER_CACHE_DIR: "relative/C\n",
    };
    const parents = darwinScratchParents((file, args) => {
      calls.push([file, args]);
      return answers[args[0]!] ?? null;
    });
    expect(calls).toEqual([
      [GETCONF, ["DARWIN_USER_TEMP_DIR"]],
      [GETCONF, ["DARWIN_USER_CACHE_DIR"]],
    ]);
    expect(parents).toEqual(["/var/folders/qa/T/"]);
  });

  it("the real run: a getconf planted first on PATH never runs, and the answer is the root-owned one's", (ctx) => {
    if (process.platform !== "darwin" || rootOwnedProgramRefusal(GETCONF)) return ctx.skip();
    const bin = fs.mkdtempSync(path.join(tmp, "qa289-pathbin-"));
    const marker = path.join(bin, "ran");
    fs.writeFileSync(path.join(bin, "getconf"), `#!/bin/sh\necho ran > "${marker}"\necho /planted\n`, { mode: 0o755 });
    const savedPath = process.env.PATH;
    process.env.PATH = `${bin}:${savedPath ?? ""}`;
    const files: string[] = [];
    try {
      const parents = darwinScratchParents((file, args) => {
        files.push(file);
        return execFileSync(file, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      });
      expect(files).toEqual([GETCONF, GETCONF]);
      expect(parents).not.toContain("/planted");
      expect(fs.existsSync(marker)).toBe(false);
    } finally {
      process.env.PATH = savedPath;
    }
  });

  it("off darwin it runs no program and returns []", () => {
    const desc = Object.getOwnPropertyDescriptor(process, "platform")!;
    const calls: string[] = [];
    Object.defineProperty(process, "platform", { value: "linux" });
    try {
      expect(darwinScratchParents((file) => (calls.push(file), "/x/y"))).toEqual([]);
    } finally {
      Object.defineProperty(process, "platform", desc);
    }
    expect(calls).toEqual([]);
  });

  it("the cache folder comes only from getconf: a DARWIN_USER_CACHE_DIR in process.env is not read", () => {
    const saved = process.env.DARWIN_USER_CACHE_DIR;
    process.env.DARWIN_USER_CACHE_DIR = "/evil289/C";
    try {
      const parents = darwinScratchParents(() => "/real/C\n");
      expect(parents).not.toContain("/evil289/C");
      expect(parents.every((p) => p === "/real/C")).toBe(true);
    } finally {
      if (saved === undefined) delete process.env.DARWIN_USER_CACHE_DIR;
      else process.env.DARWIN_USER_CACHE_DIR = saved;
    }
  });
});
