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
import {
  CODE_MODE_ENV,
  CODE_MODE_FILE,
  workerTranscriptDir,
  readConversationCodeMode,
  resolveResumeCodeMode,
  resumableSession,
  saveConversationCodeMode,
} from "../../src/core/worker-runtime.js";
import { fromTemplate } from "../helpers/template.js";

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
      `if [ -n "$DOCKER_FAIL_RUN" ] && [ "$1" = run ] && [ "$3" != "--entrypoint" ] && case "$*" in *-prepare*) false ;; *) true ;; esac; then exit 3; fi`,
      `case "$1" in`,
      `  --version) exit 0 ;;`,
      `  image)`,
      `    if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;`,
      `  run)`,
      `    case "$*" in *-prepare*) N=$(echo "$*" | awk '{print $NF}'); N=\${N%%-*}; git -C "$CLAUDE_PROJECT_DIR" worktree add -q "$CLAUDE_PROJECT_DIR-task-$N" -b "task-$N" >/dev/null 2>&1; exit 0 ;; esac`,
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

async function install(root: string, cfg: Partial<MaestroConfigV3>): Promise<void> {
  writeConfig(root, { ...blankConfig(), ...cfg } as MaestroConfigV3);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(path.dirname(root), "report-defaults.sqlite"),
    path.join(path.dirname(root), "project-tags.sqlite"),
    path.join(path.dirname(root), "handoff-defaults.sqlite")
  );
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), "# task\n");
}

/** The first install of a test is a copy of a template; a second one really re-installs over the first. */
async function installed(cfg: Partial<MaestroConfigV3>): Promise<void> {
  if (fs.existsSync(path.join(root, ".claude"))) return install(root, cfg);
  await fromTemplate(JSON.stringify(cfg), root, async (root) => {
    execFileSync("git", ["init", "-q"], { cwd: root });
    await install(root, cfg);
  });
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

// `264`: a resume uses the Code Mode its kept conversation was started with, not the worker record's.
describe("264: resume reads Code Mode from the kept conversation", () => {
  function savedFile(name: string): string {
    return path.join(workerTranscriptDir(home, root, name), CODE_MODE_FILE);
  }
  function keepConversation(name: string): void {
    const dir = workerTranscriptDir(home, root, name);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, `${SID}.jsonl`), "{}\n");
  }
  function resume(name = "w1-187") {
    writeToken();
    fs.rmSync(dockerLog, { force: true });
    return launcher(["run", "--name", name, "--resume", TASK_REL], { EXISTING_TAG: tagOf() });
  }
  const on = { worker_runtime: "docker", worker_code_mode: true } as Partial<MaestroConfigV3>;

  it("off, then a fresh relaunch with it on, then a resume: Code Mode on (the record stays false)", async () => {
    createEpic(root, "e187");
    await installed({ worker_runtime: "docker" });
    setTaskEpic(root, [TASK], "e187");
    expect(launchWith([]).code).toBe(0);
    await installed(on);
    expect(launchWith([]).code).toBe(0);
    expect(readEpicState(root, "e187")!.workers[0]!.code_mode).toBe(false);
    keepConversation("w1-187");
    const r = resume();
    expect(r.code).toBe(0);
    expect(runArgv()).toContain(CODE_MODE_PAIR);
    expect(r.stderr).toContain("from the kept conversation");
  });

  it("on, then a resume after maestro.json turned it off: still on", async () => {
    await installed(on);
    expect(launchWith([]).code).toBe(0);
    await installed({ worker_runtime: "docker" });
    keepConversation("w1-187");
    const r = resume();
    expect(r.code).toBe(0);
    expect(runArgv()).toContain(CODE_MODE_PAIR);
  });

  it("a conversation kept before this falls back to the worker record, then maestro.json, and says which", async () => {
    await installed({ worker_runtime: "docker" });
    createEpic(root, "e187");
    setTaskEpic(root, [TASK], "e187");
    addWorker(root, "e187", "w1-187", TASK_REL, undefined, { runtime: "docker", code_mode: true } as never);
    keepConversation("w1-187");
    const viaRecord = resume();
    expect(viaRecord.stderr).toContain("from the epic worker record");
    expect(runArgv()).toContain(CODE_MODE_PAIR);
    fs.rmSync(path.join(root, ".claude", "epics"), { recursive: true, force: true });
    await installed(on);
    keepConversation("w1-187");
    const viaConfig = resume();
    expect(viaConfig.stderr).toContain("from maestro.json");
    expect(runArgv()).toContain(CODE_MODE_PAIR);
  });

  it("a fresh relaunch does not change manager_approval or approvals_in_manager in the worker record", async () => {
    createEpic(root, "e187");
    await installed({ worker_runtime: "docker", manager_approval: true, approvals_in_manager: true } as never);
    setTaskEpic(root, [TASK], "e187");
    expect(launchWith([]).code).toBe(0);
    await installed({ worker_runtime: "docker", manager_approval: false, approvals_in_manager: false } as never);
    expect(launchWith([]).code).toBe(0);
    const w = readEpicState(root, "e187")!.workers[0]!;
    expect(w.manager_approval).toBe(true);
    expect(w.approvals_in_manager).toBe(true);
  });

  it("a saved value that is neither on nor off is treated as absent: the worker record decides", async () => {
    await installed({ worker_runtime: "docker" });
    createEpic(root, "e187");
    setTaskEpic(root, [TASK], "e187");
    addWorker(root, "e187", "w1-187", TASK_REL, undefined, { runtime: "docker", code_mode: true } as never);
    keepConversation("w1-187");
    fs.writeFileSync(savedFile("w1-187"), "maybe\n");
    const r = resume();
    expect(r.code).toBe(0);
    expect(r.stderr).toContain("resuming with Code Mode on (from the epic worker record)");
    expect(runArgv()).toContain(CODE_MODE_PAIR);
  });

  it("an unreadable saved value (a directory in its place) is treated as absent: maestro.json decides", async () => {
    await installed(on);
    keepConversation("w1-187");
    fs.mkdirSync(savedFile("w1-187"));
    const r = resume();
    expect(r.code).toBe(0);
    expect(r.stderr).toContain("resuming with Code Mode on (from maestro.json)");
    expect(runArgv()).toContain(CODE_MODE_PAIR);
  });

  it("a resume does not overwrite the saved value; a fresh relaunch does", async () => {
    await installed(on);
    expect(launchWith([]).code).toBe(0);
    expect(fs.readFileSync(savedFile("w1-187"), "utf8")).toBe("on\n");
    await installed({ worker_runtime: "docker" });
    keepConversation("w1-187");
    expect(resume().code).toBe(0);
    expect(fs.readFileSync(savedFile("w1-187"), "utf8")).toBe("on\n");
    expect(launchWith([]).code).toBe(0);
    expect(fs.readFileSync(savedFile("w1-187"), "utf8")).toBe("off\n");
  });

  it("a saved value file alone is not a kept conversation: resume refuses before docker", async () => {
    await installed(on);
    fs.mkdirSync(workerTranscriptDir(home, root, "w1-187"), { recursive: true, mode: 0o700 });
    fs.writeFileSync(savedFile("w1-187"), "on\n");
    const r = resume();
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain("no kept conversation");
    expect(dockerCalls().some((c) => c[0] === "run")).toBe(false);
  });

  it("the failure line is printed for a resume whose docker run exits non-zero, never for a fresh launch", async () => {
    await installed(on);
    writeToken();
    fs.rmSync(dockerLog, { force: true });
    const fresh = launcher(["run", "--name", "w1-187", TASK_REL], { EXISTING_TAG: tagOf(), DOCKER_FAIL_RUN: "1" });
    expect(fresh.code).not.toBe(0);
    expect(fresh.stderr).not.toContain("resume failed");
    keepConversation("w1-187");
    const r = launcher(["run", "--name", "w1-187", "--resume", TASK_REL], {
      EXISTING_TAG: tagOf(),
      DOCKER_FAIL_RUN: "1",
    });
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain(
      "resume failed: if Claude refused over Code Mode, this launch used Code Mode on from the kept conversation"
    );
  });

  it("a resume from a saved on still refuses an alias it cannot take, with no record", async () => {
    await installed(on);
    keepConversation("w1-187");
    fs.mkdirSync(path.dirname(savedFile("w1-187")), { recursive: true });
    fs.writeFileSync(savedFile("w1-187"), "on\n");
    writeToken();
    const r = launcher(["run", "--name", "w1-187", "--resume", "--model", "opusplan", TASK_REL], {
      EXISTING_TAG: tagOf(),
    });
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain("worker_code_mode");
    expect(dockerCalls().some((c) => c[0] === "run")).toBe(false);
  });
});

