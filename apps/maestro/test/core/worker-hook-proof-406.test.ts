// `406`: the proof that Maestro's hooks run in a Docker worker. The first half gives the core module an injected
// process tree; the second runs the real start step, epic CLI and heartbeat hook against the committed bundle
// (/proc faked by test/helpers/proc-shim.cjs).

import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  commitStopRefusal,
  RECENT_TOOL_CALL_MS,
  startStepRefusal,
  startStepRefusalLine,
  writeStartMark,
  type HookProofDeps,
} from "../../src/core/worker-hook-proof.js";
import type { ProcessInfo } from "../../src/core/session-heartbeat.js";
import { SESSION_LOG_NAME, SESSION_START_MARK_NAME } from "../../src/core/session-paths.js";
import { hookProofEnv, PROOF_SESSION } from "../helpers/hook-proof.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { setupEpicRepo, TASK as EPIC_TASK, type EpicRepo } from "../helpers/worker-epic-189.js";

const SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const SID = "sess406aaaa";
const T0 = 1_800_000_000_000;

let tmp: string;
let root: string;
let dir: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "hook-proof-406-")));
  root = path.join(tmp, "proj");
  dir = path.join(root, ".claude", "maestro_sessions", SID);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, start_skills: { maestro: [], to_maestro_tasks: [] } })
  );
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** tini(1) > claude(20) > sh(30) > node; the caller's parent is the shell. */
const tree = (over: Record<number, ProcessInfo | null> = {}): Record<number, ProcessInfo | null> => ({
  1: { ppid: 0, name: "tini", startTime: "7" },
  20: { ppid: 1, name: "claude", startTime: "100" },
  30: { ppid: 20, name: "sh", startTime: "900" },
  ...over,
});

function deps(over: Partial<HookProofDeps> = {}, procs = tree()): HookProofDeps {
  let now = T0;
  return {
    env: { MAESTRO_WORKER_RUNTIME: "docker", CLAUDE_CODE_SESSION_ID: SID, CLAUDE_PROJECT_DIR: root },
    now: () => now,
    parentPid: 30,
    infoOf: (pid) => procs[pid] ?? null,
    bootId: () => "boot-a",
    sleep: (ms) => void (now += ms),
    ...over,
  };
}

