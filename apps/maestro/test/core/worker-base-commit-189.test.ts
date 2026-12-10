// `189` through the REAL installed launcher: maestro-worker-runtime.cjs run, spawned against a temp
// repository with real commits. `docker` and `claude` are stubs on PATH that record their argv; nothing
// real is started. Pinned like worker-runtime-cli.test.ts: HOME at a temp dir, CLAUDE_CODE_SESSION_ID
// deleted, and the child environment built explicitly so no ambient MAESTRO_WORKER_BASE leaks in.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TOKEN = "tok-TEST-ONLY-189-do-not-use";
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
const IDENTITY = ["-c", "user.name=t", "-c", "user.email=t@t"];

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-189-base-")));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  dockerLog = path.join(tmp, "docker.log");
  writeStub("claude", `echo "2.1.322 (Claude Code)"`);
  writeStub(
    "docker",
    [
      `{ echo CALL; for a in "$@"; do printf '%s\\n' "$a"; done; } >> "$DOCKER_LOG"`,
      `case "$1" in`,
      `  --version) exit 0 ;;`,
      `  image)`,
      `    if [ "$2" = "ls" ]; then exit 0; fi`,
      `    if [ "$2" = "inspect" ] && [ "$3" = "--format" ]; then exit 0; fi`,
      `    if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;`,
      `  build) exit 0 ;;`,
      `  run)`,
      `    case "$*" in *-prepare*) N=$(echo "$*" | awk '{print $NF}'); N=\${N%%-*}; git -C "$CLAUDE_PROJECT_DIR" worktree add -q "$CLAUDE_PROJECT_DIR-task-$N" -b "task-$N" >/dev/null 2>&1; exit 0 ;; esac`,
      `    exit 0 ;;`,
      `esac`,
      `exit 0`,
    ].join("\n")
  );
  root = path.join(tmp, "p");
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function writeStub(name: string, body: string): void {
  const p = path.join(bin, name);
  fs.writeFileSync(p, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(p, 0o755);
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", [...IDENTITY, ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Only what the launcher needs; nothing inherited from the developer's environment. */
function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: home,
    TMPDIR: tmp,
    CLAUDE_PROJECT_DIR: root,
    DOCKER_LOG: dockerLog,
    ...extra,
  };
}

function launcher(args: string[], extra: Record<string, string> = {}) {
  const res = spawnSync("node", [path.join(root, LAUNCHER), ...args], { encoding: "utf8", env: childEnv(extra) });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

/** The argv of each docker call the stub recorded. */
function dockerCalls(): string[][] {
  if (!fs.existsSync(dockerLog)) return [];
  const calls: string[][] = [];
  for (const line of fs.readFileSync(dockerLog, "utf8").split("\n")) {
    if (line === "CALL") calls.push([]);
    else if (line !== "" && calls.length) calls[calls.length - 1]!.push(line);
  }
  return calls;
}

/** The argv of the worker container start: the one `docker run` carrying `--init` (the image probe has none). */
function runArgv(): string[] {
  const call = dockerCalls().find((c) => c[0] === "run" && c.includes("--init"));
  expect(call, "a docker run call was recorded").toBeDefined();
  return call!;
}

/** The value the launcher passed as MAESTRO_WORKER_BASE, or undefined when it passed none. */
function baseEnvOf(argv: string[]): string | undefined {
  const hit = argv.find((a) => a.startsWith("MAESTRO_WORKER_BASE="));
  return hit?.slice("MAESTRO_WORKER_BASE=".length);
}

/** Install the runtime, write one task, and commit everything on the current branch. Returns the commit. */
async function committedProject(): Promise<string> {
  writeConfig(root, defaultish);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "report-defaults.sqlite"),
    path.join(tmp, "project-tags.sqlite"),
    path.join(tmp, "handoff-defaults.sqlite")
  );
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "189-x.md"), "# task\n");
  fs.writeFileSync(path.join(root, "app.txt"), `v1 ${Math.random()}\n`);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  return git(root, "rev-parse", "HEAD");
}

