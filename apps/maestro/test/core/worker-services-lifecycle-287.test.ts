// `287`: the compose services' clean-up through the REAL installed scripts: `prune` and `prune --dry-run --json`
// of the launcher, a name with capitals and dots through start, stop, finish-worker and prune, and finish-worker
// of a Docker worker whose kept worktree has changes. Docker is an `sh` stub on PATH: it logs its argv (the same
// CALL-framed log the launch test reads) and answers by label. Projects named in $DOCKER_PROJECTS are the ones
// docker knows; those named in $DOCKER_RUNNING are running. No real docker runs here.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { addWorker, createEpic } from "../../src/core/epics.js";
import { workerTranscriptDir } from "../../src/core/worker-runtime.js";
import { servicesProjectName } from "../../src/core/worker-services-config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TOKEN = "tok-TEST-ONLY-287-do-not-use";
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
const EPIC = ".claude/scripts/maestro-epic.cjs";
const TASK = ".claude/maestro-tasks/287-x.md";
const SID = "0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b";
const IDENTITY = ["-c", "user.name=t", "-c", "user.email=t@t"];
const MARKER = "MAESTRO_PRUNE_REPORT ";
const BASE = "7b72028a"; // the commit before 287: its scripts are the "as today" reference

// Answers by label: a project is named by the last argument (`label=<key>=<project>`). The compose label key is
// `com.docker.compose.project`, the worker-services label is the other one.
const DOCKER_STUB = [
  `{ echo CALL; for a in "$@"; do printf '%s\\n' "$a"; done; } >> "$DOCKER_LOG"`,
  `[ -n "$DOCKER_DOWN" ] && { echo "Cannot connect to the Docker daemon at unix:///var/run/docker.sock" >&2; exit 1; }`,
  `case "$1" in`,
  `  --version) exit 0 ;;`,
  `  compose)`,
  `    case "$*" in`,
  `      *"version --short"*) echo 2.24.0; exit 0 ;;`,
  `      *" config --format json"*) cat "$COMPOSE_JSON"; exit 0 ;;`,
  `    esac; exit 0 ;;`,
  `  ps|volume|network)`,
  `    last=""; for a; do last=$a; done`,
  `    case "$*" in`,
  `      *"--format"*) if [ "$1" = ps ]; then cat "$DOCKER_PROJECTS"; else cat "$DOCKER_PROJECTS"; fi; exit 0 ;;`,
  `    esac`,
  `    p="\${last##*=}"`,
  `    grep -qxF "$p" "$DOCKER_PROJECTS" 2>/dev/null || exit 0`,
  `    case "$last" in`,
  `      *com.docker.compose.project=*)`,
  `        if [ "$1" = ps ]; then case "$*" in *" -a "*) echo "c_$p" ;; *) if grep -qxF "$p" "$DOCKER_RUNNING" 2>/dev/null; then echo "c_$p"; fi ;; esac`,
  `        elif [ "$1" = volume ]; then echo "v_$p"; else echo "n_$p"; fi ;;`,
  `      *)`,
  `        if grep -qxF "$p" "$DOCKER_RUNNING" 2>/dev/null; then echo "w_$p"; fi ;;`,
  `    esac`,
  `    exit 0 ;;`,
  `  stop) exit 0 ;;`,
  `  rm) exit 0 ;;`,
  `  run)`,
  `    case "$*" in *-prepare*) if [ -n "$MAKE_WT" ]; then git -C "$ROOT" worktree add -q "$MAKE_WT" -b task-287 >/dev/null 2>&1; fi ;; esac`,
  `    exit 0 ;;`,
  `  image)`,
  `    if [ "$2" = "ls" ]; then exit 0; fi`,
  `    if [ "$2" = "inspect" ] && [ "$3" = "--format" ]; then exit 0; fi`,
  `    if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;`,
  `esac`,
  `exit 0`,
].join("\n");

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;
let projectsFile: string;
let runningFile: string;
let composeJson: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-287-life-")));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  dockerLog = path.join(tmp, "docker.log");
  projectsFile = path.join(tmp, "projects.txt");
  runningFile = path.join(tmp, "running.txt");
  composeJson = path.join(tmp, "compose-config.json");
  fs.writeFileSync(
    composeJson,
    JSON.stringify({ services: { db: { image: "postgres:16", networks: { default: null } } } })
  );
  fs.writeFileSync(projectsFile, "");
  fs.writeFileSync(runningFile, "");
  writeStub("claude", `echo "2.1.322 (Claude Code)"`);
  writeStub("docker", DOCKER_STUB);
  root = path.join(tmp, "p");
  fs.mkdirSync(root, { recursive: true });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function writeStub(name: string, body: string): void {
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", [...IDENTITY, ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function env(extra: Record<string, string> = {}): Record<string, string> {
  return {
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: home,
    TMPDIR: tmp,
    CLAUDE_PROJECT_DIR: root,
    DOCKER_LOG: dockerLog,
    DOCKER_PROJECTS: projectsFile,
    DOCKER_RUNNING: runningFile,
    COMPOSE_JSON: composeJson,
    ROOT: root,
    ...extra,
  };
}

