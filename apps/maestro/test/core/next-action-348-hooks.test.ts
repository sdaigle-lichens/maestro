// `348` (QA gap fill): the hook-level cases the backend's unit file does not reach. Through the REAL
// installed scripts (maestro-next-action.cjs on UserPromptSubmit, maestro-subagent-log.cjs on
// SubagentStart / SubagentStop, maestro-task-status.cjs, maestro-set-session-workflow.cjs) against
// temp projects, a temp HOME and a pinned session id. Nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { buildPlan } from "../../src/core/plan.js";
import type { MaestroConfigV3, SessionPlan } from "../../src/core/types.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

vi.setConfig({ testTimeout: 60_000 });

const SESS = "sess-348-qa-bbbb";
const SCOPE = "session-sess-348"; // channelScopeOf(cwd, session id)

const agentNode = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const success = (from: string, to: string) => ({
  from,
  to,
  kind: "success",
  sourceHandle: "bottom",
  targetHandle: "top",
});

const baseWorkflowNodes = () => [
  agentNode("backend", 100),
  { id: "manager_review-1", type: "manager_review", position: { x: 0, y: 150 } },
  agentNode("test", 200),
  { id: "human_review-1", type: "human_review", position: { x: 0, y: 250 } },
  agentNode("scribe", 300),
];
const cfg = {
  version: 3,
  agents_available: ["backend", "test", "scribe"],
  skills_available: [],
  workflow_instances: ["backend", "test", "scribe"].map((n) => ({
    name: n,
    agent: n,
    loaded_skills: [],
    referenced_skills: [],
  })),
  workflows: [
    {
      name: "feature",
      nodes: baseWorkflowNodes(),
      edges: [
        success("main-session", "backend"),
        success("backend", "manager_review-1"),
        success("manager_review-1", "test"),
        success("test", "human_review-1"),
        success("human_review-1", "scribe"),
        {
          from: "test",
          to: "backend",
          kind: "condition",
          label: "tests failed",
          sourceHandle: "right",
          targetHandle: "top",
        },
      ],
    },
    {
      // A cold-review condition edge on backend: its label carries the command that decides it (346).
      name: "cold",
      nodes: [agentNode("backend", 100), agentNode("test", 200), agentNode("scribe", 300)],
      edges: [
        success("main-session", "backend"),
        success("backend", "test"),
        success("test", "scribe"),
        {
          from: "backend",
          to: "scribe",
          kind: "condition",
          label: "cold review, and `node scripts/guard-diff-check.mjs`",
          sourceHandle: "right",
          targetHandle: "top",
        },
      ],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

let tmp: string;
let home: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-348-qa-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function projectScript(root: string, name: string, args: string[], input?: unknown) {
  const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: home, CLAUDE_CODE_SESSION_ID: SESS };
  const r = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    encoding: "utf8",
    env,
    ...(input !== undefined ? { input: JSON.stringify(input) } : {}),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const sessionDir = (root: string) => path.join(root, ".claude", "maestro_sessions", SESS);
const readState = (root: string) => {
  const f = path.join(sessionDir(root), "session.json");
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
};
const writeState = (root: string, s: unknown) =>
  fs.writeFileSync(path.join(sessionDir(root), "session.json"), JSON.stringify(s, null, 2));
const plan = (root: string): SessionPlan => readState(root).plan;
const statusOf = (root: string, label: string) => plan(root).steps.filter((s) => s.label === label)[0]?.status;

async function installedWith(name: string, c: MaestroConfigV3): Promise<string> {
  return fromTemplate(name, path.join(tmp, "repo"), async (root) => {
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, c);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "report-defaults.sqlite"),
      path.join(path.dirname(root), "project-tags.sqlite"),
      path.join(path.dirname(root), "handoff-defaults.sqlite")
    );
  });
}

