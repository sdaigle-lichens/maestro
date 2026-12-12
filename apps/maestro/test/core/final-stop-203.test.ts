// `203` through the real code: the pure settleInterimStops (final flag), the real SubagentStop and
// `maestro-task-status.cjs handoff-issues [--final]` / `done` scripts installed into a temp project,
// and the orchestrator template and its rendered copy. Nothing mocked; HOME pinned and
// CLAUDE_CODE_SESSION_ID always set or deleted (never inherited), see test-maestro's
// references/hook-script-tests.md.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { recordInterimStop, settleInterimStops } from "../../src/core/interim-stop.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const REPO_ROOT = path.resolve(here, "../../../..");

vi.setConfig({ testTimeout: 30_000 });

const SESS = "sess-203-aaa";
const AGENT_ID = "t203stop";

// One agent, the final step of its path: nothing routes after it.
const cfg = {
  version: 3,
  agents_available: ["test"],
  skills_available: [],
  workflow_instances: [{ name: "test", agent: "test", loaded_skills: [], referenced_skills: [] }],
  workflows: [
    {
      name: "tests-only",
      nodes: [{ id: "test", type: "agent", instance: "test", position: { x: 0, y: 100 } }],
      edges: [{ from: "main-session", to: "test", kind: "success", sourceHandle: "bottom", targetHandle: "top" }],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

let tmp: string;
let home: string;
let root: string;

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-203-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  root = path.join(tmp, "repo");
  fs.mkdirSync(root, { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  writeConfig(root, cfg);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "report-defaults.sqlite"),
    path.join(tmp, "project-tags.sqlite"),
    path.join(tmp, "handoff-defaults.sqlite")
  );
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "002-b.md"), "# B\n\n## Blocked by\n\nNone\n");
  fs.writeFileSync(path.join(root, "app.txt"), "main\n");
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "add", "-A"], { cwd: root });
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "init"], { cwd: root });
  execFileSync("git", ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"], { cwd: root });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ── real hooks ────────────────────────────────────────────────────────────────────────────────────

function env(sessionId: string | null): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: root,
    HOME: home,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  if (sessionId === null) delete e.CLAUDE_CODE_SESSION_ID;
  else e.CLAUDE_CODE_SESSION_ID = sessionId;
  return e;
}

function script(name: string, args: string[], input?: unknown, sessionId: string | null = SESS) {
  const r = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    encoding: "utf8",
    env: env(sessionId),
    ...(input !== undefined ? { input: JSON.stringify(input) } : {}),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const cli = (args: string[]) => script("maestro-task-status.cjs", args);

const L = (o: unknown) => JSON.stringify(o) + "\n";
const userPrompt = (ts: string) =>
  L({ type: "user", promptId: "P1", timestamp: ts, message: { role: "user", content: "run the tests" } });
const assistantText = (text: string, ts: string) =>
  L({ type: "assistant", timestamp: ts, message: { content: [{ type: "text", text }] } });
const handbackCall = (report: string, ts: string) =>
  L({
    type: "assistant",
    timestamp: ts,
    message: { content: [{ type: "tool_use", id: "h", name: "SubagentHandback", input: { message: report } }] },
  });
const toolResult = (ts: string) =>
  L({
    type: "user",
    promptId: "P1",
    timestamp: ts,
    message: { role: "user", content: [{ type: "tool_result", tool_use_id: "h", content: "Delivered." }] },
  });

// Dated far ahead so every entry reads as written after the hook's own dispatch (see 153).
const interimBody = () =>
  userPrompt("2099-12-01T10:00:00.000Z") +
  assistantText("Test run started in the background; waiting for it.", "2099-12-01T10:00:00.000Z");

const transcript = (name: string) => path.join(tmp, name);

function dispatch() {
  return script("maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStart",
    agent_type: "test",
    agent_id: AGENT_ID,
  });
}

function stopWith(body: string, name: string) {
  const file = transcript(name);
  fs.writeFileSync(file, body);
  return script("maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStop",
    agent_type: "test",
    agent_id: AGENT_ID,
    agent_transcript_path: file,
  });
}

const sessionFile = () => path.join(root, ".claude", "maestro_sessions", SESS, "session.json");
const readState = () => JSON.parse(fs.readFileSync(sessionFile(), "utf8"));
const pendingCount = () => Object.keys(readState().pending_interim ?? {}).length;

// ── 1. settleInterimStops (pure) ──────────────────────────────────────────────────────────────────

const NOW = "2099-12-01T11:00:00.000Z";
const fresh = () =>
  recordInterimStop(undefined, {
    ts: "2099-12-01T10:00:00.000Z",
    agent: "test",
    agent_id: "a1",
    transcript_path: "/x/t.jsonl",
  });