const log = (...lines: object[]) =>
  fs.writeFileSync(path.join(dir, SESSION_LOG_NAME), lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
const call = (at: number, extra: object = {}) => ({
  ts: new Date(at).toISOString(),
  origin: "main",
  log: "Bash: x",
  ...extra,
});

describe("the start mark (406)", () => {
  it("written by this container's claude: the start step has nothing to say", () => {
    expect(writeStartMark(dir, deps())).toBe(true);
    expect(startStepRefusal(root, deps())).toBeNull();
  });

  it("is found when the command runs below another program", () => {
    writeStartMark(dir, deps());
    const below = tree({ 40: { ppid: 30, name: "node", startTime: "950" } });
    expect(startStepRefusal(root, deps({ parentPid: 40 }, below))).toBeNull();
  });

  it("missing: one line that says stop and report", () => {
    const line = startStepRefusal(root, deps())!;
    expect(line).toMatch(/^Step 1 — STOP/);
    expect(line).toContain("Report this to your manager");
    expect(line).not.toContain("\n");
  });

  it("written while the start step waits: accepted", () => {
    const d = deps();
    const sleep = d.sleep;
    let polls = 0;
    d.sleep = (ms) => {
      sleep(ms);
      if (++polls === 3) writeStartMark(dir, deps());
    };
    expect(startStepRefusal(root, d)).toBeNull();
  });

  const earlier: [string, Partial<HookProofDeps>, Record<number, ProcessInfo | null>][] = [
    [
      "same pids, another container start",
      {},
      tree({ 1: { ppid: 0, name: "tini", startTime: "9000" }, 20: { ppid: 1, name: "claude", startTime: "9100" } }),
    ],
    [
      "another claude pid",
      {},
      tree({
        20: null,
        21: { ppid: 1, name: "claude", startTime: "100" },
        30: { ppid: 21, name: "sh", startTime: "900" },
      }),
    ],
    ["the same pid reused by a later claude", {}, tree({ 20: { ppid: 1, name: "claude", startTime: "555" } })],
    ["another boot of the machine", { bootId: () => "boot-b" }, tree()],
  ];
  it.each(earlier)("left by an earlier container of the same session (%s): refused", (_name, over, procs) => {
    writeStartMark(dir, deps());
    log(call(T0));
    expect(startStepRefusal(root, deps(over, procs))).toMatch(/^Step 1 — STOP/);
    expect(commitStopRefusal(root, deps(over, procs))).toContain("no mark");
  });

  it("is not written, and never accepted, when an identifying fact cannot be read", () => {
    expect(writeStartMark(dir, deps({ bootId: () => null }))).toBe(false);
    expect(writeStartMark(dir, deps({}, tree({ 1: null })))).toBe(false);
    expect(writeStartMark(dir, deps({}, tree({ 20: { ppid: 1, name: "claude", startTime: null } })))).toBe(false);
    expect(fs.existsSync(path.join(dir, SESSION_START_MARK_NAME))).toBe(false);
    writeStartMark(dir, deps());
    expect(startStepRefusal(root, deps({ bootId: () => null }))).not.toBeNull();
    expect(startStepRefusal(root, deps({}, tree({ 1: null })))).not.toBeNull();
  });

  it.each(["", "null", "{", "[]", '{"pid":20}'])("an unusable mark file (%j) is a missing mark", (text) => {
    fs.writeFileSync(path.join(dir, SESSION_START_MARK_NAME), text);
    expect(startStepRefusal(root, deps())).not.toBeNull();
  });

  it("no session id, or a check that throws: refused", () => {
    writeStartMark(dir, deps());
    const env = { MAESTRO_WORKER_RUNTIME: "docker", CLAUDE_PROJECT_DIR: root };
    expect(startStepRefusal(root, deps({ env }))).not.toBeNull();
    const boom = () => {
      throw new Error("two\nlines");
    };
    const line = startStepRefusal(root, deps({ bootId: boom }))!;
    expect(line).toContain("two lines");
    expect(line).not.toContain("\n");
    expect(startStepRefusalLine("a\n b")).not.toContain("\n");
  });
});

describe("the commit stop's recent tool call (406)", () => {
  // The mark is an hour old, as in a worker that has been building.
  beforeEach(() => void writeStartMark(dir, deps({ now: () => T0 - 3_600_000 })));

  it("a tool call moments ago: nothing to say", () => {
    log(call(T0 - 1_000));
    expect(commitStopRefusal(root, deps())).toBeNull();
  });

  it("a good mark but no log, an empty log or only a stale line: refused, with the way out", () => {
    expect(commitStopRefusal(root, deps())).toContain("no tool call");
    log();
    expect(commitStopRefusal(root, deps())).toContain("no tool call");
    log(call(T0 - RECENT_TOOL_CALL_MS - 1));
    const why = commitStopRefusal(root, deps())!;
    expect(why).toContain("once more, alone");
    expect(why).toContain("Report this to your manager");
  });

  it("lines no tool-call hook wrote prove nothing", () => {
    log(
      call(T0, { kind: "phase" }),
      call(T0, { kind: "handoff" }),
      { ts: new Date(T0).toISOString() },
      call(T0 + 60_000)
    );
    fs.appendFileSync(path.join(dir, SESSION_LOG_NAME), "not json\nnull\n");
    expect(commitStopRefusal(root, deps())).toContain("no tool call");
  });

  it("a fresh line older than this container's start mark proves nothing", () => {
    log(call(T0 - 10_000));
    writeStartMark(dir, deps({ now: () => T0 - 5_000 }));
    expect(commitStopRefusal(root, deps())).toContain("no tool call");
    log(call(T0 - 10_000), call(T0 - 1_000));
    expect(commitStopRefusal(root, deps())).toBeNull();
  });
});

describe("the host (406)", () => {
  it.each([undefined, "", "host"])(
    "runtime %j: both checks answer null and read nothing, no mark is written",
    (runtime) => {
      const boom = () => {
        throw new Error("read on the host");
      };
      const d = deps({ env: { MAESTRO_WORKER_RUNTIME: runtime }, infoOf: boom, bootId: boom, now: boom });
      expect(startStepRefusal(root, d)).toBeNull();
      expect(commitStopRefusal(root, d)).toBeNull();
      expect(writeStartMark(dir, d)).toBe(false);
    }
  );
});

describe("the real scripts (406)", () => {
  const run = (script: string, args: string[], env: Record<string, string>, input?: string) =>
    runScript([path.join(SCRIPTS, script), ...args], {
      cwd: root,
      encoding: "utf8",
      input,
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, ...env }),
    });
  const DOCKER = { MAESTRO_WORKER_RUNTIME: "docker" };

  describe("the start step", () => {
    it("no mark: exit 0, the one stop line, nothing on stderr, even with no start skills", () => {
      const r = run("maestro-step1-gates.cjs", [], {
        ...hookProofEnv(root, PROOF_SESSION, { mark: false }),
        ...DOCKER,
      });
      expect([r.status, r.stderr]).toEqual([0, ""]);
      expect(r.stdout).toMatch(/^Step 1 — STOP: .*Report this to your manager.*\n$/);
    });

    it("with the mark, the output is the host's byte for byte; --for to_maestro_tasks is never checked", () => {
      const host = run("maestro-step1-gates.cjs", [], {});
      expect(host.stdout).not.toContain("STOP");
      expect(run("maestro-step1-gates.cjs", [], { ...hookProofEnv(root), ...DOCKER })).toEqual(host);
      const tasks = ["--for", "to_maestro_tasks"];
      expect(run("maestro-step1-gates.cjs", tasks, DOCKER)).toEqual(run("maestro-step1-gates.cjs", tasks, {}));
    });

    it("a lib without the check: the script's own stop line in a container, today's line on the host", () => {
      const scripts = path.join(root, ".claude", "scripts");
      fs.mkdirSync(scripts, { recursive: true });
      const copy = path.join(scripts, "maestro-step1-gates.cjs");
      fs.copyFileSync(path.join(SCRIPTS, "maestro-step1-gates.cjs"), copy);
      const at = (env: Record<string, string>) =>
        runScript([copy], { cwd: root, encoding: "utf8", env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, ...env }) });
      const r = at(DOCKER);
      expect([r.status, r.stderr]).toEqual([0, ""]);
      expect(r.stdout).toMatch(/^Step 1 — STOP: .*could not run.*\n$/);
      expect(at({}).stdout).not.toContain("STOP");
    });
  });

  describe.each(["approval-check", "approval-request"])("%s", (command) => {
    const ask = (stop: string, env: Record<string, string>) =>
      run(
        "maestro-epic.cjs",
        [command, "--task", "406-x.md", "--stop", stop, "--commit", "abc1234", "--from", "w"],
        env
      );
    const REFUSED = "not proven to run in this Docker worker";

    it.each([
      ["no proof at all", { mark: false, toolCallAge: null }],
      ["a tool call but no start mark", { mark: false }],
      ["a good start mark but no tool-call line", { toolCallAge: null }],
      ["a good start mark and a stale line", { toolCallAge: RECENT_TOOL_CALL_MS + 60_000 }],
    ])("commit stop, %s: refused before any other answer", (_name, proof) => {
      const r = ask("commit", { ...hookProofEnv(root, PROOF_SESSION, proof), ...DOCKER });
      expect(r.status).toBe(1);
      expect(r.stdout).toBe("");
      expect(r.stderr).toContain(REFUSED);
    });

    it.each(["Commit", " commit ", "bogus"])(
      "a stop the check does not recognise (%j) is held to the commit stop's proof, with no proof: refused",
      (stop) => {
        const r = ask(stop, DOCKER);
        expect(r.status).toBe(1);
        expect(r.stdout).toBe("");
        expect(r.stderr).toContain(REFUSED);
      }
    );

    it("the proofs present, or another stop: answered as before", () => {
      expect(ask("commit", { ...hookProofEnv(root), ...DOCKER }).stderr).not.toContain(REFUSED);
      expect(ask("merge", DOCKER).stderr).not.toContain(REFUSED);
      expect(ask("commit", {}).stderr).not.toContain(REFUSED);
    });
  });

  it("the session-start hook writes the mark in a container and none on the host", () => {
    const payload = JSON.stringify({ hook_event_name: "SessionStart", source: "startup", session_id: SID, cwd: root });
    const { NODE_OPTIONS } = hookProofEnv(root) as { NODE_OPTIONS: string };
    const mark = path.join(dir, SESSION_START_MARK_NAME);
    const hook = (env: Record<string, string>) =>
      expect(run("maestro-session-heartbeat.js", [], { NODE_OPTIONS, ...env }, payload).status).toBe(0);
    hook({});
    expect(fs.existsSync(mark)).toBe(false);
    hook(DOCKER);
    expect(JSON.parse(fs.readFileSync(mark, "utf8"))).toMatchObject({ initStartTime: "7", bootId: "test-boot-id" });
  });
});

