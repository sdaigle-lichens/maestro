// `395`: 388's @test ended round 3 `HANDOFF: reviewer/test.3.md` (a channel path, not a label) and the
// hand-back gate (`275`) let it through. The pure judge always refused it; the hook let it through because
// it refused only once per run: after one refusal in the run, ANY later wrong hand-back went through. Now a
// different wrong label after a refusal is refused again, a channel path every time, at most
// MAX_HANDBACK_REFUSALS times a run. The REAL hook process over a temp project, a pinned HOME, nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  HANDBACK_REFUSAL_MARKER,
  addHandbackRefusal,
  isChannelPathLabel,
  judgeHandback,
  mayRefuseAgain,
  refusedHandbackIds,
  MAX_HANDBACK_REFUSALS,
} from "../../src/core/handback-gate.js";
import { handoffRoutes, routesFrom } from "../../src/core/handoff-routes.js";
import type { MaestroConfigV3, Workflow } from "../../src/core/types.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const SUBAGENT_LOG = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../plugins/maestro/scripts/maestro-subagent-log.js"
);

vi.setConfig({ testTimeout: 30_000 });

const here = path.dirname(fileURLToPath(import.meta.url));
const GATE = path.resolve(here, "../../../../plugins/maestro/scripts/maestro-handback-gate.js");
const SESS = "sess-395-aaaa";
const DEFECT = "FAIL: backend code (a test exposes a defect)";
const PATH_LABEL = "reviewer/test.3.md";

const agentNode = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const edge = (from: string, to: string, kind: "success" | "condition", label?: string) => ({
  from,
  to,
  kind,
  ...(label ? { label } : {}),
  sourceHandle: "bottom",
  targetHandle: "top",
});

/** The Backend workflow's test step as 388 ran it: success to @reviewer, a FAIL label back to @backend. */
function config(): MaestroConfigV3 {
  const agents = ["backend", "test", "reviewer"];
  return {
    version: 3,
    agents_available: agents,
    skills_available: [],
    workflow_instances: agents.map((a) => ({ name: a, agent: a, loaded_skills: [], referenced_skills: [] })),
    workflows: [
      {
        name: "Backend",
        nodes: agents.map((a, i) => agentNode(a, 100 * (i + 1))),
        edges: [
          edge("main-session", "backend", "success"),
          edge("backend", "test", "success"),
          edge("test", "reviewer", "success"),
          edge("test", "backend", "condition", DEFECT),
        ],
      },
    ],
    rules: [],
  } as unknown as MaestroConfigV3;
}

const routes = () => routesFrom(handoffRoutes(config().workflows as Workflow[], config().workflow_instances), "test");
const ACCEPTED = ["success", DEFECT, "blocked"];

// Transcript lines the stop hook reads (the 275 shapes): a call, its denial, a corrected call and its delivery.
const L = (o: unknown) => JSON.stringify(o) + "\n";
const tPrompt = (ts: string) =>
  L({ type: "user", promptId: "P1", timestamp: ts, message: { role: "user", content: "run the tests" } });
const tCall = (id: string, report: string, ts: string) =>
  L({
    type: "assistant",
    timestamp: ts,
    message: { content: [{ type: "tool_use", id, name: "SubagentHandback", input: { message: report } }] },
  });
const tDenied = (id: string, ts: string) =>
  L({
    type: "user",
    promptId: "P1",
    timestamp: ts,
    message: {
      role: "user",
      content: [
        { type: "tool_result", tool_use_id: id, is_error: true, content: `${HANDBACK_REFUSAL_MARKER} refused.` },
      ],
    },
  });
const tDelivered = (id: string, ts: string) =>
  L({
    type: "user",
    promptId: "P1",
    timestamp: ts,
    message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "Delivered." }] },
  });

