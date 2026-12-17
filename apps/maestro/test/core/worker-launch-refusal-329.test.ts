// `329` through the REAL installed launcher: when a prepare step prints a NOT ready line, `run` stops before the
// install and before any worker container starts, says why, and echoes the prepare's output. A ready line lets the
// launch continue to the install (the negative control). docker and claude are stubs on PATH that record their
// calls; nothing real is started. HOME pinned to a temp folder, the child environment built explicitly.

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
const TOKEN = "tok-TEST-ONLY-329-do-not-use";
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
const NOT_READY =
  "Maestro tasks: worker worktree for 175-x.md is NOT ready: git ignores .claude/settings.local.json, and it is a symlink. Do not launch the worker.";
const READY = "Maestro tasks: worker worktree for 175-x.md is ready: commit grant written";

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-329l-"));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  dockerLog = path.join(tmp, "docker.log");
  writeStub("claude", 'echo "2.1.322 (Claude Code)"');
  writeStub(
    "docker",
    [
      '{ echo CALL; for a in "$@"; do printf \'%s\\n\' "$a"; done; } >> "$DOCKER_LOG"',
      'case "$1" in',
      "  --version) exit 0 ;;",
      "  image)",
      '    if [ "$2" = "ls" ]; then printf \'%s\' "$LS_OUT"; exit 0; fi',
      '    if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;',
      "  build) exit 0 ;;",
      "  run)",
      '    case "$*" in *-prepare*) N=$(echo "$*" | awk \'{print $NF}\'); N=${N%%-*}; git -C "$CLAUDE_PROJECT_DIR" worktree add -q "$CLAUDE_PROJECT_DIR-task-$N" -b "task-$N" >/dev/null 2>&1; [ -n "$PREPARE_LINE" ] && echo "$PREPARE_LINE"; exit 0 ;; esac',
      "    exit 0 ;;",
      "esac",
      "exit 0",
    ].join("\n")
  );
  root = path.join(tmp, "p");
  fs.mkdirSync(root, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: root });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function writeStub(name: string, body: string): void {
  const p = path.join(bin, name);
  fs.writeFileSync(p, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(p, 0o755);
}

async function installed(): Promise<void> {
  await fromTemplate("installed-329", root, async (r) => {
    execFileSync("git", ["init", "-q"], { cwd: r });
    writeConfig(r, defaultish);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "report-defaults.sqlite"),
      path.join(path.dirname(r), "project-tags.sqlite"),
      path.join(path.dirname(r), "handoff-defaults.sqlite")
    );
    fs.mkdirSync(path.join(r, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(r, ".claude", "maestro-tasks", "175-x.md"), "# task\n");
    // A pnpm project, so the launch has an install to run after its prepare step.
    fs.writeFileSync(path.join(r, "package.json"), '{"name":"p","private":true}\n');
    fs.writeFileSync(path.join(r, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  });
}

function writeToken(): void {
  const dir = path.join(home, ".config", "maestro");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "worker-token"), `${TOKEN}\n`, { mode: 0o600 });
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
  const res = spawnSync("node", [path.join(root, LAUNCHER), ...args], {
    encoding: "utf8",
    env: childEnv(extra),
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

/** Each docker call the stub recorded, as its argv. */
function dockerCalls(): string[][] {
  if (!fs.existsSync(dockerLog)) return [];
  const calls: string[][] = [];
  for (const line of fs.readFileSync(dockerLog, "utf8").split("\n")) {
    if (line === "CALL") calls.push([]);
    else if (line !== "" && calls.length) calls[calls.length - 1]!.push(line);
  }
  return calls;
}

const isInstall = (c: string[]) => c.includes("pnpm") && c.includes("install");
const isWorkerStart = (c: string[]) => c[0] === "run" && c.includes("-it");

/** Runs `run` with the prepare step printing `line` (or nothing when null); returns the launcher result. */
async function launchWithPrepareLine(line: string | null) {
  await installed();
  // The copy's own history holds the project files the worktree is made from; the template stays uncommitted.
  execFileSync("git", ["add", "-f", "package.json", "pnpm-lock.yaml", ".claude/maestro-tasks/175-x.md"], { cwd: root });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "x"], { cwd: root });
  writeToken();
  const tag = launcher(["image", "--print-tag"]).stdout.trim();
  return launcher(["run", "--name", "e1-329", ".claude/maestro-tasks/175-x.md"], {
    EXISTING_TAG: tag,
    ...(line === null ? {} : { PREPARE_LINE: line }),
  });
}

describe("the launcher stops when a prepare step reports NOT ready (329)", () => {
  it("exits 1, says why and that no install or container ran, and starts no install and no worker", async () => {
    const r = await launchWithPrepareLine(NOT_READY);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("NOT ready");
    expect(r.stderr).toContain("git ignores .claude/settings.local.json, and it is a symlink");
    expect(r.stderr).toContain("no install, no container");
    const calls = dockerCalls();
    expect(calls.some(isInstall)).toBe(false);
    expect(calls.some(isWorkerStart)).toBe(false);
  });

  it("the prepare's own output reaches the user", async () => {
    const r = await launchWithPrepareLine(NOT_READY);
    expect(r.stdout + r.stderr).toContain(NOT_READY);
  });
});

describe("the launcher continues when the prepare step reports ready (329, negative control)", () => {
  it("runs the install and does not print the refusal", async () => {
    const r = await launchWithPrepareLine(READY);
    expect(r.stderr).not.toContain("was not started");
    expect(r.stderr).not.toContain("NOT ready");
    expect(dockerCalls().some(isInstall)).toBe(true);
  });
});