describe("264: the saved-value helpers", () => {
  it("resolveResumeCodeMode prefers the conversation, then the record, then maestro.json", () => {
    expect(resolveResumeCodeMode(true, false, false)).toEqual({ codeMode: true, source: "the kept conversation" });
    expect(resolveResumeCodeMode(false, true, true)).toEqual({ codeMode: false, source: "the kept conversation" });
    expect(resolveResumeCodeMode(null, false, true)).toEqual({ codeMode: false, source: "the epic worker record" });
    expect(resolveResumeCodeMode(null, null, true)).toEqual({ codeMode: true, source: "maestro.json" });
  });

  it("readConversationCodeMode reads on and off, and null for anything else or nothing", () => {
    const dir = path.join(tmp, "transcripts");
    expect(readConversationCodeMode(dir)).toBeNull();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, CODE_MODE_FILE), "on\n");
    expect(readConversationCodeMode(dir)).toBe(true);
    fs.writeFileSync(path.join(dir, CODE_MODE_FILE), "off\n");
    expect(readConversationCodeMode(dir)).toBe(false);
    fs.writeFileSync(path.join(dir, CODE_MODE_FILE), "true\n");
    expect(readConversationCodeMode(dir)).toBeNull();
  });

  it("saveConversationCodeMode writes beside the transcripts and never throws", () => {
    const dir = path.join(tmp, "kept");
    saveConversationCodeMode(dir, true);
    expect(fs.readFileSync(path.join(dir, CODE_MODE_FILE), "utf8")).toBe("on\n");
    fs.writeFileSync(path.join(tmp, "blocker"), "x");
    expect(() => saveConversationCodeMode(path.join(tmp, "blocker", "sub"), false)).not.toThrow();
  });

  it("resumableSession ignores the saved value file: only a <id>.jsonl transcript counts", () => {
    const dir = path.join(tmp, "only-saved");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, CODE_MODE_FILE), "on\n");
    expect(resumableSession(dir)).toBeNull();
    fs.writeFileSync(path.join(dir, `${SID}.jsonl`), "{}\n");
    expect(resumableSession(dir)).toBe(SID);
  });
});