describe("203: settleInterimStops with the final flag", () => {
  it("final=true promotes a never-judged pending stop to a missing issue", () => {
    const r = settleInterimStops(fresh(), NOW, undefined, true);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toMatchObject({ kind: "missing", agent: "test", agent_id: "a1", label: null });
    expect(r.issues[0].message).toContain("was never resumed, so that stop was its final one");
    expect(r.pending).toEqual({});
    expect(r.settled).toHaveLength(1);
    expect(r.settled[0].as).toBe("missing");
  });

  it("final=false leaves a fresh stop pending, marked seen, with no issue (unchanged behaviour)", () => {
    const r = settleInterimStops(fresh(), NOW, undefined, false);
    expect(r.issues).toEqual([]);
    expect(r.settled).toEqual([]);
    expect(r.pending.a1).toMatchObject({ agent_id: "a1", seen: true });
  });

  it("final=false still flags a stop already seen once, as before (the default path is not changed)", () => {
    const seen = { a1: { ...fresh().a1, seen: true } };
    const r = settleInterimStops(seen, NOW);
    expect(r.issues.map((i) => i.kind)).toEqual(["missing"]);
  });

  it("an empty or absent pending map yields nothing, final or not", () => {
    for (const final of [true, false]) {
      expect(settleInterimStops({}, NOW, undefined, final)).toEqual({ issues: [], pending: {}, settled: [] });
      expect(settleInterimStops(undefined, NOW, undefined, final)).toEqual({ issues: [], pending: {}, settled: [] });
    }
  });

  it("a late hand-back that landed (valid) is not flagged, even when final=true", () => {
    const r = settleInterimStops(fresh(), NOW, () => ({ issue: null, message: "HANDOFF: success" }), true);
    expect(r.issues).toEqual([]);
    expect(r.pending).toEqual({});
    expect(r.settled).toHaveLength(1);
    expect(r.settled[0]).toMatchObject({ as: "late_handback", label: "success", issue: null });
  });

  it("a late hand-back that landed with a judged problem is reported as that problem, not as missing", () => {
    const issue = { kind: "unrouted", verdict: null, label: "partial", message: "no route" };
    const r = settleInterimStops(fresh(), NOW, () => ({ issue, message: "HANDOFF: partial" }), true);
    expect(r.issues.map((i) => i.kind)).toEqual(["unrouted"]);
    expect(r.settled[0].as).toBe("late_handback");
  });
});

// ── 2 + 3. handoff-issues on the real hooks ───────────────────────────────────────────────────────

