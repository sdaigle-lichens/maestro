// `281`: the container's git environment, and the FIRST LAUNCH through the REAL installed launcher. The agent's
// container gets .git/worktrees read-only with only its own entry writable, so the launcher must make the worktree
// in an agent-free prepare step before the agent starts. Docker is a stub on PATH that records its argv; a prepare
// run creates the worktree only when MAKE_WT is set. Pinned like worker-base-commit-189.test.ts: HOME at a temp
// dir, the child environment built explicitly.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import {
  CONTAINER_GIT_CONFIG,
  WORKER_MODULES_TASK_FILE,
  containerGitConfigArgs,
  workerModulesDir,
  workerInstallArgs,
  workerPrepareArgs,
  workerRunArgs,
} from "../../src/core/worker-runtime.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TOKEN = "tok-TEST-ONLY-281-do-not-use";
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
const IDENTITY = ["-c", "user.name=t", "-c", "user.email=t@t"];
const GIT_CONFIG_ARGS = [
  "-e",
  "GIT_CONFIG_COUNT=1",
  "-e",
  "GIT_CONFIG_KEY_0=gc.worktreePruneExpire",
  "-e",
  "GIT_CONFIG_VALUE_0=never",
];

describe("the container's git environment (281)", () => {
  const repo = "/home/u/gits/proj";

  it("sets gc.worktreePruneExpire=never through the GIT_CONFIG_* variables, and nothing else", () => {
    expect(CONTAINER_GIT_CONFIG).toEqual([["gc.worktreePruneExpire", "never"]]);
    expect(containerGitConfigArgs()).toEqual(GIT_CONFIG_ARGS);
  });

  it("the run, prepare and install containers all carry the same block", () => {
    const run = workerRunArgs({
      tag: "img:1",
      name: "w1",
      taskRel: ".claude/maestro-tasks/281-x.md",
      repoRoot: repo,
      mounts: [],
    });
    const prep = workerPrepareArgs({ tag: "img:1", name: "w1", filename: "281-x.md", repoRoot: repo, mounts: [] });
    const inst = workerInstallArgs({
      tag: "img:1",
      name: "w1",
      worktreePath: "/home/u/gits/proj-task-281",
      mounts: [],
      command: ["pnpm", "install"],
    });
    for (const a of [run, prep, inst]) expect(a.join(" ")).toContain(GIT_CONFIG_ARGS.join(" "));
  });

  it("a prepare step with installFollows:false omits MAESTRO_WORKER_INSTALL_FOLLOWS and keeps the git environment", () => {
    const base = { tag: "img:1", name: "w1", filename: "281-x.md", repoRoot: repo, mounts: [] };
    expect(workerPrepareArgs(base).join(" ")).toContain("MAESTRO_WORKER_INSTALL_FOLLOWS=1");
    const last = workerPrepareArgs({ ...base, installFollows: false }).join(" ");
    expect(last).not.toContain("MAESTRO_WORKER_INSTALL_FOLLOWS");
    expect(last).toContain(GIT_CONFIG_ARGS.join(" "));
  });

  it("host-side task scripts set no container git config (host workers unchanged)", () => {
    const src = fs.readFileSync(path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs"), "utf8");
    // The container's gc setting never appears on the host. The git-only hardening of a Docker worker's merge (288)
    // sets GIT_CONFIG_* on purpose, but only inside hardenGitForUntrustedMerge, which no host merge calls.
    expect(src).not.toContain("worktreePruneExpire");
    const start = src.indexOf("function hardenGitForUntrustedMerge()");
    expect(start).toBeGreaterThan(-1);
    const end = src.indexOf("\n}\n", start) + 3;
    expect(src.slice(0, start) + src.slice(end)).not.toMatch(/GIT_CONFIG_/);
  });
});

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;

// Stub docker: records each call. A prepare run (`--name ...-prepare`) creates the task worktree when MAKE_WT is set.
const DOCKER_STUB = [
  `{ echo CALL; for a in "$@"; do printf '%s\\n' "$a"; done; } >> "$DOCKER_LOG"`,
  `case "$1" in`,
  `  --version) exit 0 ;;`,
  `  image)`,
  `    if [ "$2" = "ls" ]; then exit 0; fi`,
  `    if [ "$2" = "inspect" ] && [ "$3" = "--format" ]; then exit 0; fi`,
  `    if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;`,
  `  build) exit 0 ;;`,
  `  run)`,
  `    case "$*" in *-prepare*) if [ -n "$MAKE_WT" ]; then git -C "$ROOT" worktree add -q "$MAKE_WT" -b task-189 >/dev/null 2>&1; fi ;; esac`,
  `    exit 0 ;;`,
  `esac`,
  `exit 0`,
].join("\n");

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-281-launch-")));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  dockerLog = path.join(tmp, "docker.log");
  writeStub("claude", `echo "2.1.322 (Claude Code)"`);
  writeStub("docker", DOCKER_STUB);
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

function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: home,
    TMPDIR: tmp,
    CLAUDE_PROJECT_DIR: root,
    DOCKER_LOG: dockerLog,
    ROOT: root,
    ...extra,
  };
}

function launcher(args: string[], extra: Record<string, string> = {}) {
  const res = runScript([path.join(root, LAUNCHER), ...args], { encoding: "utf8", env: childEnv(extra) });
  return { code: res.status ?? -1, out: (res.stdout ?? "") + (res.stderr ?? "") };
}