function writeToken(): void {
  const dir = path.join(home, ".config", "maestro");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "worker-token"), `${TOKEN}\n`, { mode: 0o600 });
}

/** Run the launcher's `run` for the project's one task; asserts it started the container. */
function startWorker(): string[] {
  writeToken();
  const tag = launcher(["image", "--print-tag"]).stdout.trim();
  const r = launcher(["run", "--name", "e1-189", ".claude/maestro-tasks/189-x.md"], { EXISTING_TAG: tag });
  expect(r.code, r.stderr).toBe(0);
  return runArgv();
}

describe("MAESTRO_WORKER_BASE is the host's default-branch commit at launch (189)", () => {
  it("is the local default branch named by origin/HEAD", async () => {
    const main = await committedProject();
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    git(root, "update-ref", "refs/remotes/origin/main", main);

    expect(baseEnvOf(startWorker())).toBe(main);
  });

  it("prefers the local branch over origin/<name> when both exist", async () => {
    const old = await committedProject();
    git(root, "update-ref", "refs/remotes/origin/main", old);
    fs.writeFileSync(path.join(root, "app.txt"), "newer\n");
    git(root, "commit", "-q", "-am", "newer on main");
    const local = git(root, "rev-parse", "HEAD");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");

    expect(baseEnvOf(startWorker())).toBe(local);
    expect(local).not.toBe(old);
  });

  it("falls back to origin/<name> when the local branch does not exist", async () => {
    // The default branch is `trunk`, present only on the remote, so there is no local `trunk` ref.
    const sha = await committedProject();
    git(root, "branch", "-m", "main", "work");
    git(root, "update-ref", "refs/remotes/origin/trunk", sha);
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk");

    expect(baseEnvOf(startWorker())).toBe(sha);
  });

  it("names a default branch that contains a slash", async () => {
    const sha = await committedProject();
    git(root, "branch", "-m", "main", "release/2026");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/release/2026");

    expect(baseEnvOf(startWorker())).toBe(sha);
  });

  it("is not passed when origin/HEAD is unset, rather than guessing main", async () => {
    await committedProject();
    // No origin/HEAD at all, though a local `main` exists.
    expect(git(root, "rev-parse", "--verify", "--quiet", "refs/heads/main")).not.toBe("");

    const argv = startWorker();

    expect(baseEnvOf(argv)).toBeUndefined();
    expect(argv.some((a) => a.startsWith(`${"MAESTRO_WORKER_BASE"}=`))).toBe(false);
  });
});

describe("the launcher creates the writable git directories on the host first (189)", () => {
  it("creates .git/worktrees and .git/logs in a repository that never had them, and mounts them writable", async () => {
    const sha = await committedProject();
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    // A repository that has never had a worktree has no .git/worktrees; the launcher must not rely on it.
    fs.rmSync(path.join(root, ".git", "worktrees"), { recursive: true, force: true });
    fs.rmSync(path.join(root, ".git", "logs"), { recursive: true, force: true });
    expect(fs.existsSync(path.join(root, ".git", "worktrees"))).toBe(false);

    const argv = startWorker();

    for (const rel of [".git/worktrees", ".git/logs", ".git/objects", ".git/refs"]) {
      expect(fs.statSync(path.join(root, rel)).isDirectory(), rel).toBe(true);
      expect(argv, rel).toContain(`${path.join(root, rel)}:${path.join(root, rel)}`);
    }
    expect(argv).toContain(`${path.join(root, ".git")}:${path.join(root, ".git")}:ro`);
    expect(baseEnvOf(argv)).toBe(sha);
  });

  it("does not mount .git writable, so the host's index and HEAD are not in any writable mount", async () => {
    await committedProject();
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");

    const argv = startWorker();

    const writable = argv.filter((a) => a.includes(`${path.sep}.git`) && !a.endsWith(":ro"));
    for (const a of writable) {
      const target = a.split(":")[1]!;
      expect(
        ["index", "HEAD", "packed-refs", "config", "hooks"].map((f) => path.join(root, ".git", f)),
        a
      ).not.toContain(target);
      expect(target).not.toBe(path.join(root, ".git"));
    }
  });
});