describe("203: handoff-issues --final on the real SubagentStop", () => {
  it("a lone final-step stop with no HANDOFF line: a plain handoff-issues holds it, --final flags it as missing", () => {
    expect(dispatch().code).toBe(0);
    const stop = stopWith(interimBody(), "t203-final.jsonl");
    expect(stop.code, stop.stderr).toBe(0);
    expect(pendingCount()).toBe(1);

    const held = cli(["handoff-issues"]);
    expect(held.code, held.stderr).toBe(0);
    expect(held.stdout).toContain("not flagged yet");
    expect(held.stdout).not.toContain("was never resumed");
    expect(pendingCount()).toBe(1); // held, not yet flagged

    const flagged = cli(["handoff-issues", "--final"]);
    expect(flagged.code, flagged.stderr).toBe(0);
    expect(flagged.stdout).toContain("test");
    // The `missing` kind prints as "NO HANDOFF line" and names the final stop.
    expect(flagged.stdout).toContain("1 problem(s)");
    expect(flagged.stdout).toContain("test: NO HANDOFF line");
    expect(flagged.stdout).toContain("so that stop was its final one");
    expect(pendingCount()).toBe(0);
  });

  it("the --final flag is recorded durably: an interim_settled log line says missing HANDOFF", () => {
    dispatch();
    stopWith(interimBody(), "t203-log.jsonl");
    cli(["handoff-issues", "--final"]);
    const log = fs
      .readFileSync(path.join(root, ".claude", "maestro_sessions", SESS, "log.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    const settled = log.filter((e) => e.kind === "interim_settled");
    expect(settled).toHaveLength(1);
    expect(settled[0]).toMatchObject({ agent: "test", agent_id: AGENT_ID, settled_as: "missing" });
  });

  it("with no pending stop, handoff-issues --final prints no problems", () => {
    const r = cli(["handoff-issues", "--final"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("no problems recorded");
    expect(r.stdout).not.toContain("stopped without");
  });

  it("a late hand-back that lands before --final is not flagged, even with --final", () => {
    dispatch();
    stopWith(interimBody(), "t203-late.jsonl");
    // The hand-back reaches the transcript after the stop, dated after it and after the dispatch.
    const landed =
      interimBody() +
      handbackCall('{"verdict": "SUCCESS"}\nHANDOFF: success', "2099-12-01T10:30:00.000Z") +
      toolResult("2099-12-01T10:30:01.000Z");
    fs.writeFileSync(transcript("t203-late.jsonl"), landed);
    const r = cli(["handoff-issues", "--final"]);
    expect(r.code).toBe(0);
    expect(r.stdout.toLowerCase()).not.toContain("missing");
    expect(pendingCount()).toBe(0);
  });
});

// ── 4. done refuses while a stop is unflagged ────────────────────────────────────────────────────

describe("203: done refuses while pending_interim is non-empty", () => {
  it("refuses with a non-zero exit, names the agent and the exact --final command", () => {
    dispatch();
    stopWith(interimBody(), "t203-done.jsonl");
    expect(pendingCount()).toBe(1);

    const r = cli(["done", "002-b.md"]);
    expect(r.code).toBe(1);
    expect(r.stdout).toContain("done REFUSED");
    expect(r.stdout).toContain("test");
    expect(r.stdout).toContain("node .claude/scripts/maestro-task-status.cjs handoff-issues --final");
    expect(r.stdout).toContain("stopped without a HANDOFF line");
  });

  it("refused done writes nothing: the pending stop stays and the task is not marked done", () => {
    dispatch();
    stopWith(interimBody(), "t203-nowrite.jsonl");
    const before = fs.readFileSync(sessionFile(), "utf8");
    expect(cli(["done", "002-b.md"]).code).toBe(1);
    expect(fs.readFileSync(sessionFile(), "utf8")).toBe(before);
  });

  it("succeeds once the stop is flagged by handoff-issues --final (the refusal is the pending stop, not the task)", () => {
    dispatch();
    stopWith(interimBody(), "t203-ok.jsonl");
    expect(cli(["done", "002-b.md"]).code).toBe(1);
    cli(["handoff-issues", "--final"]);
    const ok = cli(["done", "002-b.md"]);
    expect(ok.code, ok.stdout + ok.stderr).toBe(0);
  });

  it("ordering: the unfinished-plan refusal is checked first, so a plan with a pending step names the plan", () => {
    dispatch();
    stopWith(interimBody(), "t203-order.jsonl");
    cli(["plan", "@test", "@reviewer"]);
    const r = cli(["done", "002-b.md"]);
    expect(r.code).toBe(1);
    expect(r.stdout).toContain("unfinished step(s)");
    expect(r.stdout).not.toContain("stopped without a HANDOFF line");
    expect(pendingCount()).toBe(1); // still unflagged: the plan check ran first and stopped there
  });
});

// ── 5. the template and its rendered copy ────────────────────────────────────────────────────────

const TEMPLATE = path.join(REPO_ROOT, "plugins", "maestro", "templates", "maestro", "SKILL.md");
const RENDERED = path.join(REPO_ROOT, ".claude", "skills", "maestro", "SKILL.md");

function agentStepLine(file: string): string {
  const line = fs
    .readFileSync(file, "utf8")
    .split("\n")
    .find((l) => l.startsWith("- `@<instance>`"));
  if (!line) throw new Error(`no agent-step line in ${file}`);
  return line;
}

describe("203: agent resolution wording in the template and the rendered orchestrator", () => {
  for (const [label, file] of [
    ["template", TEMPLATE],
    ["rendered", RENDERED],
  ] as const) {
    it(`${label}: project .claude/agents/<name>.md first, maestro:<name> only as fallback, never forced`, () => {
      const step = agentStepLine(file);
      expect(step).toContain("`.claude/agents/<name>.md`");
      expect(step).toContain('`subagent_type: "<name>"`');
      expect(step).toContain("`maestro:<name>`");
      expect(step).toContain("Never send the plugin's agent when the project has its own");
      expect(step).toContain("never forced to `maestro:<name>`");
      expect(step).toContain("`general-purpose`");
      expect(step).toContain("`<plugin>:<agent>`");
    });
  }

  it("the rendered STEPS agent line is the template's, word for word", () => {
    expect(agentStepLine(RENDERED)).toBe(agentStepLine(TEMPLATE));
  });

  it("both copies tell the orchestrator to run handoff-issues --final after the last agent step", () => {
    for (const file of [TEMPLATE, RENDERED]) {
      const text = fs.readFileSync(file, "utf8");
      expect(text).toContain("node .claude/scripts/maestro-task-status.cjs handoff-issues --final");
      expect(text).toContain("the LAST agent step of the path");
      expect(text).toContain("never continue silently");
    }
  });
});