function dockerCalls(): string[][] {
  if (!fs.existsSync(dockerLog)) return [];
  const calls: string[][] = [];
  for (const line of fs.readFileSync(dockerLog, "utf8").split("\n")) {
    if (line === "CALL") calls.push([]);
    else if (line !== "" && calls.length) calls[calls.length - 1]!.push(line);
  }
  return calls;
}

/** The container starts that are the agent's own run (not a prepare or install step). */
function agentRuns(): string[][] {
  return dockerCalls().filter(
    (c) => c[0] === "run" && c.includes("--init") && !c.some((a) => /-(prepare|install)$/.test(a))
  );
}

async function committedProject(): Promise<void> {
  // Copied over the `git init`ed root `beforeEach` made.
  await fromTemplate("committed", root, async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "report-defaults.sqlite"),
      path.join(path.dirname(root), "project-tags.sqlite"),
      path.join(path.dirname(root), "handoff-defaults.sqlite")
    );
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "189-x.md"), "# task\n");
    fs.writeFileSync(path.join(root, "app.txt"), "v1\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
  });
}

function writeToken(): void {
  const dir = path.join(home, ".config", "maestro");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "worker-token"), `${TOKEN}\n`, { mode: 0o600 });
}

function tagOf(): string {
  writeToken();
  return launcher(["image", "--print-tag"]).out.trim().split("\n").pop() ?? "";
}

describe("the first launch makes the worktree before the agent container starts (281)", () => {
  it("an agent-free prepare makes the worktree; the agent container then gets .git/worktrees read-only with its own entry writable", async () => {
    await committedProject();
    const wt = `${root}-task-189`;
    const tag = tagOf();
    const r = launcher(["run", "--name", "e1-189", ".claude/maestro-tasks/189-x.md"], {
      EXISTING_TAG: tag,
      MAKE_WT: wt,
    });
    expect(r.code, r.out).toBe(0);

    const calls = dockerCalls();
    const prepIdx = calls.findIndex((c) => c[0] === "run" && c.some((a) => a.endsWith("-prepare")));
    const agent = agentRuns();
    expect(prepIdx, "a prepare step ran").toBeGreaterThanOrEqual(0);
    expect(agent, "one agent container started").toHaveLength(1);
    expect(calls.findIndex((c) => c.join(" ") === agent[0]!.join(" "))).toBeGreaterThan(prepIdx);

    const worktrees = path.join(root, ".git", "worktrees");
    const gitdir = /gitdir:\s*(.+)/.exec(fs.readFileSync(path.join(wt, ".git"), "utf8"))![1]!.trim();
    const admin = path.resolve(wt, gitdir);
    expect(path.dirname(admin)).toBe(worktrees);

    expect(calls[prepIdx]).toContain(`${worktrees}:${worktrees}`);
    expect(calls[prepIdx]).not.toContain(`${worktrees}:${worktrees}:ro`);
    expect(agent[0]).toContain(`${worktrees}:${worktrees}:ro`);
    expect(agent[0]).toContain(`${admin}:${admin}`);
    expect(agent[0]).not.toContain(`${worktrees}:${worktrees}`);
    expect(agent[0]!.indexOf(`${admin}:${admin}`)).toBeGreaterThan(agent[0]!.indexOf(`${worktrees}:${worktrees}:ro`));
  });

  it("when no step makes the registration, the worker is not started and nothing writable is mounted", async () => {
    await committedProject();
    const tag = tagOf();
    const r = launcher(["run", "--name", "e1-189", ".claude/maestro-tasks/189-x.md"], { EXISTING_TAG: tag });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("could not create the task worktree");
    expect(agentRuns()).toEqual([]);
  });
});

describe("a worktree whose .git points at a sibling's entry is refused before the agent starts (281, round 3)", () => {
  it("the agent-free prepare cannot fix it: the launcher fails, no agent container starts, the sibling entry is never mounted", async () => {
    await committedProject();
    const wt = `${root}-task-189`;
    const sib = `${root}-task-190`;
    git(root, "worktree", "add", "-q", wt, "-b", "task-189");
    git(root, "worktree", "add", "-q", sib, "-b", "task-190");
    const sibAdmin = path.join(root, ".git", "worktrees", path.basename(sib));
    fs.writeFileSync(path.join(wt, ".git"), `gitdir: ${sibAdmin}\n`);
    const tag = tagOf();
    const r = launcher(["run", "--name", "e1-189", ".claude/maestro-tasks/189-x.md"], { EXISTING_TAG: tag });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("could not create the task worktree");
    expect(agentRuns()).toEqual([]);
    expect(dockerCalls().some((c) => c.includes(`${sibAdmin}:${sibAdmin}`))).toBe(false);
  });
});

describe("the launcher's prepare step marks the worker's modules folder with its task (282)", () => {
  it("a docker worker's node_modules folder names the task it was launched for", async () => {
    await committedProject();
    fs.writeFileSync(path.join(root, "package.json"), "{}\n");
    fs.writeFileSync(path.join(root, "package-lock.json"), "{}\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "pkg");
    const wt = `${root}-task-189`;
    const tag = tagOf();
    const r = launcher(["run", "--name", "e1-189", ".claude/maestro-tasks/189-x.md"], {
      EXISTING_TAG: tag,
      MAKE_WT: wt,
    });
    expect(r.code, r.out).toBe(0);
    const mark = path.join(workerModulesDir(home, root, "e1-189"), WORKER_MODULES_TASK_FILE);
    expect(fs.readFileSync(mark, "utf8").trim()).toBe("189-x.md");
  });
});