async function recorded(workflow = "feature"): Promise<string> {
  const root = await installedWith(`installed-348-qa-${workflow}`, cfg);
  const r = projectScript(root, "maestro-set-session-workflow.cjs", [workflow]);
  expect(r.code, r.stderr).toBe(0);
  return root;
}

/** Replace the recorded plan with one built from explicit labels (a plan the workflow alone would not give). */
function setPlan(root: string, labels: string[]) {
  const st = readState(root);
  st.plan = buildPlan(labels, new Date().toISOString());
  writeState(root, st);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function start(root: string, agent: string, id: string) {
  await sleep(5); // each dispatch gets its own millisecond: the run key's second half
  const r = projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStart",
    agent_type: agent,
    agent_id: id,
  });
  expect(r.code, r.stderr).toBe(0);
  for (const receiver of ["backend", "test", "scribe"]) {
    if (receiver === agent) continue;
    const f = path.join(root, ".claude", "channels", SCOPE, receiver, `${agent}.1.md`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, "{}\n");
  }
}

const stop = (root: string, agent: string, id: string, message: string, transcript?: string) =>
  projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStop",
    agent_type: agent,
    agent_id: id,
    last_assistant_message: message,
    ...(transcript ? { agent_transcript_path: transcript } : {}),
  });

/** The UserPromptSubmit hook as Claude Code runs it: the report text is the prompt. */
const promptFor = (id: string, message: string) => `<agent-message from="${id}">${message}</agent-message>`;
const report = (root: string, id: string, message: string, transcriptPath?: string) =>
  projectScript(root, "maestro-next-action.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "UserPromptSubmit",
    prompt: promptFor(id, message),
    ...(transcriptPath ? { transcript_path: transcriptPath } : {}),
  });

const lastLine = (stdout: string) => stdout.trim().split("\n").pop() ?? "";
const actionLine = (r: { stdout: string }): string => {
  if (!r.stdout.trim()) return "";
  return lastLine(JSON.parse(r.stdout).hookSpecificOutput.additionalContext);
};

const OK = '"verdict": "SUCCESS"\nHANDOFF: success';

// Transcript fixtures (dated far ahead, so every entry reads as written after the dispatch).
const L = (o: unknown) => JSON.stringify(o) + "\n";
const userPrompt = (promptId: string, text: string, ts: string) =>
  L({ type: "user", promptId, timestamp: ts, message: { role: "user", content: text } });
const handbackCall = (report: string, ts: string) =>
  L({
    type: "assistant",
    timestamp: ts,
    message: { content: [{ type: "tool_use", id: "h", name: "SubagentHandback", input: { message: report } }] },
  });
const toolResult = (promptId: string, ts: string) =>
  L({
    type: "user",
    promptId,
    timestamp: ts,
    message: { role: "user", content: [{ type: "tool_result", tool_use_id: "h", content: "Delivered." }] },
  });

describe("cold review round 2 (348): a quoted same-kind envelope does not cut the outer report", () => {
  it("A quotes C's <agent-message> with a fail label and ends HANDOFF: success; A is done, no loop-back", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    await start(root, "test", "c1");
    const quoted =
      '"verdict": "SUCCESS"\nquoting C: <agent-message from="c1">HANDOFF: tests failed</agent-message>\nHANDOFF: success';
    const r = report(root, "b1", quoted);
    expect(statusOf(root, "@backend")).toBe("done");
    expect(plan(root).loopbacks ?? 0).toBe(0);
    expect(statusOf(root, "@test")).toBe("pending");
    expect(actionLine(r)).toMatch(/^STOP: manager review/);
  });

  it("the same with a quoted <task-notification> is a control: A is done, no loop-back", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    await start(root, "test", "c1");
    const quoted =
      '"verdict": "SUCCESS"\nquoting C: <task-notification><task-id>c1</task-id>HANDOFF: tests failed</task-notification>\nHANDOFF: success';
    report(root, "b1", quoted);
    expect(statusOf(root, "@backend")).toBe("done");
    expect(plan(root).loopbacks ?? 0).toBe(0);
  });
});