// `406`: the same checks, fed by the product's own writers in the order a worker runs them: the session-start hook
// writes the mark, the PreToolUse session-log hook writes the line, then the commands read both. Nothing is written
// by hand here, so a change to the real line's shape or to the mark's writer is seen.
describe("the real writers, in the order a worker runs them (406)", () => {
  const SHIM = path.resolve(__dirname, "../helpers/proc-shim.cjs");
  const CONTAINER = {
    MAESTRO_WORKER_RUNTIME: "docker",
    CLAUDE_CODE_SESSION_ID: SID,
    NODE_OPTIONS: `--require ${JSON.stringify(SHIM)}`,
  };
  const REFUSED = "not proven to run in this Docker worker";
  // A real spawn, not runScript: the proof checks the process tree above the script (process.ppid), and the
  // in-process runner would give the step and the epic CLI a parent other than the hook's, so the mark would
  // belong to a different process than the one checking it.
  const runIn = (script: string, args: string[], env: Record<string, string>, input?: string) => {
    const r = spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], {
      cwd: root,
      encoding: "utf8",
      input,
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, ...env }),
    });
    return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
  };
  const epicCheck = (env: Record<string, string>) =>
    runIn(
      "maestro-epic.cjs",
      ["approval-check", "--task", "406-x.md", "--stop", "commit", "--commit", "abc1234", "--from", "w"],
      env
    );
  const logLines = () =>
    fs
      .readFileSync(path.join(dir, SESSION_LOG_NAME), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>);

  it("the start hook's mark and the session log's own line satisfy both checks, and the commit check answers as on the host", () => {
    const start = { hook_event_name: "SessionStart", source: "startup", session_id: SID, cwd: root };
    expect(runIn("maestro-session-heartbeat.js", [], CONTAINER, JSON.stringify(start)).status).toBe(0);
    expect(fs.existsSync(path.join(dir, SESSION_START_MARK_NAME))).toBe(true);

    const step = runIn("maestro-step1-gates.cjs", [], CONTAINER);
    expect([step.status, step.stderr]).toEqual([0, ""]);
    expect(step.stdout).not.toContain("STOP");

    const call = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git status" } };
    const tool = runIn(
      "maestro-session-log.js",
      [],
      CONTAINER,
      JSON.stringify({ ...call, session_id: SID, cwd: root })
    );
    expect(tool.status).toBe(0);
    // The start step wrote its own `kind: "phase"` line first; the check must count only the tool-call line.
    expect(logLines()).toHaveLength(2);
    expect(logLines()[0]).toMatchObject({ kind: "phase", phase: "step1_gates" });
    expect(logLines()[1]).toMatchObject({ origin: "main_session", log: "Bash(git status)" });
    expect(logLines()[1]).not.toHaveProperty("kind");

    const contained = epicCheck(CONTAINER);
    const host = epicCheck({});
    expect(contained.stderr).not.toContain(REFUSED);
    expect([contained.status, contained.stdout]).toEqual([host.status, host.stdout]);
  });

  it("a mark left by an earlier container of the same session, with a newer tool-call line, is refused by both checks", () => {
    writeStartMark(dir, deps({ now: () => T0 - 3_600_000 }, tree({ 1: { ppid: 0, name: "tini", startTime: "9000" } })));
    log(call(Date.now()));
    const step = runIn("maestro-step1-gates.cjs", [], CONTAINER);
    expect(step.stderr).toBe("");
    expect(step.stdout).toMatch(/^Step 1 — STOP: .*Report this to your manager/);
    const check = epicCheck(CONTAINER);
    expect(check.status).toBe(1);
    expect(check.stdout).toBe("");
    expect(check.stderr).toContain(REFUSED);
    expect(check.stderr).toContain("left no mark");
  });
});

