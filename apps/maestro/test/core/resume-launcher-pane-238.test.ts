// `238`: a Docker worker relaunched with `run --resume` through the REAL installed launcher records the pane
// it runs in (HERDR_PANE_ID, the new tab), replacing the stopped tab's pane; with no pane to read it keeps the
// recorded one. docker and claude are stubs first on PATH; nothing real is started. Child environments are
// built explicitly, never inherited.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { workerTranscriptDir } from "../../src/core/worker-runtime.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TASK = "175-x.md";
const TOKEN = "tok-TEST-ONLY-238-do-not-use";
const SID = "0b1c2d3e-4f50-4a61-8b72-9c83d4e5f601";
const RUNTIME = "maestro-worker-runtime.cjs";

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-238-launch-"));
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
      `  image)`,
      `    if [ "$2" = "ls" ]; then exit 0; fi`,
      `    if [ "$2" = "inspect" ] && [ "$3" = "--format" ]; then echo; exit 0; fi`,
      `    if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;`,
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

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function writeStub(name: string, body: string): void {
  const p = path.join(bin, name);
  fs.writeFileSync(p, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(p, 0o755);
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function childEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  return {
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: home,
    TMPDIR: tmp,
    CLAUDE_PROJECT_DIR: root,
    DOCKER_LOG: dockerLog,
    ...extra,
  };
}

function script(name: string, args: string[], extra: Record<string, string> = {}) {
  const res = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    cwd: root,
    encoding: "utf8",
    env: childEnv(extra),
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

async function installed(): Promise<void> {
  writeConfig(root, defaultish);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "reports.sqlite"),
    path.join(tmp, "tags.sqlite"),
    path.join(tmp, "handoffs.sqlite")
  );
  const cfgFile = path.join(root, ".claude", "maestro.json");
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  fs.writeFileSync(cfgFile, JSON.stringify({ ...cfg, worker_runtime: "docker" }, null, 2));
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), "# task\n\n## Blocked by\n\nNone\n");
  expect(script("maestro-task-status.cjs", ["sync"]).code).toBe(0);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  expect(script("maestro-epic.cjs", ["create", "e1"]).code).toBe(0);
  expect(script("maestro-epic.cjs", ["link", "e1", TASK]).code).toBe(0);
  // the first launch: the manager records the stopped tab's pane
  expect(script("maestro-epic.cjs", ["add-worker", "e1", "w1", "--task", TASK, "--pane", "1-2"]).code).toBe(0);
}

function writeToken(): void {
  const dir = path.join(home, ".config", "maestro");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "worker-token"), `${TOKEN}\n`, { mode: 0o600 });
}

function keepConversation(): void {
  const dir = workerTranscriptDir(home, root, "w1");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${SID}.jsonl`), "{}\n");
}

function workerPane(): string | undefined {
  const state = JSON.parse(fs.readFileSync(path.join(root, ".claude", "epics", "e1", "state.json"), "utf8"));
  return state.workers.find((w: { name: string }) => w.name === "w1")?.pane;
}

describe("a resumed docker worker records the pane it runs in (238)", () => {
  const RESUME = ["run", "--name", "w1", "--resume", `.claude/maestro-tasks/${TASK}`];

  it("the launcher's resume records the new tab's pane, replacing the stopped one", async () => {
    await installed();
    writeToken();
    keepConversation();
    const tag = script(RUNTIME, ["image", "--print-tag"]).stdout.trim();
    expect(workerPane()).toBe("1-2");

    const r = script(RUNTIME, RESUME, { EXISTING_TAG: tag, HERDR_PANE_ID: "1-7" });

    expect(r.code, r.stderr).toBe(0);
    expect(fs.readFileSync(dockerLog, "utf8")).toContain("--resume");
    expect(workerPane()).toBe("1-7");
  });

  it("a resume with no pane to read keeps the recorded pane", async () => {
    await installed();
    writeToken();
    keepConversation();
    const tag = script(RUNTIME, ["image", "--print-tag"]).stdout.trim();

    const r = script(RUNTIME, RESUME, { EXISTING_TAG: tag });

    expect(r.code, r.stderr).toBe(0);
    expect(workerPane()).toBe("1-2");
  });
});
