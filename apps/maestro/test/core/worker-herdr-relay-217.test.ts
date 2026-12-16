// `217`: a Docker worker in herdr's agents pane. Hook event matrix, the in-container hook script run from
// stdin, the relay against a stub `herdr` on PATH, the run args, and the REAL launcher with stub
// `docker` and `herdr` executables. Harness rules as in worker-runtime-cli.test.ts (explicit child env,
// HOME pinned to a temp dir).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import {
  hookStateFor,
  writeStateFile,
  readStateFile,
  startHerdrRelay,
  herdrStateScript,
  herdrHookSettings,
  HERDR_STATE_FILE_NAME,
  HERDR_STATE_FILE_ENV,
  HERDR_HOOK_EVENTS,
  CONTAINER_HERDR_HOOK,
} from "../../src/core/worker-herdr-relay.js";
import {
  workerRunArgs,
  containerSettingsOverride,
  containerTranscriptDir,
  imageTagInputs,
  dockerfileFor,
  writeBuildContext,
  type ImageSpec,
} from "../../src/core/worker-runtime.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-217-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function stub(dir: string, name: string, body: string): void {
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, name);
  fs.writeFileSync(p, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(p, 0o755);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("hookStateFor (217)", () => {
  const cases: Array<[Record<string, unknown>, string | null]> = [
    [{ hook_event_name: "SessionStart" }, "idle"],
    [{ hook_event_name: "Stop" }, "idle"],
    [{ hook_event_name: "Notification", notification_type: "idle_prompt" }, "idle"],
    [{ hook_event_name: "UserPromptSubmit" }, "working"],
    [{ hook_event_name: "PostToolUse", tool_name: "Bash" }, "working"],
    [{ hook_event_name: "PreToolUse", tool_name: "Bash" }, "working"],
    [{ hook_event_name: "PreToolUse", tool_name: "AskUserQuestion" }, "blocked"],
    [{ hook_event_name: "Notification", notification_type: "permission_prompt" }, "blocked"],
    [{ hook_event_name: "Notification", notification_type: "elicitation_dialog" }, "blocked"],
    [{ hook_event_name: "SessionEnd" }, "released"],
    // waiting for the manager is a plain idle: the worker just stopped, no Maestro-specific state
    [{ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "maestro-epic.cjs wait" } }, "working"],
    [{ hook_event_name: "Notification", notification_type: "auth_success" }, null],
    [{ hook_event_name: "PreCompact" }, null],
    [{}, null],
  ];
  it.each(cases)("%j -> %s", (ev, want) => {
    expect(hookStateFor(ev)).toBe(want);
  });

  it("the in-container script agrees with it for every case", () => {
    const script = path.join(tmp, "herdr-state.cjs");
    fs.writeFileSync(script, herdrStateScript());
    for (const [ev, want] of cases) {
      const file = path.join(tmp, "state");
      fs.rmSync(file, { force: true });
      const r = runScript([script], {
        input: JSON.stringify(ev),
        env: { PATH: process.env.PATH, [HERDR_STATE_FILE_ENV]: file },
      });
      expect(r.status).toBe(0);
      expect(readStateFile(file)?.state ?? null).toBe(want);
    }
  });

  it("the script writes seq/at, bumps seq, and exits 0 on garbage, empty input and no env", () => {
    const script = path.join(tmp, "herdr-state.cjs");
    fs.writeFileSync(script, herdrStateScript());
    const file = path.join(tmp, "sub", "state");
    const run = (input: string, env: Record<string, string> = { [HERDR_STATE_FILE_ENV]: file }) =>
      runScript([script], { input, env: { PATH: process.env.PATH, ...env } });
    expect(run(JSON.stringify({ hook_event_name: "UserPromptSubmit" })).status).toBe(0);
    expect(run(JSON.stringify({ hook_event_name: "Stop" })).status).toBe(0);
    const rec = readStateFile(file)!;
    expect(rec.state).toBe("idle");
    expect(rec.seq).toBe(2);
    expect(Number.isNaN(Date.parse(rec.at))).toBe(false);
    for (const bad of ["not json {", "", "null", "[1]"]) expect(run(bad).status).toBe(0);
    expect(run("{}", {}).status).toBe(0);
    expect(readStateFile(file)?.state).toBe("idle");
    expect(fs.readdirSync(path.dirname(file))).toEqual(["state"]);
  });

  it("writeStateFile replaces the file atomically and readStateFile refuses unknown states", () => {
    const file = path.join(tmp, "s");
    writeStateFile(file, "working");
    writeStateFile(file, "blocked");
    expect(readStateFile(file)).toMatchObject({ state: "blocked", seq: 2 });
    fs.writeFileSync(file, JSON.stringify({ state: "rm -rf /", seq: 9 }));
    expect(readStateFile(file)).toBeNull();
  });
});