function script(file: string, args: string[], extra: Record<string, string> = {}) {
  const res = runScript([path.join(root, file), ...args], { encoding: "utf8", env: env(extra) });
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

function setProjects(...names: string[]): void {
  fs.writeFileSync(projectsFile, names.map((n) => `${n}\n`).join(""));
}

function setRunning(...names: string[]): void {
  fs.writeFileSync(runningFile, names.map((n) => `${n}\n`).join(""));
}

/** An installed, committed project with a compose file; `services` is written to maestro.json when given. */
async function project(services?: string[]): Promise<string> {
  await fromTemplate("committed-287-life", root, async (root) => {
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
    fs.writeFileSync(path.join(root, TASK), "# task\n");
    fs.writeFileSync(path.join(root, "compose.yaml"), "services:\n  db:\n    image: postgres:16\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
  });
  if (services) {
    const cfgFile = path.join(root, ".claude", "maestro.json");
    const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
    fs.writeFileSync(cfgFile, JSON.stringify({ ...cfg, worker_services: services }, null, 2));
  }
  const dir = path.join(home, ".config", "maestro");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "worker-token"), `${TOKEN}\n`, { mode: 0o600 });
  const tag = script(LAUNCHER, ["image", "--print-tag"]).out.trim().split("\n").pop() ?? "";
  return tag;
}

const lastLine = (out: string) => out.trimEnd().split("\n").pop() ?? "";