// `406`: a refused worker's way out. The start-step line names a report command; run exactly that, in the refused
// worker's own worktree, with no mark and no tool-call line, and it must file the report.
describe("a refused worker's own way out (406)", () => {
  let etmp: string;
  let epic: EpicRepo;
  beforeAll(async () => {
    etmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "hook-proof-406-report-")));
    epic = await setupEpicRepo(etmp);
  }, 120_000);
  afterAll(() => fs.rmSync(etmp, { recursive: true, force: true }));

  it("the command the refusal names files the report in a container with no proof", () => {
    const env = pinnedEnv(epic.home, {
      CLAUDE_PROJECT_DIR: epic.wt,
      MAESTRO_APPROVALS_DIR: epic.approvals,
      MAESTRO_WORKER_RUNTIME: "docker",
    });
    const step = runScript([path.join(epic.wt, ".claude", "scripts", "maestro-step1-gates.cjs")], {
      cwd: epic.wt,
      encoding: "utf8",
      env,
    });
    expect(step.stdout).toMatch(/^Step 1 — STOP/);
    expect(step.stdout).toContain(
      "`node .claude/scripts/maestro-epic.cjs report --task <task file> --file <that file>`"
    );

    const reportFile = path.join(etmp, "refused-report.md");
    fs.writeFileSync(reportFile, "# refused worker\nhooks not proven; reporting to the manager.\n");
    const r = runScript(
      [
        path.join(epic.wt, ".claude", "scripts", "maestro-epic.cjs"),
        "report",
        "--task",
        EPIC_TASK,
        "--file",
        reportFile,
      ],
      { cwd: epic.wt, encoding: "utf8", env }
    );
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("written to");
  });
});
