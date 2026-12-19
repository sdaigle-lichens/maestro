// `287`: a Docker worker's compose services through the REAL installed launcher, on launch and on resume.
// Docker is a stub on PATH that records its argv and answers the compose calls (`version --short`, `config`
// from a JSON file, `up` with UP_STATUS) and `ps -q` with one container id. MAESTRO_TEST_FAIL_STEP makes one
// launcher step between the services' start and `docker run` throw, to prove each such failure stops them.
// Pinned like worker-registration-281.test.ts: HOME at a temp dir, the child environment built explicitly.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { workerTranscriptDir } from "../../src/core/worker-runtime.js";
import { servicesNetworkName, servicesProjectName } from "../../src/core/worker-services-config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TOKEN = "tok-TEST-ONLY-287-do-not-use";
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
const TASK = ".claude/maestro-tasks/287-x.md";
const SID = "0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b";
const IDENTITY = ["-c", "user.name=t", "-c", "user.email=t@t"];

const DOCKER_STUB = [
  `{ echo CALL; for a in "$@"; do printf '%s\\n' "$a"; done; } >> "$DOCKER_LOG"`,
  `case "$1" in`,
  `  --version) exit 0 ;;`,
  `  compose)`,
  `    case "$*" in`,
  `      *"version --short"*) echo 2.24.0; exit 0 ;;`,
  `      *" config --format json"*) cat "$COMPOSE_JSON"; exit 0 ;;`,
  `      *" up "*) exit "\${UP_STATUS:-0}" ;;`,
  `    esac`,
  `    exit 0 ;;`,
  `  ps) case "$*" in *--format*) echo "db|running|Up 3 minutes (unhealthy)" ;; *) echo svc1 ;; esac; exit 0 ;;`,
  `  image)`,
  `    if [ "$2" = "ls" ]; then exit 0; fi`,
  `    if [ "$2" = "inspect" ] && [ "$3" = "--format" ]; then exit 0; fi`,
  `    if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;`,
  `  run)`,
  `    case "$*" in *-prepare*) if [ -n "$MAKE_WT" ]; then git -C "$ROOT" worktree add -q "$MAKE_WT" -b task-287 >/dev/null 2>&1; fi ;; esac`,
  `    exit 0 ;;`,
  `esac`,
  `exit 0`,
].join("\n");

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;
let composeJson: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-287-launch-")));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  dockerLog = path.join(tmp, "docker.log");
  composeJson = path.join(tmp, "compose-config.json");
  fs.writeFileSync(
    composeJson,
    JSON.stringify({ services: { db: { image: "postgres:16", networks: { default: null } } } })
  );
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

function launcher(args: string[], extra: Record<string, string> = {}) {
  const res = runScript([path.join(root, LAUNCHER), ...args], {
    encoding: "utf8",
    env: {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: home,
      TMPDIR: tmp,
      CLAUDE_PROJECT_DIR: root,
      DOCKER_LOG: dockerLog,
      COMPOSE_JSON: composeJson,
      ROOT: root,
      ...extra,
    },
  });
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

const agentRuns = () =>
  dockerCalls().filter((c) => c[0] === "run" && c.includes("--init") && !c.some((a) => /-(prepare|install)$/.test(a)));
const composeCalls = () => dockerCalls().filter((c) => c[0] === "compose");
const stops = () => dockerCalls().filter((c) => c[0] === "stop");

/** An installed, committed project with a compose file; `services` is written to maestro.json when given. */
async function project(services?: string[]): Promise<string> {
  await fromTemplate("committed-287", root, async (root) => {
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
  return launcher(["image", "--print-tag"]).out.trim().split("\n").pop() ?? "";
}

function keepConversation(): void {
  const dir = workerTranscriptDir(home, root, "w1");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${SID}.jsonl`), "{}\n");
}

const RUN = ["run", "--name", "w1", TASK];
const RESUME = ["run", "--name", "w1", "--resume", TASK];

describe("the launcher starts and stops the worker's services (287)", () => {
  it("starts them healthy before the worker, puts the worker on their network, and stops them on exit", async () => {
    const tag = await project(["db"]);
    const r = launcher(RUN, { EXISTING_TAG: tag, MAKE_WT: `${root}-task-287` });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("use the main checkout's compose file");

    const calls = dockerCalls();
    const up = calls.findIndex((c) => c[0] === "compose" && c.includes("up"));
    const agent = calls.findIndex((c) => c.join(" ") === agentRuns()[0]!.join(" "));
    expect(up).toBeGreaterThanOrEqual(0);
    expect(calls[up]).toEqual(expect.arrayContaining(["--wait", "db", path.join(root, "compose.yaml")]));
    expect(agent).toBeGreaterThan(up);
    const project287 = servicesProjectName(root, "w1");
    const run = agentRuns()[0]!;
    expect(run[run.indexOf("--network") + 1]).toBe(servicesNetworkName(project287));
    expect(run).toContain("MAESTRO_WORKER_SERVICES=db");
    expect(calls.findIndex((c) => c[0] === "stop")).toBeGreaterThan(agent);
    expect(stops()).toEqual([["stop", "svc1"]]);
  });

  it("a resume starts them again on the same project before the worker", async () => {
    const tag = await project(["db"]);
    keepConversation();
    const r = launcher(RESUME, { EXISTING_TAG: tag, MAKE_WT: `${root}-task-287` });
    expect(r.code, r.out).toBe(0);
    expect(agentRuns()[0]).toContain("--resume");
    const up = composeCalls().find((c) => c.includes("up"))!;
    expect(up[up.indexOf("-p") + 1]).toBe(servicesProjectName(root, "w1"));
    expect(stops()).toEqual([["stop", "svc1"]]);
  });

  it("a service never healthy refuses the launch with a `maestro worker:` line and stops what started", async () => {
    const tag = await project(["db"]);
    const r = launcher(RUN, { EXISTING_TAG: tag, MAKE_WT: `${root}-task-287`, UP_STATUS: "1" });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain(
      "maestro worker: worker_services: service db (Up 3 minutes (unhealthy)) never became healthy"
    );
    expect(agentRuns()).toEqual([]);
    expect(stops()).toEqual([["stop", "svc1"]]);
  });

  for (const [mode, args] of [
    ["launch", RUN],
    ["resume", RESUME],
  ] as const) {
    for (const step of ["the run-args build", "the worker record", "the worktree mount point"]) {
      it(`${mode}: ${step} failing after the start stops the services and refuses`, async () => {
        const tag = await project(["db"]);
        if (mode === "resume") keepConversation();
        const r = launcher([...args], {
          EXISTING_TAG: tag,
          MAKE_WT: `${root}-task-287`,
          MAESTRO_TEST_FAIL_STEP: step,
        });
        expect(r.code).not.toBe(0);
        expect(r.out).toContain(`maestro worker: the worker was not started: ${step} failed`);
        expect(r.out).toContain(`stopped the services of ${servicesProjectName(root, "w1")}`);
        expect(composeCalls().some((c) => c.includes("up"))).toBe(true);
        expect(agentRuns()).toEqual([]);
        expect(stops()).toEqual([["stop", "svc1"]]);
      });
    }
  }

  it("without worker_services nothing of compose runs and the worker's arguments carry no network", async () => {
    const tag = await project();
    const r = launcher(RUN, { EXISTING_TAG: tag, MAKE_WT: `${root}-task-287` });
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain("compose");
    expect(composeCalls()).toEqual([]);
    expect(stops()).toEqual([]);
    expect(agentRuns()[0]).not.toContain("--network");
  });
});