describe("the channel-path label (395, pure)", () => {
  it("judgeHandback refuses `HANDOFF: reviewer/test.3.md`, naming every accepted label and that it is a path", () => {
    const v = judgeHandback({
      toolName: "SubagentHandback",
      toolInput: { message: `"verdict": "SUCCESS"\nHANDOFF: ${PATH_LABEL}` },
      agentType: "maestro:test",
      routes: routes(),
      workflow: "Backend",
    });
    expect(v.refuse).toBe(true);
    if (!v.refuse) return;
    expect(v.issue).toMatchObject({ kind: "unrouted", label: PATH_LABEL });
    for (const l of ACCEPTED) expect(v.reason).toContain(`- \`HANDOFF: ${l}\``);
    expect(v.reason).toContain(`\`${PATH_LABEL}\` is a channel file path, not a label`);
    expect(v.reason).not.toContain("only once per run");
  });

  it("isChannelPathLabel: a slashed token or a payload file name; never a workflow label", () => {
    for (const l of [PATH_LABEL, "reviewer/test.3", "test.3.md", "payload.json", "/abs/x.md"])
      expect(isChannelPathLabel(l), l).toBe(true);
    for (const l of ["success", DEFECT, "blocked", "done", "tests failed", "", null, undefined])
      expect(isChannelPathLabel(l), String(l)).toBe(false);
  });

  it("mayRefuseAgain: a first refusal, a different label, a path even repeated; never the same plain label or past the cap", () => {
    const mark = (label: string | null) => ({
      ts: "t",
      agent: "test",
      agent_id: "a1",
      run_since: 5,
      tool_use_id: "u1",
      label,
      kind: "unrouted",
    });
    expect(mayRefuseAgain(undefined, "a1", 5, "done")).toBe(true);
    const one = addHandbackRefusal(undefined, mark("done"));
    expect(mayRefuseAgain(one, "a1", 5, "done")).toBe(false); // the same plain label: let through (275)
    expect(mayRefuseAgain(one, "a1", 5, "Done ")).toBe(false);
    expect(mayRefuseAgain(one, "a1", 5, PATH_LABEL)).toBe(true); // a different label
    expect(mayRefuseAgain(one, "a1", 6, "done")).toBe(true); // another run
    const missing = addHandbackRefusal(undefined, mark(null));
    expect(mayRefuseAgain(missing, "a1", 5, null)).toBe(false);
    expect(mayRefuseAgain(missing, "a1", 5, PATH_LABEL)).toBe(true);
    let paths = addHandbackRefusal(undefined, mark(PATH_LABEL));
    expect(mayRefuseAgain(paths, "a1", 5, PATH_LABEL)).toBe(true); // a path, repeated
    for (let n = 1; n < MAX_HANDBACK_REFUSALS; n += 1)
      paths = addHandbackRefusal(paths, { ...mark(PATH_LABEL), tool_use_id: `u${n + 1}` });
    expect(paths.a1).toMatchObject({ count: MAX_HANDBACK_REFUSALS, tool_use_id: "u1" });
    expect(mayRefuseAgain(paths, "a1", 5, PATH_LABEL)).toBe(false); // the cap
    expect(mayRefuseAgain(paths, "a1", 5, "other")).toBe(false);
    expect(refusedHandbackIds(paths, "a1")).toEqual(["u1", "u2", "u3"]);
  });

  it("an earlier run's mark is replaced, not added to", () => {
    const a = addHandbackRefusal(undefined, {
      ts: "t",
      agent: "test",
      agent_id: "a1",
      run_since: 5,
      tool_use_id: "u1",
      label: "done",
      kind: "unrouted",
    });
    const b = addHandbackRefusal(a, { ...a.a1!, run_since: 6, tool_use_id: "u9", label: "x" });
    expect(b.a1).toMatchObject({ run_since: 6, count: 1, labels: ["x"], tool_use_id: "u9", tool_use_ids: ["u9"] });
  });
});