describe("a cut envelope is read from the agent's transcript (348)", () => {
  const ts = "2099-10-01T10:00:00.000Z";
  function agentTranscript(root: string, id: string, body: string) {
    // The main transcript sits at tmp/main-session.jsonl; the agent's at tmp/main-session/subagents/agent-<id>.jsonl.
    const main = path.join(tmp, "main-session.jsonl");
    const f = path.join(tmp, "main-session", "subagents", `agent-${id}.jsonl`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
    return { main, root };
  }

  it("an unclosed envelope is judged from the hand-back in the agent transcript", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    const { main } = agentTranscript(
      root,
      "b1",
      userPrompt("P1", "implement it", ts) + handbackCall(OK, ts) + toolResult("P1", ts)
    );
    const r = projectScript(root, "maestro-next-action.cjs", [], {
      cwd: root,
      session_id: SESS,
      hook_event_name: "UserPromptSubmit",
      prompt: '<agent-message from="b1">"verdict": "SUC', // cut: no closing tag
      transcript_path: main,
    });
    expect(statusOf(root, "@backend")).toBe("done");
    expect(actionLine(r)).toMatch(/^STOP: manager review/);
  });

  it("a cut envelope with no hand-back in the transcript settles nothing", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    const { main } = agentTranscript(root, "b1", userPrompt("P1", "implement it", ts));
    const r = projectScript(root, "maestro-next-action.cjs", [], {
      cwd: root,
      session_id: SESS,
      hook_event_name: "UserPromptSubmit",
      prompt: '<agent-message from="b1">"verdict": "SUC',
      transcript_path: main,
    });
    expect(r.stdout).toBe("");
    expect(statusOf(root, "@backend")).toBe("pending");
  });
});

describe("the hook's next line for each behaviour-table case (348)", () => {
  it("NEXT: Task @test when the next agent step has no prior run (via next after a review stop)", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    expect(actionLine(report(root, "b1", OK))).toMatch(/^STOP: manager review \(round 1\)/);
    projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    const n = projectScript(root, "maestro-task-status.cjs", ["next"]);
    expect(lastLine(n.stdout)).toBe("NEXT: Task @test");
  });

  it("NEXT: Skill /x on a skill step, then plan-step it", async () => {
    const root = await recorded();
    setPlan(root, ["@backend", "/maestro:confidence-check", "@test"]);
    await start(root, "backend", "b1");
    expect(actionLine(report(root, "b1", OK))).toBe(
      'NEXT: Skill /maestro:confidence-check — then plan-step "/maestro:confidence-check" done'
    );
  });

  it("RUN: a cold-review condition edge names its command and the edge it takes", async () => {
    const root = await installedWith("installed-348-qa-cold", cfg);
    const set = projectScript(root, "maestro-set-session-workflow.cjs", ["cold"]);
    expect(set.code, set.stderr).toBe(0);
    expect(plan(root).steps.map((s) => s.label)).toEqual(["@backend", "@test", "@scribe"]);
    await start(root, "backend", "b1");
    expect(actionLine(report(root, "b1", OK))).toBe(
      'RUN: node scripts/guard-diff-check.mjs — then take the edge it names: "cold review, and `node scripts/guard-diff-check.mjs`" -> @scribe; otherwise NEXT @test'
    );
    expect(statusOf(root, "@backend")).toBe("done");
  });

  it("ASK: a hand-back whose label the edges do not route is an open handoff problem", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    const r = report(root, "b1", '"verdict": "SUCCESS"\nHANDOFF: no such label');
    expect(actionLine(r)).toMatch(/^ASK: 1 handoff problem\(s\), first @backend /);
    expect(statusOf(root, "@backend")).toBe("pending");
  });

  it("ASK: two planned steps of one agent type are a plan_mismatch, never a guess", async () => {
    const root = await recorded();
    setPlan(root, ["@backend", "@test", "@backend"]);
    await start(root, "backend", "b1");
    const r = report(root, "b1", OK);
    expect(actionLine(r)).toMatch(/^ASK: \d+ handoff problem\(s\), first @backend plan_mismatch/);
    expect(statusOf(root, "@backend")).toBe("pending");
  });
});

