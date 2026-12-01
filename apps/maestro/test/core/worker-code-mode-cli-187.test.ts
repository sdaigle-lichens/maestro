// `187` through the REAL installed launcher: `maestro-worker-runtime.cjs run`, spawned against a temp
// project the way the spawn list's printed command runs it. `docker` is a stub first on PATH that
// records its argv; nothing real is started. Covers the Code Mode launch args with the setting on and
// off, the model alias refusal before docker is touched, and resume precedence (the recorded value wins).
// Harness rules as in worker-runtime-cli.test.ts: HOME pinned to a temp dir, the child environment is
// built explicitly, so a developer's real worker token or ~/.claude can never reach the test.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig, blankConfig } from "../../src/core/config.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { addWorker, createEpic, readEpicState } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { CODE_MODE_ENV, workerTranscriptDir } from "../../src/core/worker-runtime.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TOKEN = "tok-TEST-ONLY-187-do-not-use";
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
const TASK = "187-x.md";
const TASK_REL = `.claude/maestro-tasks/${TASK}`;
const SID = "11111111-2222-4333-8444-555555555555";
const CODE_MODE_PAIR = `${CODE_MODE_ENV}=1`;

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-187-cli-")));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  dockerLog = path.join(tmp, "docker.log");
  // The launcher reads the host Claude Code version (`claude --version`) to tag the image; stub it so no
  // real `claude` is needed on PATH.
  writeStub("claude", `echo "2.1.322 (Claude Code)"`);
  writeStub(
    "docker",
    [
      `{ echo CALL; for a in "$@"; do printf '%s\\n' "$a"; done; } >> "$DOCKER_LOG"`,
      `case "$1" in`,
      `  --version) exit 0 ;;`,
      `  image)`,
      `    if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;`,
      `  run)`,
      `    if [ "$3" = "--entrypoint" ]; then printf '%s' ""; exit 0; fi`,
      `    exit 0 ;;`,
      `esac`,
      `exit 0`,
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

async function installed(cfg: Partial<MaestroConfigV3>): Promise<void> {
  writeConfig(root, { ...blankConfig(), ...cfg } as MaestroConfigV3);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "report-defaults.sqlite"),
    path.join(tmp, "project-tags.sqlite"),
    path.join(tmp, "handoff-defaults.sqlite")
  );
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), "# task\n");
}

function writeToken(): void {
  const dir = path.join(home, ".config", "maestro");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "worker-token"), `${TOKEN}\n`, { mode: 0o600 });
}

function tagOf(): string {
  return spawnSync("node", [path.join(root, LAUNCHER), "image", "--print-tag"], {
    encoding: "utf8",
    env: childEnv(),
  }).stdout.trim();
}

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

/** The argv of the one `docker run` the launcher started, or undefined. */
function runArgv(): string[] | undefined {
  return dockerCalls().find((c) => c[0] === "run" && c.includes("-it"));
}

/** A launch that reaches docker: a token, the image present, the task present. */
function launchWith(extra: string[], name = "w1-187"): { code: number; stderr: string; argv: string[] | undefined } {
  writeToken();
  fs.rmSync(dockerLog, { force: true });
  const r = launcher(["run", "--name", name, ...extra, TASK_REL], { EXISTING_TAG: tagOf() });
  return { code: r.code, stderr: r.stderr, argv: runArgv() };
}

/** Remove the Code Mode pair from an argv, and the model value that follows `--model`. */
function withoutCodeMode(argv: string[]): string[] {
  const i = argv.indexOf(CODE_MODE_PAIR);
  return i === -1 ? argv : [...argv.slice(0, i - 1), ...argv.slice(i + 1)];
}