describe("prune through the launcher (287)", () => {
  it("removes an unrecorded project, keeps a recorded one and a running one, and the JSON line stays last", async () => {
    await project(["db"]);
    createEpic(root, "e1");
    addWorker(root, "e1", "kept-worker");
    const gone = servicesProjectName(root, "gone-worker");
    const kept = servicesProjectName(root, "kept-worker");
    const running = servicesProjectName(root, "running-worker");
    setProjects(gone, kept, running);
    setRunning(running);

    const r = script(LAUNCHER, ["prune", "--json"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(`removed the services of ${gone}`);
    expect(r.out).toContain(`kept the services of ${kept} (its worker is recorded)`);
    expect(r.out).toContain(`kept the services of ${running} (its worker container still runs)`);
    expect(lastLine(r.out).startsWith(MARKER)).toBe(true);
    const calls = dockerCalls();
    expect(calls).toContainEqual(["rm", "-f", "-v", `c_${gone}`]);
    expect(calls.flat()).not.toContain(`c_${kept}`);
  });

  it("--dry-run --json only lists, removes nothing, and still ends with the JSON line", async () => {
    await project(["db"]);
    const gone = servicesProjectName(root, "gone-worker");
    setProjects(gone);

    const r = script(LAUNCHER, ["prune", "--dry-run", "--json"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(`would remove the services of ${gone} (no recorded worker)`);
    expect(dockerCalls().some((c) => c[0] === "rm" || c[0] === "stop")).toBe(false);
    expect(lastLine(r.out).startsWith(MARKER)).toBe(true);
  });

  it("with no service project of this checkout, prune prints no services line at all", async () => {
    await project();
    setProjects(servicesProjectName("/work/other", "x"));
    const r = script(LAUNCHER, ["prune", "--json"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toMatch(/service/);
    expect(lastLine(r.out).startsWith(MARKER)).toBe(true);
  });
});

describe("a name with capitals and dots is the same project everywhere (287)", () => {
  it("start, stop, finish-worker and prune all find the same normalised project", async () => {
    const tag = await project(["db"]);
    createEpic(root, "e1");
    addWorker(root, "e1", "Task.W1", TASK, undefined, { runtime: "docker", manager_approval: false });
    const p = servicesProjectName(root, "Task.W1");
    expect(p).toMatch(/^[a-z0-9_-]+$/);
    setProjects(p);
    setRunning(p);
    const run = script(LAUNCHER, ["run", "--name", "Task.W1", TASK], {
      EXISTING_TAG: tag,
      MAKE_WT: `${root}-task-287`,
    });
    expect(run.code, run.out).toBe(0);
    const compose = dockerCalls().filter((c) => c[0] === "compose" && c.includes("up"))[0]!;
    expect(compose[compose.indexOf("-p") + 1]).toBe(p);
    expect(dockerCalls()).toContainEqual(["stop", `c_${p}`]);

    const fin = script(EPIC, ["finish-worker", "e1", "Task.W1"]);
    expect(fin.code, fin.out).toBe(0);
    expect(fin.out).toContain(`removed the services of ${p}`);

    setProjects(p);
    setRunning("");
    const dry = script(LAUNCHER, ["prune", "--dry-run"]);
    expect(dry.out).toContain(`would remove the services of ${p} (no recorded worker)`);
  });
});

describe("finish-worker of a Docker worker whose kept worktree has changes (287)", () => {
  it("removes the services and their volumes, names the refused worktree, and keeps the changes", async () => {
    await project(["db"]);
    git(root, "branch", "task-287");
    const wt = path.join(path.dirname(root), "wt-287");
    git(root, "worktree", "add", "-q", wt, "task-287");
    fs.writeFileSync(path.join(wt, "dirty.txt"), "unfinished work\n");

    createEpic(root, "e1");
    addWorker(root, "e1", "Task.W2", TASK, undefined, { runtime: "docker", manager_approval: false });
    const p = servicesProjectName(root, "Task.W2");
    setProjects(p);

    const fin = script(EPIC, ["finish-worker", "e1", "Task.W2"]);
    expect(fin.code, fin.out).toBe(0);
    expect(fin.out).toContain(`removed the services of ${p} (1 container, 1 volume, 1 network)`);
    expect(fin.out).toContain("could not remove worktree");
    const calls = dockerCalls();
    expect(calls).toContainEqual(["rm", "-f", "-v", `c_${p}`]);
    expect(calls).toContainEqual(["volume", "rm", `v_${p}`]);
    expect(calls).toContainEqual(["network", "rm", `n_${p}`]);
    expect(fs.readFileSync(path.join(wt, "dirty.txt"), "utf8")).toBe("unfinished work\n");
  });
});

describe("without worker_services the launch, finish-worker and prune print as before (287)", () => {
  it("finish-worker of a host worker prints no services line and runs no docker", async () => {
    await project();
    createEpic(root, "e1");
    addWorker(root, "e1", "host-w", undefined, undefined, { runtime: "host", manager_approval: false });
    const fin = script(EPIC, ["finish-worker", "e1", "host-w"]);
    expect(fin.code, fin.out).toBe(0);
    expect(fin.out).not.toMatch(/services/);
    expect(dockerCalls()).toEqual([]);
  });

  it("a launch prints no compose line and passes no network", async () => {
    const tag = await project();
    keepConversation();
    const r = script(LAUNCHER, ["run", "--name", "w1", "--resume", TASK], {
      EXISTING_TAG: tag,
      MAKE_WT: `${root}-task-287`,
    });
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toMatch(/compose|services/);
    expect(dockerCalls().filter((c) => c[0] === "compose")).toEqual([]);
  });
});

// The scripts as they were at the base commit (before 287): the reference for "prints exactly as today".
function baselineScripts(): string {
  const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: PLUGIN_ROOT, encoding: "utf8" }).trim();
  const dest = path.join(tmp, "base");
  fs.mkdirSync(dest, { recursive: true });
  const archive = execFileSync("git", ["archive", BASE, "plugins/maestro/scripts"], { cwd: top, maxBuffer: 1 << 28 });
  execFileSync("tar", ["-x", "-C", dest], { input: archive });
  return path.join(dest, "plugins", "maestro", "scripts");
}

/** The host's free space is read live (df), so it is the one figure two runs may differ in. */
function stable(r: { code: number; stdout: string; stderr: string }) {
  const free = (s: string) => s.replace(/\d+(\.\d+)? (GB|MB|KB|B)\b/g, "<size>").replace(/"bytes":\d+/g, '"bytes":N');
  return { code: r.code, stdout: free(r.stdout), stderr: free(r.stderr) };
}

function runAbs(file: string, args: string[], extra: Record<string, string> = {}) {
  const res = runScript([file, ...args], { encoding: "utf8", env: env(extra) });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

/** A directory on PATH holding only git and node: docker is missing, the rest still runs. */
function pathWithoutDocker(): string {
  const dir = path.join(tmp, "nodocker");
  fs.mkdirSync(dir, { recursive: true });
  for (const cmd of ["git"]) {
    const found = (process.env.PATH ?? "")
      .split(path.delimiter)
      .map((d) => path.join(d, cmd))
      .find((p) => fs.existsSync(p));
    if (found) fs.symlinkSync(found, path.join(dir, cmd));
  }
  return dir;
}

describe("with worker_services absent, a Docker worker's finish-worker prints exactly as before (287)", () => {
  const LINE = `Maestro epic: worker "Task.D1" on "e1" is finished; its pane is no longer active\n`;

  async function dockerWorker(): Promise<void> {
    await project();
    createEpic(root, "e1");
    addWorker(root, "e1", "Task.D1", undefined, undefined, { runtime: "docker", manager_approval: false });
  }

  it("docker reachable with no service project: the output is the pre-287 line and nothing else", async () => {
    await dockerWorker();
    setProjects();
    const r = script(EPIC, ["finish-worker", "e1", "Task.D1"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toBe(LINE);
    expect(dockerCalls().length).toBeGreaterThan(0);
  });

  it("docker missing from PATH: no services line and exit 0", async () => {
    await dockerWorker();
    const r = script(EPIC, ["finish-worker", "e1", "Task.D1"], { PATH: pathWithoutDocker() });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toBe(LINE);
    expect(dockerCalls()).toEqual([]);
  });

  it("docker failing (daemon down): no services line and exit 0", async () => {
    await dockerWorker();
    const r = script(EPIC, ["finish-worker", "e1", "Task.D1"], { DOCKER_DOWN: "1" });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toBe(LINE);
    expect(dockerCalls().length).toBeGreaterThan(0);
  });
});

describe("with worker_services absent, prune's full output equals the base commit's (287)", () => {
  const cases: Array<[string, Record<string, string>]> = [
    ["docker reachable, no service project", {}],
    ["docker unreachable (daemon down)", { DOCKER_DOWN: "1" }],
  ];
  for (const [label, extra] of cases) {
    it(`prune and prune --json, ${label}: stdout, stderr and exit code are the base commit's`, async () => {
      await project();
      setProjects();
      const base = baselineScripts();
      for (const args of [["prune"], ["prune", "--json"]]) {
        const now = runAbs(path.join(root, LAUNCHER), args, extra);
        const old = runAbs(path.join(base, "maestro-worker-runtime.cjs"), args, extra);
        // Only the free-space figures move between two runs (df on this machine); everything else is compared as is.
        expect({ args, ...stable(now) }).toEqual({ args, ...stable(old) });
        if (args.includes("--json")) expect(lastLine(now.stdout).startsWith(MARKER)).toBe(true);
      }
    });
  }
});

function keepConversation(): void {
  const dir = workerTranscriptDir(home, root, "w1");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${SID}.jsonl`), "{}\n");
}