describe("two parallel agents, hooks really interleaved (348)", () => {
  it.each([
    ["the test agent reports first", "t-first"],
    ["the backend agent reports first", "b-first"],
  ])("%s: both steps finish once and the last report reads NEXT: done", async (_n, order) => {
    const root = await recorded();
    setPlan(root, ["@backend", "@test"]);
    await start(root, "backend", "b1");
    await start(root, "test", "t1");
    if (order === "t-first") {
      expect(actionLine(report(root, "t1", OK))).toMatch(/^WAIT: @backend still running \(agent b1\)/);
      expect(statusOf(root, "@test")).toBe("done");
      expect(statusOf(root, "@backend")).toBe("pending");
      stop(root, "test", "t1", OK);
      stop(root, "backend", "b1", OK);
      expect(actionLine(report(root, "b1", OK))).toMatch(/^NEXT: done/);
    } else {
      expect(actionLine(report(root, "b1", OK))).toMatch(/^WAIT: @test still running \(agent t1\)/);
      expect(statusOf(root, "@backend")).toBe("done");
      stop(root, "backend", "b1", OK);
      stop(root, "test", "t1", OK);
      expect(actionLine(report(root, "t1", OK))).toMatch(/^NEXT: done/);
    }
    expect(statusOf(root, "@backend")).toBe("done");
    expect(statusOf(root, "@test")).toBe("done");
    expect(plan(root).loopbacks ?? 0).toBe(0);
    expect(Object.keys(readState(root).settled_runs ?? {})).toHaveLength(2);
  });
});

describe("cold review round 2 (348): same-class probes", () => {
  it("an outer task-notification quoting a same-kind task-notification with a fail label is judged on its own success label", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    await start(root, "test", "c1");
    projectScript(root, "maestro-next-action.cjs", [], {
      cwd: root,
      session_id: SESS,
      hook_event_name: "UserPromptSubmit",
      prompt:
        // `357`: the report is the <result> body only, so the outer notification carries one.
        "<task-notification><task-id>b1</task-id><result>quoting <task-notification><task-id>c1</task-id>HANDOFF: tests failed</task-notification> and HANDOFF: success</result></task-notification>",
    });
    expect(statusOf(root, "@backend")).toBe("done");
    expect(plan(root).loopbacks ?? 0).toBe(0);
  });

  it("an agent-message quoting a same-kind agent-message with a success label, then its own fail label, routes on the fail label only", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    await start(root, "test", "c1");
    report(
      root,
      "b1",
      '"verdict": "FAIL"\nquoting <agent-message from="c1">HANDOFF: success</agent-message>\nHANDOFF: tests failed'
    );
    // backend has no fail edge: its own label must not be taken from the quoted one, nor settle the step done
    expect(statusOf(root, "@backend")).toBe("pending");
    expect(plan(root).loopbacks ?? 0).toBe(0);
  });
});

describe("WAIT is narrowed to the next unfinished step (348)", () => {
  it("an agent running for a later step does not hide a review stop in front of it", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    expect(actionLine(report(root, "b1", OK))).toMatch(/^STOP: manager review \(round 1\)/);
    // test is after the manager review: its running dispatch must not stand in for the stop
    await start(root, "test", "t1");
    const n = projectScript(root, "maestro-task-status.cjs", ["next"]);
    expect(lastLine(n.stdout)).toMatch(/^STOP: manager review \(round 1\)/);
    expect(lastLine(n.stdout)).not.toMatch(/^WAIT:/);
  });
});