describe("the launch with the setting off or on", () => {
  it("with the setting absent, no Code Mode pair is passed and the model alias is kept", async () => {
    await installed({ worker_runtime: "docker" });
    const r = launchWith(["--model", "sonnet"]);
    expect(r.code).toBe(0);
    expect(r.argv).toBeDefined();
    expect(r.argv!.join(" ")).not.toContain(CODE_MODE_ENV);
    expect(r.argv!.slice(r.argv!.indexOf("--model"), r.argv!.indexOf("--model") + 2)).toEqual(["--model", "sonnet"]);
  });

  it("with the setting on and no model, the Code Mode pair is passed and no --model is added", async () => {
    await installed({ worker_runtime: "docker", worker_code_mode: true } as Partial<MaestroConfigV3>);
    const r = launchWith([]);
    expect(r.code).toBe(0);
    expect(r.argv).toContain(CODE_MODE_PAIR);
    expect(r.argv![r.argv!.indexOf(CODE_MODE_PAIR) - 1]).toBe("-e");
    expect(r.argv).not.toContain("--model");
  });

  it("with the setting on, removing the pair from the launch gives exactly the launch with it off", async () => {
    await installed({ worker_runtime: "docker", worker_code_mode: true } as Partial<MaestroConfigV3>);
    const on = launchWith(["--model", "claude-sonnet-5-5"], "w1-187");
    expect(on.code).toBe(0);
    await installed({ worker_runtime: "docker" });
    const off = launchWith(["--model", "claude-sonnet-5-5"], "w2-187");
    expect(off.code).toBe(0);
    expect(off.argv!.join(" ")).not.toContain(CODE_MODE_ENV);
    // The two launches differ only in the worker name and the random per-launch temp directory names.
    const volatile = (argv: string[]) =>
      argv.map((a) => a.replace(/w[12]-187/g, "W").replace(/maestro-worker-[A-Za-z0-9]{6}/g, "MW"));
    expect(volatile(withoutCodeMode(on.argv!))).toEqual(volatile(off.argv!));
  });

  it("with the setting on and a family alias, the launch carries the full id, not the alias", async () => {
    await installed({ worker_runtime: "docker", worker_code_mode: true } as Partial<MaestroConfigV3>);
    const r = launchWith(["--model", "sonnet"]);
    expect(r.code).toBe(0);
    const i = r.argv!.indexOf("--model");
    expect(r.argv!.slice(i, i + 2)).toEqual(["--model", "claude-sonnet-5-5"]);
    expect(r.argv).toContain(CODE_MODE_PAIR);
    expect(r.argv).not.toContain("sonnet");
  });

  it("with the setting on and a [1m] alias, the suffix is kept on the full id", async () => {
    await installed({ worker_runtime: "docker", worker_code_mode: true } as Partial<MaestroConfigV3>);
    const r = launchWith(["--model", "opus[1m]"]);
    expect(r.code).toBe(0);
    expect(r.argv).toContain("claude-opus-5-5[1m]");
  });
});

describe("the alias refusal happens before docker", () => {
  it("refuses an alias Code Mode cannot take, names the fix, and starts no docker call", async () => {
    await installed({ worker_runtime: "docker", worker_code_mode: true } as Partial<MaestroConfigV3>);
    writeToken();
    const r = launcher(["run", "--name", "w1-187", "--model", "opusplan", TASK_REL], { EXISTING_TAG: tagOf() });
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain("opusplan");
    expect(r.stderr).toContain("worker_model");
    expect(r.stderr).toContain("worker_code_mode");
    expect(fs.existsSync(dockerLog)).toBe(false);
  });

  it("with the setting off the same alias is not refused (the launch is the unchanged one)", async () => {
    await installed({ worker_runtime: "docker" });
    const r = launchWith(["--model", "opusplan"]);
    expect(r.code).toBe(0);
    expect(r.argv).toContain("opusplan");
  });
});

describe("resume keeps the value recorded at the first launch", () => {
  /** A kept conversation for the worker, as the launcher's transcript directory holds it. */
  function keepConversation(name: string): void {
    const dir = workerTranscriptDir(home, root, name);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, `${SID}.jsonl`), "{}\n");
  }

  /** The epic with the task, and one worker record for it written with the given Code Mode value. */
  function recordWorker(name: string, codeMode: boolean): void {
    createEpic(root, "e187");
    setTaskEpic(root, [TASK], "e187");
    addWorker(root, "e187", name, TASK_REL, undefined, { runtime: "docker", code_mode: codeMode } as never);
    expect(readEpicState(root, "e187")!.workers[0]!.code_mode).toBe(codeMode);
  }

  it("a worker recorded with Code Mode stays on when the setting is now off", async () => {
    await installed({ worker_runtime: "docker", worker_code_mode: true } as Partial<MaestroConfigV3>);
    recordWorker("w1-187", true);
    await installed({ worker_runtime: "docker" });
    keepConversation("w1-187");
    writeToken();
    const r = launcher(["run", "--name", "w1-187", "--resume", TASK_REL], { EXISTING_TAG: tagOf() });
    expect(r.code).toBe(0);
    const argv = runArgv()!;
    expect(argv).toContain(CODE_MODE_PAIR);
    expect(argv.slice(argv.indexOf("--resume"), argv.indexOf("--resume") + 2)).toEqual(["--resume", SID]);
  });

  it("a worker recorded without Code Mode stays off when the setting is now on", async () => {
    await installed({ worker_runtime: "docker" });
    recordWorker("w1-187", false);
    await installed({ worker_runtime: "docker", worker_code_mode: true } as Partial<MaestroConfigV3>);
    keepConversation("w1-187");
    writeToken();
    const r = launcher(["run", "--name", "w1-187", "--resume", TASK_REL], { EXISTING_TAG: tagOf() });
    expect(r.code).toBe(0);
    expect(runArgv()!.join(" ")).not.toContain(CODE_MODE_ENV);
  });

  it("a resumed Code Mode worker refuses an alias it cannot take, the same as a fresh launch", async () => {
    await installed({ worker_runtime: "docker", worker_code_mode: true } as Partial<MaestroConfigV3>);
    recordWorker("w1-187", true);
    keepConversation("w1-187");
    writeToken();
    const r = launcher(["run", "--name", "w1-187", "--resume", "--model", "opusplan", TASK_REL], {
      EXISTING_TAG: tagOf(),
    });
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain("worker_code_mode");
    expect(dockerCalls().some((c) => c[0] === "run")).toBe(false);
  });
});