describe("the relay (217)", () => {
  let bin: string;
  let log: string;
  let state: string;
  beforeEach(() => {
    bin = path.join(tmp, "bin");
    log = path.join(tmp, "herdr.log");
    state = path.join(tmp, "kept", HERDR_STATE_FILE_NAME);
    stub(bin, "herdr", `printf '%s\\n' "$*" >> "${log}"`);
  });
  const run = (args: string[]) => spawnSync("herdr", args, { env: { PATH: bin } });
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : []);
  const opts = (over: Record<string, unknown> = {}) => ({
    env: { PATH: bin, HERDR_PANE_ID: "p_7" } as Record<string, string | undefined>,
    stateFile: state,
    source: "maestro-worker-w1",
    run,
    intervalMs: 20,
    ...over,
  });

  it("reports each change once, follows blocked -> working, releases on stop", async () => {
    const relay = startHerdrRelay(
      opts({ resumeCommand: ["node", "l.cjs", "run", "--resume", "--name", "w1", "t.md"] })
    );
    writeStateFile(state, "idle");
    await sleep(120);
    writeStateFile(state, "idle");
    await sleep(120);
    writeStateFile(state, "blocked");
    await sleep(120);
    writeStateFile(state, "working");
    await sleep(120);
    relay.stop();
    relay.stop();
    const base = "pane report-agent p_7 --source maestro-worker-w1 --agent claude --state";
    const resume = "-- node l.cjs run --resume --name w1 t.md";
    expect(calls()).toEqual([
      `${base} idle ${resume}`,
      `${base} blocked ${resume}`,
      `${base} working ${resume}`,
      "pane release-agent p_7 --source maestro-worker-w1 --agent claude",
    ]);
  });

  it("a released state releases once; a later state reports again; stop does not release twice", async () => {
    const relay = startHerdrRelay(opts());
    writeStateFile(state, "working");
    await sleep(100);
    writeStateFile(state, "released");
    await sleep(100);
    writeStateFile(state, "idle");
    await sleep(100);
    writeStateFile(state, "released");
    await sleep(100);
    relay.stop();
    expect(calls().map((c) => c.split(" ")[1])).toEqual([
      "report-agent",
      "release-agent",
      "report-agent",
      "release-agent",
    ]);
  });

  it("passes on only whitelisted states and never a shell", async () => {
    const relay = startHerdrRelay(opts());
    fs.mkdirSync(path.dirname(state), { recursive: true });
    fs.writeFileSync(state, JSON.stringify({ state: "idle; touch ${PWD}/pwned", seq: 1 }));
    await sleep(100);
    relay.stop();
    expect(calls()).toEqual([]);
  });

  it("stop reports a final state it has not polled yet, then releases", () => {
    const relay = startHerdrRelay(opts({ intervalMs: 60000 }));
    writeStateFile(state, "working");
    relay.stop();
    expect(calls().map((c) => c.split(" ")[1])).toEqual(["report-agent", "release-agent"]);
  });

  it("rapid state changes inside one poll window settle on the last state, with no repeat", async () => {
    const relay = startHerdrRelay(opts({ intervalMs: 50 }));
    for (const s of ["idle", "working", "blocked", "working", "idle", "working"] as const) writeStateFile(state, s);
    await sleep(150);
    writeStateFile(state, "blocked");
    writeStateFile(state, "blocked");
    await sleep(150);
    relay.stop();
    const reported = calls()
      .filter((c) => c.includes("report-agent"))
      .map((c) => c.match(/--state (\w+)/)![1]);
    expect(reported.at(-1)).toBe("blocked");
    expect(reported.every((s, i) => i === 0 || s !== reported[i - 1])).toBe(true);
    expect(readStateFile(state)?.seq).toBe(8);
  });

  it("with no state file, or in a folder that does not exist yet, reports nothing and never throws", async () => {
    const missing = path.join(tmp, "no", "such", "dir", "maestro-herdr-state");
    const relay = startHerdrRelay(opts({ stateFile: missing }));
    await sleep(80);
    expect(() => relay.stop()).not.toThrow();
    expect(calls()).toEqual([]);
  });

  it("the in-container hook creates a missing state folder before it writes", () => {
    const file = path.join(tmp, "fresh", "kept", HERDR_STATE_FILE_NAME);
    const script = path.join(tmp, "herdr-state-fresh.cjs");
    fs.writeFileSync(script, herdrStateScript());
    const r = runScript([script], {
      input: JSON.stringify({ hook_event_name: "SessionStart" }),
      env: { PATH: process.env.PATH ?? "", HOME: tmp, [HERDR_STATE_FILE_ENV]: file },
      encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(readStateFile(file)?.state).toBe("idle");
  });

  it("is a no-op with no pane, with an invalid pane, and with no herdr on PATH", async () => {
    for (const o of [
      opts({ env: { PATH: bin } }),
      opts({ pane: "--evil" }),
      opts({ env: { PATH: path.join(tmp, "nothing"), HERDR_PANE_ID: "p_7" } }),
    ]) {
      const relay = startHerdrRelay(o);
      writeStateFile(state, "working");
      await sleep(80);
      relay.stop();
    }
    expect(calls()).toEqual([]);
  });

  it("an explicit pane wins over HERDR_PANE_ID, and a throwing runner never throws", async () => {
    const seen: string[][] = [];
    const relay = startHerdrRelay(
      opts({
        pane: "p_9",
        run: (a: string[]) => {
          seen.push(a);
          throw new Error("herdr died");
        },
      })
    );
    writeStateFile(state, "idle");
    await sleep(100);
    expect(() => relay.stop()).not.toThrow();
    expect(seen[0]![2]).toBe("p_9");
  });
});

describe("run args and image (217)", () => {
  const repo = "/work/repo";
  const base = { tag: "t", name: "n", taskRel: ".claude/maestro-tasks/217-x.md", repoRoot: repo };

  it("passes the state file path inside the already mounted kept folder, with no herdr mount or socket", () => {
    // `292`: the claude starts in the task worktree, so the kept folder is keyed on it.
    const kept = containerTranscriptDir(`${repo}-task-217`);
    const args = workerRunArgs({
      ...base,
      mounts: [{ source: "/h/cache/w", target: kept, readonly: false }],
    });
    expect(args).toContain(`${HERDR_STATE_FILE_ENV}=${kept}/${HERDR_STATE_FILE_NAME}`);
    const joined = args.join(" ");
    expect(joined).not.toContain("herdr.sock");
    expect(args.filter((a) => /^HERDR_/.test(a))).toEqual([]);
    expect(args.filter((a, i) => args[i - 1] === "-v" && /herdr/i.test(a))).toEqual([]);
    expect(args.filter((a) => a === "-v")).toHaveLength(1);
  });

  it("292: a worker launched in the old layout (repo-root) keeps its state file under the repo root's key", () => {
    const kept = containerTranscriptDir(repo);
    const args = workerRunArgs({
      ...base,
      launchDir: "repo-root",
      mounts: [{ source: "/h/cache/w", target: kept, readonly: false }],
    });
    expect(args).toContain(`${HERDR_STATE_FILE_ENV}=${kept}/${HERDR_STATE_FILE_NAME}`);
    // the worktree's key is not mounted in that layout, so a state file under it would not be set
    const wrongKey = containerTranscriptDir(`${repo}-task-217`);
    expect(
      workerRunArgs({
        ...base,
        launchDir: "repo-root",
        mounts: [{ source: "/h", target: wrongKey, readonly: false }],
      }).join(" ")
    ).not.toContain(HERDR_STATE_FILE_ENV);
  });

  it("sets no state file when the kept folder is not mounted", () => {
    expect(workerRunArgs({ ...base, mounts: [] }).join(" ")).not.toContain(HERDR_STATE_FILE_ENV);
  });

  it("the settings override registers the hook command for every event", () => {
    const settings = JSON.parse(containerSettingsOverride(null)) as { hooks: Record<string, unknown> };
    expect(Object.keys(settings.hooks).sort()).toEqual([...HERDR_HOOK_EVENTS].sort());
    expect(settings.hooks).toEqual(herdrHookSettings());
    expect(JSON.stringify(settings.hooks)).toContain(`node ${CONTAINER_HERDR_HOOK}`);
  });

  it("the layout is 12 and the build context carries the hook script the Dockerfile copies", () => {
    const spec = {
      projectRoot: "/work/repo",
      uid: 1000,
      gid: 1000,
      claudeVersion: "2.1.0",
      plugins: [],
      npmPackages: {},
    } as unknown as ImageSpec;
    expect(imageTagInputs(spec).layout).toBe(12);
    expect(dockerfileFor(spec)).toContain(`COPY herdr-state.cjs ${CONTAINER_HERDR_HOOK}`);
    const dir = path.join(tmp, "ctx");
    writeBuildContext(dir, spec);
    expect(fs.readFileSync(path.join(dir, "herdr-state.cjs"), "utf8")).toBe(herdrStateScript());
  });
});

describe("the real launcher (217)", () => {
  const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
  let home: string;
  let bin: string;
  let root: string;
  let herdrLog: string;

  beforeEach(async () => {
    home = path.join(tmp, "home");
    bin = path.join(tmp, "lbin");
    root = path.join(tmp, "p");
    herdrLog = path.join(tmp, "herdr-calls.log");
    fs.mkdirSync(home, { recursive: true });
    fs.mkdirSync(root, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: root });
    stub(bin, "claude", `echo "2.1.322 (Claude Code)"`);
    // The run stub plays the container: it writes the state file into the mounted kept folder.
    stub(
      bin,
      "docker",
      [
        `case "$1" in`,
        `  --version) exit 0 ;;`,
        `  image) if [ "$2" = "inspect" ] && [ "$3" = "--format" ]; then printf '%s\\n' "$INSPECT_OUT"; exit 0; fi; if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;`,
        `  run)`,
        `    case "$*" in *-prepare*) N=$(echo "$*" | awk '{print $NF}'); N=\${N%%-*}; git -C "$CLAUDE_PROJECT_DIR" worktree add -q "$CLAUDE_PROJECT_DIR-task-$N" -b "task-$N" >/dev/null 2>&1; exit 0 ;; esac`,
        `    if [ "$3" = "--entrypoint" ]; then exit 0; fi`,
        `    kept=""; for a in "$@"; do case "$a" in *:*/.claude/projects/*) kept="\${a%%:*}" ;; esac; done`,
        `    put() { printf '{"state":"%s","seq":%s,"at":"x"}' "$1" "$2" > "$kept/maestro-herdr-state"; }`,
        `    if [ -n "$kept" ]; then put idle 1; sleep 0.7; put working 2; sleep 0.7; put blocked 3; sleep 0.7; fi`,
        `    exit \${RUN_EXIT:-0} ;;`,
        `esac`,
        `exit 0`,
      ].join("\n")
    );
    stub(bin, "herdr", `printf '%s\\n' "$*" >> "$HERDR_LOG"`);
    await fromTemplate("installed", root, async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      writeConfig(root, defaultish);
      await installRuntime(
        root,
        PLUGIN_ROOT,
        path.join(path.dirname(root), "report-defaults.sqlite"),
        path.join(path.dirname(root), "project-tags.sqlite"),
        path.join(path.dirname(root), "handoff-defaults.sqlite")
      );
      fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
      fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "217-x.md"), "# task\n");
    });
    const dir = path.join(home, ".config", "maestro");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "worker-token"), "tok-TEST-ONLY-217\n", { mode: 0o600 });
  });

  function launch(args: string[], extra: Record<string, string> = {}, withHerdr = true) {
    const env: Record<string, string> = {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: home,
      TMPDIR: tmp,
      CLAUDE_PROJECT_DIR: root,
      HERDR_LOG: herdrLog,
      ...extra,
    };
    const tag = runScript([path.join(root, LAUNCHER), "image", "--print-tag"], {
      encoding: "utf8",
      env,
    }).stdout.trim();
    env.EXISTING_TAG = tag;
    if (!withHerdr) fs.rmSync(path.join(bin, "herdr"), { force: true });
    return runScript([path.join(root, LAUNCHER), ...args], { encoding: "utf8", env });
  }
  const herdrCalls = () => (fs.existsSync(herdrLog) ? fs.readFileSync(herdrLog, "utf8").trim().split("\n") : []);
  const states = () =>
    herdrCalls()
      .filter((c) => c.includes("report-agent"))
      .map((c) => c.match(/--state (\w+)/)![1]);

  it("relays idle, working, blocked, then releases, and keeps the worker's exit code", () => {
    const r = launch(["run", "--name", "w217", ".claude/maestro-tasks/217-x.md"], {
      HERDR_PANE_ID: "p_3",
      RUN_EXIT: "3",
    });
    expect(r.status).toBe(3);
    expect(states()).toEqual(["idle", "working", "blocked"]);
    expect(herdrCalls()[0]).toContain(
      "pane report-agent p_3 --source maestro-worker-w217 --agent claude --state idle -- node"
    );
    expect(herdrCalls().at(-1)).toBe("pane release-agent p_3 --source maestro-worker-w217 --agent claude");
    expect(r.stdout + r.stderr).not.toMatch(/herdr/i);
  });

  it("a resumed worker relays the same way, and a stale state file is not replayed", () => {
    const kept = fs.mkdtempSync(path.join(tmp, "unused-"));
    void kept;
    const first = launch(["run", "--name", "w217", ".claude/maestro-tasks/217-x.md"], { HERDR_PANE_ID: "p_3" });
    expect(first.status).toBe(0);
    // a kept conversation to resume: one session transcript in the worker's kept folder
    const cache = path.join(home, ".cache", "maestro", "workers");
    const keptDir = fs.readdirSync(cache).map((p) => path.join(cache, p, "w217"))[0]!;
    fs.writeFileSync(path.join(keptDir, "11111111-aaaa-bbbb-cccc-222222222222.jsonl"), "{}\n");
    fs.writeFileSync(
      path.join(keptDir, HERDR_STATE_FILE_NAME),
      JSON.stringify({ state: "blocked", seq: 99, at: "old" })
    );
    fs.rmSync(herdrLog, { force: true });
    const r = launch(["run", "--resume", "--name", "w217", ".claude/maestro-tasks/217-x.md"], { HERDR_PANE_ID: "p_4" });
    expect(r.status).toBe(0);
    expect(states()).toEqual(["idle", "working", "blocked"]);
    expect(herdrCalls().every((c) => c.includes(" p_4 "))).toBe(true);
  });

  const until = async (cond: () => boolean, ms = 10000) => {
    const end = Date.now() + ms;
    while (!cond()) {
      if (Date.now() > end) throw new Error("timed out waiting for the condition");
      await new Promise((r) => setTimeout(r, 50));
    }
  };

  it("a herdr that fails (non-zero) changes nothing: the worker's exit code stays and nothing is printed", () => {
    stub(bin, "herdr", `printf '%s\\n' "$*" >> "$HERDR_LOG"; exit 1`);
    const r = launch(["run", "--name", "w217", ".claude/maestro-tasks/217-x.md"], {
      HERDR_PANE_ID: "p_6",
      RUN_EXIT: "5",
    });
    expect(r.status).toBe(5);
    expect(states()).toEqual(["idle", "working", "blocked"]);
    expect(r.stdout + r.stderr).not.toMatch(/herdr/i);
  });

  it("a herdr that hangs on one call does not stop the worker or the release", () => {
    const hang = [
      'case "$*" in',
      '  *"--state idle"*)',
      '    if [ ! -f "$HERDR_LOG.hung" ]; then : > "$HERDR_LOG.hung"; printf "%s\\n" "$*" >> "$HERDR_LOG"; exec sleep 30; fi ;;',
      "esac",
      'printf "%s\\n" "$*" >> "$HERDR_LOG"',
    ].join("\n");
    stub(bin, "herdr", hang);
    const r = launch(["run", "--name", "w217", ".claude/maestro-tasks/217-x.md"], { HERDR_PANE_ID: "p_8" });
    expect(r.status).toBe(0);
    // while herdr blocked, the worker went working -> blocked: the relay reports the state it finds, so
    // the intermediate "working" is coalesced, and the release still follows
    expect(states()).toEqual(["idle", "blocked"]);
    expect(herdrCalls().at(-1)).toBe("pane release-agent p_8 --source maestro-worker-w217 --agent claude");
  }, 30000);

  it("a worker that crashes (docker exits 125) is released and the launcher exits 125", () => {
    const r = launch(["run", "--name", "w217", ".claude/maestro-tasks/217-x.md"], {
      HERDR_PANE_ID: "p_9",
      RUN_EXIT: "125",
    });
    expect(r.status).toBe(125);
    expect(herdrCalls().at(-1)).toBe("pane release-agent p_9 --source maestro-worker-w217 --agent claude");
  });

  it.each(["SIGINT", "SIGTERM"] as const)(
    "%s to the launcher does not kill it: it waits for the worker and keeps the worker's exit code",
    async (sig) => {
      const env: Record<string, string> = {
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        HOME: home,
        TMPDIR: tmp,
        CLAUDE_PROJECT_DIR: root,
        HERDR_LOG: herdrLog,
        HERDR_PANE_ID: "p_5",
        RUN_EXIT: "4",
      };
      env.EXISTING_TAG = runScript([path.join(root, LAUNCHER), "image", "--print-tag"], {
        encoding: "utf8",
        env,
      }).stdout.trim();
      const child = spawn(
        "node",
        [path.join(root, LAUNCHER), "run", "--name", "w217", ".claude/maestro-tasks/217-x.md"],
        {
          env,
          stdio: "ignore",
        }
      );
      const done = new Promise<{ code: number | null; signal: string | null }>((res) =>
        child.on("close", (code, signal) => res({ code, signal }))
      );
      await until(() => herdrCalls().some((c) => c.includes("--state idle")));
      child.kill(sig);
      const end = await done;
      expect(end.signal).toBeNull();
      expect(end.code).toBe(4);
      expect(herdrCalls().at(-1)).toBe("pane release-agent p_5 --source maestro-worker-w217 --agent claude");
    },
    30000
  );

  it("outside a herdr pane, or with no herdr, nothing is relayed and nothing is printed", () => {
    expect(launch(["run", "--name", "w217", ".claude/maestro-tasks/217-x.md"], { RUN_EXIT: "2" }).status).toBe(2);
    expect(herdrCalls()).toEqual([]);
    const r = launch(["run", "--name", "w217", ".claude/maestro-tasks/217-x.md"], { HERDR_PANE_ID: "p_3" }, false);
    expect(r.status).toBe(0);
    expect(herdrCalls()).toEqual([]);
    expect(r.stdout + r.stderr).not.toMatch(/herdr/i);
  });

  it("a state path that cannot be removed never fails the launch: the worker's exit code stands and the cleanup runs", () => {
    expect(launch(["run", "--name", "w217", ".claude/maestro-tasks/217-x.md"], { HERDR_PANE_ID: "p_3" }).status).toBe(
      0
    );
    const cache = path.join(home, ".cache", "maestro", "workers");
    const keptDir = fs.readdirSync(cache).map((p) => path.join(cache, p, "w217"))[0]!;
    fs.writeFileSync(path.join(keptDir, "11111111-aaaa-bbbb-cccc-222222222222.jsonl"), "{}\n");
    const stateDir = path.join(keptDir, HERDR_STATE_FILE_NAME);
    fs.rmSync(stateDir, { force: true });
    fs.mkdirSync(path.join(stateDir, "inner"), { recursive: true });
    fs.rmSync(herdrLog, { force: true });
    const r = launch(["run", "--resume", "--name", "w217", ".claude/maestro-tasks/217-x.md"], {
      HERDR_PANE_ID: "p_3",
      RUN_EXIT: "3",
    });
    expect(r.status).toBe(3);
    // the finally block ran (it prints this for a failed resume) and nothing crashed
    expect(r.stderr).toContain("resume failed");
    expect(r.stderr).not.toMatch(/EISDIR|ENOTEMPTY|at .*\.cjs:\d+/);
    expect(herdrCalls()).toEqual([]);
  });
});