describe("maestro-handback-gate.js, the real hook (395)", () => {
  let tmp: string;
  let root: string;

  const sessDir = () => path.join(root, ".claude", "maestro_sessions", SESS);
  const statePath = () => path.join(sessDir(), "session.json");
  const readState = () => JSON.parse(fs.readFileSync(statePath(), "utf8"));

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-395-")));
    root = path.join(tmp, "proj");
    fs.mkdirSync(sessDir(), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify(config()));
    fs.writeFileSync(statePath(), JSON.stringify({ workflow: "Backend", generated_instances: [], run_id: null }));
    fs.appendFileSync(
      path.join(sessDir(), "log.jsonl"),
      JSON.stringify({ kind: "dispatch", ts: "2099-10-01T10:00:00.000Z", agent_id: "a1", agent: "test" }) + "\n"
    );
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  function gate(message: string, toolUseId: string) {
    const r = runScript([GATE], {
      input: JSON.stringify({
        cwd: root,
        session_id: SESS,
        hook_event_name: "PreToolUse",
        tool_name: "SubagentHandback",
        agent_type: "maestro:test",
        agent_id: "a1",
        tool_use_id: toolUseId,
        tool_input: { message },
      }),
      encoding: "utf8",
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SESS }),
    });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null;
  }
  const report = (label: string | null) =>
    `"verdict": "SUCCESS"\nAll green.${label === null ? "" : `\nHANDOFF: ${label}`}`;

  it("388: `HANDOFF: reviewer/test.3.md` after an earlier refusal in the run is refused, with every accepted label", () => {
    // Before 395 the first refusal used the run's only one, and this call went through.
    expect(gate(report(null), "h1")?.permissionDecision).toBe("deny");
    const out = gate(report(PATH_LABEL), "h2");
    expect(out?.permissionDecision).toBe("deny");
    const reason: string = out.permissionDecisionReason;
    expect(reason).toContain(`\`HANDOFF: ${PATH_LABEL}\``);
    for (const l of ACCEPTED) expect(reason).toContain(`- \`HANDOFF: ${l}\``);
    expect(readState().handback_refusals.a1).toMatchObject({
      count: 2,
      labels: ["", PATH_LABEL],
      tool_use_id: "h1",
      tool_use_ids: ["h1", "h2"],
    });
    expect(gate(report("success"), "h3")).toBeNull();
  });

  it("the channel path written again is refused again, up to the cap, then let through", () => {
    for (let n = 1; n <= MAX_HANDBACK_REFUSALS; n += 1)
      expect(gate(report(PATH_LABEL), `h${n}`)?.permissionDecision, `call ${n}`).toBe("deny");
    expect(gate(report(PATH_LABEL), "h9")).toBeNull();
  });

  it("a different plain wrong label after a refusal is refused; the same one again still goes through (275)", () => {
    expect(gate(report("done"), "h1")?.permissionDecision).toBe("deny");
    expect(gate(report("finished"), "h2")?.permissionDecision).toBe("deny");
    expect(gate(report("finished"), "h3")).toBeNull();
  });

  it("the stop hook reads a run with two refused calls (h1, h2): neither is the hand-back; a third correct call is", () => {
    expect(gate(report("done"), "h1")?.permissionDecision).toBe("deny");
    expect(gate(report(PATH_LABEL), "h2")?.permissionDecision).toBe("deny");
    expect(readState().handback_refusals.a1.tool_use_ids).toEqual(["h1", "h2"]);
    const transcript = path.join(tmp, "two-refused.jsonl");
    const T = "2099-10-01T10:00:01.000Z";
    fs.writeFileSync(
      transcript,
      tPrompt(T) +
        tCall("h1", "All green.\nHANDOFF: done", "2099-10-01T10:01:00.000Z") +
        tDenied("h1", "2099-10-01T10:01:01.000Z") +
        tCall("h2", `All green.\nHANDOFF: ${PATH_LABEL}`, "2099-10-01T10:02:00.000Z") +
        tDenied("h2", "2099-10-01T10:02:01.000Z")
    );
    const stopEnv = {
      ...pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SESS }),
      MAESTRO_HANDBACK_WAIT_MS: "400",
    };
    const stopInput = {
      cwd: root,
      session_id: SESS,
      hook_event_name: "SubagentStop",
      agent_type: "maestro:test",
      agent_id: "a1",
      agent_transcript_path: transcript,
    };
    const first = runScript([SUBAGENT_LOG], { input: JSON.stringify(stopInput), encoding: "utf8", env: stopEnv });
    expect(first.status, first.stderr).toBe(0);
    const st = readState();
    expect(st.pending_interim?.a1).toBeTruthy(); // no hand-back yet: an interim stop, not an unrouted one
    expect(st.handoff_issues ?? []).toEqual([]);
    const h1 = fs.readFileSync(path.join(sessDir(), "log.jsonl"), "utf8");
    expect(h1).not.toContain("unrouted");
    expect(h1).not.toContain(PATH_LABEL);

    // The corrected third call is the one the stop hook routes; its payload is written, as a success needs.
    const payload = path.join(root, ".claude", "channels", "session-sess-395", "reviewer", "test.1.md");
    fs.mkdirSync(path.dirname(payload), { recursive: true });
    fs.writeFileSync(payload, "{}\n");
    fs.appendFileSync(
      transcript,
      tCall("h3", "All green.\nHANDOFF: success", "2099-10-01T10:03:00.000Z") +
        tDelivered("h3", "2099-10-01T10:03:01.000Z")
    );
    const second = runScript([SUBAGENT_LOG], { input: JSON.stringify(stopInput), encoding: "utf8", env: stopEnv });
    expect(second.status, second.stderr).toBe(0);
    const handoffs = fs
      .readFileSync(path.join(sessDir(), "log.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l))
      .filter((e) => e.kind === "handoff" && e.agent_id === "a1");
    expect(handoffs.at(-1)).toMatchObject({ label: "success" });
    expect(handoffs.at(-1)?.interim).toBeFalsy();
    const issues = (readState().handoff_issues ?? []) as { kind: string; label?: string }[];
    expect(issues.filter((i) => i.kind === "unrouted")).toEqual([]); // no refused call is judged unrouted
    expect(issues.map((i) => i.label)).not.toContain("done");
    expect(issues.map((i) => i.label)).not.toContain(PATH_LABEL);
  });
});
