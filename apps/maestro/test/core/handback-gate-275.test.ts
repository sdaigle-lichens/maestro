// `275`: the hand-back gate. A workflow subagent whose hand-back ends with a label its step cannot route
// (or has no HANDOFF line, or pairs FAIL with success) is refused once, at the call, with a reason that
// names the label written and every label the step accepts. Pure judgement first, then the REAL hook
// process over a temp project, then the stop hook and `handoff-issues` reading a refused call.
// Real files under os.tmpdir(), a pinned HOME, nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  acceptedLabels,
  clearHandbackRefusal,
  judgeHandback,
  recordHandbackRefusal,
  refusedHandbackIds,
  refusedThisRun,
  HANDBACK_REFUSAL_MARKER,
} from "../../src/core/handback-gate.js";
import { handoffRoutes, routesFrom } from "../../src/core/handoff-routes.js";
import { isHandbackCall, isInterimStop, landedHandback } from "../../src/core/handoff-label.js";
import { HOOK_REGISTRATIONS } from "../../src/core/hook-registrations.js";
import { runtimeAssets } from "../../src/core/install.js";
import type { MaestroConfigV3, Workflow } from "../../src/core/types.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

vi.setConfig({ testTimeout: 30_000 });

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(here, "../../../../plugins/maestro");
const PLUGIN_SCRIPTS = path.join(PLUGIN, "scripts");
const GATE = path.join(PLUGIN_SCRIPTS, "maestro-handback-gate.js");
const SUBAGENT_LOG = path.join(PLUGIN_SCRIPTS, "maestro-subagent-log.js");
const TASK_STATUS = path.join(PLUGIN_SCRIPTS, "maestro-task-status.cjs");
const SESS = "sess-275-aaaa";
const SCRIBE_PARTIAL = "PARTIAL: a code change or published plugin doc the scribe may not make";

const agentNode = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const edge = (from: string, to: string, kind: "success" | "condition", label?: string) => ({
  from,
  to,
  kind,
  ...(label ? { label } : {}),
  sourceHandle: "bottom",
  targetHandle: "top",
});

/** main-session → backend → test → scribe; test → backend on `tests failed`; scribe is terminal. */
function config(extraEdges: ReturnType<typeof edge>[] = [], extraAgents: string[] = []): MaestroConfigV3 {
  const agents = ["backend", "test", "scribe", ...extraAgents];
  return {
    version: 3,
    agents_available: agents,
    skills_available: [],
    workflow_instances: agents.map((a) => ({ name: a, agent: a, loaded_skills: [], referenced_skills: [] })),
    workflows: [
      {
        name: "feature",
        nodes: agents.map((a, i) => agentNode(a, 100 * (i + 1))),
        edges: [
          edge("main-session", "backend", "success"),
          edge("backend", "test", "success"),
          edge("test", "scribe", "success"),
          edge("test", "backend", "condition", "tests failed"),
          ...extraEdges,
        ],
      },
    ],
    rules: [],
  } as unknown as MaestroConfigV3;
}

const routesOf = (cfg: MaestroConfigV3, agent: string) =>
  routesFrom(handoffRoutes(cfg.workflows as Workflow[], cfg.workflow_instances), agent);

const judge = (cfg: MaestroConfigV3, agent: string, message: unknown, toolName = "SubagentHandback") =>
  judgeHandback({
    toolName,
    toolInput: typeof message === "string" ? { message } : message,
    agentType: agent,
    routes: routesOf(cfg, agent),
    workflow: "feature",
  });

// ── pure judgement ────────────────────────────────────────────────────────────────────────────────────

describe("judgeHandback (275, pure)", () => {
  const cfg = config();

  it("refuses `HANDOFF: done`, naming the label written and every accepted label", () => {
    const v = judge(cfg, "test", "All green.\nHANDOFF: done");
    expect(v.refuse).toBe(true);
    if (!v.refuse) return;
    expect(v.issue.kind).toBe("unrouted");
    expect(v.reason.startsWith(HANDBACK_REFUSAL_MARKER)).toBe(true);
    expect(v.reason).toContain("NOT delivered");
    expect(v.reason).toContain("`HANDOFF: done`");
    expect(v.reason).toContain('workflow "feature"');
    for (const l of ["success", "tests failed", "blocked"]) expect(v.reason).toContain(`- \`HANDOFF: ${l}\``);
    expect(v.reason).toContain("Call SubagentHandback again");
  });

  it("the accepted list: success, every condition label, then blocked", () => {
    expect(acceptedLabels(routesOf(cfg, "test"))).toEqual(["success", "tests failed", "blocked"]);
    expect(acceptedLabels(routesOf(cfg, "backend"))).toEqual(["success", "blocked"]);
  });

  // Live check (installed mode): a terminal step listed only `blocked`, steering the agent to a false
  // `HANDOFF: blocked`. `checkRoute` accepts `success` from every step, so the list must offer it.
  it("the last node of a multi-node path offers success, which ends the path", () => {
    expect(acceptedLabels(routesOf(cfg, "scribe"))).toEqual(["success", "blocked"]);
    expect(judge(cfg, "scribe", "HANDOFF: success").refuse).toBe(false);
    const v = judge(cfg, "scribe", "HANDOFF: done");
    expect(v.refuse).toBe(true);
    if (v.refuse)
      expect(v.reason).toContain("- `HANDOFF: success` (the work is done; this step ends the workflow's path)");
  });

  it("a single-node workflow (Review: only the reviewer) offers success", () => {
    const review = {
      version: 3,
      agents_available: ["reviewer"],
      skills_available: [],
      workflow_instances: [{ name: "reviewer", agent: "reviewer", loaded_skills: [], referenced_skills: [] }],
      workflows: [
        { name: "Review", nodes: [agentNode("reviewer", 100)], edges: [edge("main-session", "reviewer", "success")] },
      ],
      rules: [],
    } as unknown as MaestroConfigV3;
    const routes = routesOf(review, "reviewer");
    expect(acceptedLabels(routes)).toEqual(["success", "blocked"]);
    const v = judgeHandback({
      toolName: "SubagentHandback",
      toolInput: { message: "Looks fine.\nHANDOFF: done" },
      agentType: "maestro:reviewer",
      routes,
      workflow: "Review",
    });
    expect(v.refuse).toBe(true);
    if (v.refuse) {
      expect(v.reason).toContain("- `HANDOFF: success`");
      expect(v.reason).toContain("- `HANDOFF: blocked`");
    }
  });

  it("every listed label is one the gate lets through (one source)", () => {
    const multi = config(
      [
        edge("scribe", "backend", "condition", `${SCRIBE_PARTIAL} (backend)`),
        edge("scribe", "frontend", "condition", `${SCRIBE_PARTIAL} (frontend)`),
      ],
      ["frontend"]
    );
    for (const c of [cfg, multi])
      for (const agent of ["backend", "test", "scribe"])
        for (const l of acceptedLabels(routesOf(c, agent), "feature", agent))
          expect(judge(c, agent, `HANDOFF: ${l}`).refuse, `${agent}: ${l}`).toBe(false);
  });

  it("the corrected hand-back is accepted", () => {
    expect(judge(cfg, "test", "HANDOFF: success").refuse).toBe(false);
    expect(judge(cfg, "test", "Two failed.\nHANDOFF: tests failed").refuse).toBe(false);
  });

  it("refuses a hand-back with no HANDOFF line, and FAIL with success", () => {
    const none = judge(cfg, "test", "All done, nothing else to say.");
    expect(none.refuse && none.issue.kind).toBe("missing");
    const contra = judge(cfg, "test", '"verdict": "FAIL"\nHANDOFF: success');
    expect(contra.refuse && contra.issue.kind).toBe("contradiction");
    if (contra.refuse) expect(contra.reason).toContain("tests failed");
  });

  it("never refuses a near miss, blocked, or a SendMessage without a HANDOFF line", () => {
    // `198`: a word-prefix of exactly one edge's label is a near miss, already routed
    expect(judge(cfg, "test", "HANDOFF: tests")).toEqual({ refuse: false, why: "near_miss" });
    // a paraphrase that is not a word-prefix is no near miss: refused
    expect(judge(cfg, "test", "HANDOFF: test failed").refuse).toBe(true);
    expect(judge(cfg, "test", "HANDOFF: blocked")).toEqual({ refuse: false, why: "blocked" });
    expect(judge(cfg, "test", { to: "main", message: "progress: half done" }, "SendMessage")).toEqual({
      refuse: false,
      why: "not_handback",
    });
    // a SendMessage that does carry a HANDOFF line is judged like a SubagentHandback
    expect(judge(cfg, "test", { to: "main", message: "HANDOFF: done" }, "SendMessage").refuse).toBe(true);
  });

  it("the scribe's plain `partial` is left alone where no scribe-to-builder edge exists", () => {
    expect(judge(cfg, "scribe", "HANDOFF: partial")).toEqual({ refuse: false, why: "deliberately_unrouted" });
    expect(judge(cfg, "scribe", "HANDOFF: test change needed that scribe cannot make").refuse).toBe(false);
    // only the scribe: another agent's `partial` is judged like any label
    expect(judge(cfg, "test", "HANDOFF: partial").refuse).toBe(true);
    // and any other unrouted scribe label is refused
    expect(judge(cfg, "scribe", "HANDOFF: done").refuse).toBe(true);
  });

  it("239's single PARTIAL edge: the exact label routes, a bare `partial` is a near miss (never refused)", () => {
    const with239 = config([edge("scribe", "backend", "condition", SCRIBE_PARTIAL)]);
    expect(acceptedLabels(routesOf(with239, "scribe"))).toEqual(["success", SCRIBE_PARTIAL, "blocked"]);
    expect(judge(with239, "scribe", `HANDOFF: ${SCRIBE_PARTIAL}`)).toEqual({ refuse: false, why: "sound" });
    expect(judge(with239, "scribe", "HANDOFF: partial")).toEqual({ refuse: false, why: "near_miss" });
    const bad = judge(with239, "scribe", "HANDOFF: done");
    expect(bad.refuse).toBe(true);
    if (bad.refuse) expect(bad.reason).toContain(`- \`HANDOFF: ${SCRIBE_PARTIAL}\``);
  });

  it("239 with several builders: each `(<builder>)`-suffixed label routes; an ambiguous bare label is refused with them listed", () => {
    const multi = config(
      [
        edge("scribe", "backend", "condition", `${SCRIBE_PARTIAL} (backend)`),
        edge("scribe", "frontend", "condition", `${SCRIBE_PARTIAL} (frontend)`),
      ],
      ["frontend"]
    );
    expect(acceptedLabels(routesOf(multi, "scribe"))).toEqual([
      "success",
      `${SCRIBE_PARTIAL} (backend)`,
      `${SCRIBE_PARTIAL} (frontend)`,
      "blocked",
    ]);
    expect(judge(multi, "scribe", `HANDOFF: ${SCRIBE_PARTIAL} (backend)`)).toEqual({ refuse: false, why: "sound" });
    expect(judge(multi, "scribe", `HANDOFF: ${SCRIBE_PARTIAL} (frontend)`)).toEqual({ refuse: false, why: "sound" });
    // the label without the suffix fits two routes: refused, both listed
    const amb = judge(multi, "scribe", "HANDOFF: partial");
    expect(amb.refuse).toBe(true);
    if (amb.refuse) {
      expect(amb.reason).toContain(`- \`HANDOFF: ${SCRIBE_PARTIAL} (backend)\``);
      expect(amb.reason).toContain(`- \`HANDOFF: ${SCRIBE_PARTIAL} (frontend)\``);
    }
  });

  it("one builder with a suffixed label: both the suffixed label and the unsuffixed ticket label are accepted", () => {
    const one = config([edge("scribe", "backend", "condition", `${SCRIBE_PARTIAL} (backend)`)]);
    expect(judge(one, "scribe", `HANDOFF: ${SCRIBE_PARTIAL} (backend)`).refuse).toBe(false);
    expect(judge(one, "scribe", `HANDOFF: ${SCRIBE_PARTIAL}`).refuse).toBe(false);
    expect(judge(one, "scribe", "HANDOFF: partial").refuse).toBe(false);
  });

  it("refusal marks: one per agent and run, cleared by a resume", () => {
    const mark = {
      ts: "t",
      agent: "test",
      agent_id: "a1",
      run_since: 5,
      tool_use_id: "u1",
      label: "done",
      kind: "unrouted",
    };
    const m = recordHandbackRefusal(undefined, mark);
    expect(refusedThisRun(m, "a1", 5)).toBe(true);
    expect(refusedThisRun(m, "a1", 6)).toBe(false);
    expect(refusedThisRun(m, "a2", 5)).toBe(false);
    expect(refusedThisRun(recordHandbackRefusal(undefined, { ...mark, run_since: null }), "a1", null)).toBe(true);
    expect(refusedHandbackIds(m, "a1")).toEqual(["u1"]);
    expect(refusedHandbackIds(m, "a2")).toEqual([]);
    expect(clearHandbackRefusal(m, "a1")).toBeUndefined();
    const two = recordHandbackRefusal(m, { ...mark, agent_id: "a2" });
    expect(Object.keys(clearHandbackRefusal(two, "a1") ?? {})).toEqual(["a2"]);
  });
});

// ── the transcript readers skip a refused call ───────────────────────────────────────────────────────

const L = (o: unknown) => JSON.stringify(o) + "\n";
const prompt = (ts: string) =>
  L({ type: "user", promptId: "P1", timestamp: ts, message: { role: "user", content: "run the tests" } });
const call = (id: string, report: string, ts: string) =>
  L({
    type: "assistant",
    timestamp: ts,
    message: { content: [{ type: "tool_use", id, name: "SubagentHandback", input: { message: report } }] },
  });
const denied = (id: string, ts: string) =>
  L({
    type: "user",
    promptId: "P1",
    timestamp: ts,
    message: {
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: id,
          is_error: true,
          content: `${HANDBACK_REFUSAL_MARKER} Your hand-back was NOT delivered: you wrote \`HANDOFF: done\`.`,
        },
      ],
    },
  });
const delivered = (id: string, ts: string) =>
  L({
    type: "user",
    promptId: "P1",
    timestamp: ts,
    message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "Delivered." }] },
  });

describe("a refused call is never the run's hand-back (275)", () => {
  const T0 = "2099-10-01T10:00:00.000Z";
  const refusedOnly =
    prompt(T0) + call("h1", "HANDOFF: done", "2099-10-01T10:01:00.000Z") + denied("h1", "2099-10-01T10:01:01.000Z");

  it("skips a call whose tool_result carries the gate's marker", () => {
    expect(landedHandback(refusedOnly)).toBeNull();
    expect(isInterimStop(refusedOnly)).toBe(true);
  });

  it("skips a call named refused before its denial reached the transcript", () => {
    const pending = prompt(T0) + call("h1", "HANDOFF: done", "2099-10-01T10:01:00.000Z");
    expect(landedHandback(pending)?.message).toContain("HANDOFF: done");
    expect(landedHandback(pending, null, ["h1"])).toBeNull();
    expect(isInterimStop(pending, null, ["h1"])).toBe(true);
  });

  it("the corrected call after the refused one is the hand-back", () => {
    const fixed =
      refusedOnly +
      call("h2", "HANDOFF: success", "2099-10-01T10:02:00.000Z") +
      delivered("h2", "2099-10-01T10:02:01.000Z");
    expect(landedHandback(fixed)?.message).toBe("HANDOFF: success");
  });

  it("a tool_result marked is_error:false is not a refusal", () => {
    const notDenied = refusedOnly.replace('"is_error":true', '"is_error":false');
    expect(landedHandback(notDenied)?.message).toBe("HANDOFF: done");
  });

  it("isHandbackCall: SubagentHandback always, SendMessage only with a HANDOFF line", () => {
    expect(isHandbackCall("SubagentHandback", {})).toBe(true);
    expect(isHandbackCall("SendMessage", { message: "HANDOFF: success" })).toBe(true);
    expect(isHandbackCall("SendMessage", { message: "progress" })).toBe(false);
    expect(isHandbackCall("Bash", { command: "HANDOFF: success" })).toBe(false);
  });
});

// ── the real hook ────────────────────────────────────────────────────────────────────────────────────

describe("maestro-handback-gate.js, the real hook (275)", () => {
  let tmp: string;
  let root: string;

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-275-")));
    root = path.join(tmp, "proj");
    fs.mkdirSync(sessDir(), { recursive: true });
    writeCfg(config());
    writeState({ workflow: "feature", generated_instances: [], run_id: null });
    dispatch("a1", "2099-10-01T10:00:00.000Z");
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const sessDir = () => path.join(root, ".claude", "maestro_sessions", SESS);
  const statePath = () => path.join(sessDir(), "session.json");
  const readState = () => JSON.parse(fs.readFileSync(statePath(), "utf8"));
  const writeState = (s: unknown) => fs.writeFileSync(statePath(), JSON.stringify(s));
  const writeCfg = (c: unknown) => fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify(c));
  const dispatch = (id: string, ts: string) =>
    fs.appendFileSync(path.join(sessDir(), "log.jsonl"), L({ kind: "dispatch", ts, agent_id: id, agent: "test" }));
  const env = () => pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SESS });

  function gate(payload: Record<string, unknown>, script = GATE) {
    const r = runScript([script], {
      input: JSON.stringify({
        cwd: root,
        session_id: SESS,
        hook_event_name: "PreToolUse",
        tool_name: "SubagentHandback",
        agent_type: "maestro:test",
        agent_id: "a1",
        tool_use_id: "h1",
        ...payload,
      }),
      encoding: "utf8",
      env: env(),
    });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null;
  }
  const done = { tool_input: { message: "All green.\nHANDOFF: done" } };

  it("refuses `HANDOFF: done` once with every accepted label, and records the mark in session.json", () => {
    const out = gate(done);
    expect(out?.hookEventName).toBe("PreToolUse");
    expect(out?.permissionDecision).toBe("deny");
    const reason: string = out.permissionDecisionReason;
    expect(reason).toContain("`HANDOFF: done`");
    for (const l of ["success", "tests failed", "blocked"]) expect(reason).toContain(`- \`HANDOFF: ${l}\``);
    const mark = readState().handback_refusals.a1;
    expect(mark).toMatchObject({
      agent: "maestro:test",
      agent_id: "a1",
      run_since: Date.parse("2099-10-01T10:00:00.000Z"),
      tool_use_id: "h1",
      label: "done",
      kind: "unrouted",
    });
    // other session keys survive the write
    expect(readState().workflow).toBe("feature");
  });

  it("the live-check case: a single-node Review workflow's reviewer is offered success, not only blocked", () => {
    writeCfg({
      version: 3,
      agents_available: ["reviewer"],
      skills_available: [],
      workflow_instances: [{ name: "reviewer", agent: "reviewer", loaded_skills: [], referenced_skills: [] }],
      workflows: [
        { name: "Review", nodes: [agentNode("reviewer", 100)], edges: [edge("main-session", "reviewer", "success")] },
      ],
      rules: [],
    });
    writeState({ workflow: "Review" });
    const out = gate({ ...done, agent_type: "maestro:reviewer" });
    expect(out?.permissionDecision).toBe("deny");
    expect(out.permissionDecisionReason).toContain("- `HANDOFF: success`");
    expect(
      gate({ agent_type: "maestro:reviewer", tool_use_id: "h2", tool_input: { message: "HANDOFF: success" } })
    ).toBeNull();
  });

  it("the corrected hand-back is let through", () => {
    gate(done);
    expect(gate({ tool_use_id: "h2", tool_input: { message: "HANDOFF: success" } })).toBeNull();
  });

  it("a second wrong hand-back in the same run is let through; a resume (new dispatch) allows one refusal again", () => {
    expect(gate(done)?.permissionDecision).toBe("deny");
    expect(gate({ ...done, tool_use_id: "h2" })).toBeNull();
    expect(readState().handback_refusals.a1.tool_use_id).toBe("h1");
    dispatch("a1", "2099-10-01T11:00:00.000Z");
    expect(gate({ ...done, tool_use_id: "h3" })?.permissionDecision).toBe("deny");
  });

  it("a second wrong hand-back in the same run goes through and the stop hook flags it as unrouted, as before", () => {
    expect(gate(done)?.permissionDecision).toBe("deny");
    const transcript = path.join(tmp, "t3.jsonl");
    fs.writeFileSync(
      transcript,
      prompt("2099-10-01T10:00:01.000Z") +
        call("h1", "All green.\nHANDOFF: done", "2099-10-01T10:01:00.000Z") +
        denied("h1", "2099-10-01T10:01:01.000Z") +
        call("h2", "All green.\nHANDOFF: done", "2099-10-01T10:02:00.000Z") +
        delivered("h2", "2099-10-01T10:02:01.000Z")
    );
    const stop = runScript([SUBAGENT_LOG], {
      input: JSON.stringify({
        cwd: root,
        session_id: SESS,
        hook_event_name: "SubagentStop",
        agent_type: "maestro:test",
        agent_id: "a1",
        agent_transcript_path: transcript,
      }),
      encoding: "utf8",
      env: { ...env(), MAESTRO_HANDBACK_WAIT_MS: "0" },
    });
    expect(stop.status, stop.stderr).toBe(0);
    const st = readState();
    const issues = (st.handoff_issues ?? []) as { kind: string; label?: string }[];
    expect(issues.some((i) => i.kind === "unrouted" && i.label === "done")).toBe(true);
    expect(st.handback_refusals.a1.tool_use_id).toBe("h1"); // the mark still names the first refusal
  });

  it("SubagentStart (a resume) clears the agent's mark, and only that agent's", () => {
    gate(done);
    const s = readState();
    s.handback_refusals.other = { ...s.handback_refusals.a1, agent_id: "other" };
    writeState(s);
    const r = runScript([SUBAGENT_LOG], {
      input: JSON.stringify({
        cwd: root,
        session_id: SESS,
        hook_event_name: "SubagentStart",
        agent_type: "maestro:test",
        agent_id: "a1",
      }),
      encoding: "utf8",
      env: env(),
    });
    expect(r.status, r.stderr).toBe(0);
    expect(Object.keys(readState().handback_refusals)).toEqual(["other"]);
  });

  it("a SendMessage carrying a wrong HANDOFF line is refused too", () => {
    const out = gate({ tool_name: "SendMessage", tool_input: { to: "main", message: "HANDOFF: done" } });
    expect(out?.permissionDecision).toBe("deny");
    expect(out.permissionDecisionReason).toContain("Call SendMessage again");
  });

  describe("never refused", () => {
    it("no subagent: no agent_type (main session), or an agent_type with no agent_id (--agent main session)", () => {
      expect(gate({ ...done, agent_type: undefined, agent_id: undefined })).toBeNull();
      expect(gate({ ...done, agent_id: undefined })).toBeNull();
      expect(gate({ ...done, tool_name: "SendMessage", agent_type: undefined, agent_id: undefined })).toBeNull();
    });

    it("an agent mapped to no workflow instance", () => {
      expect(gate({ ...done, agent_type: "maestro:frontend" })).toBeNull();
    });

    it("a SendMessage with no HANDOFF line", () => {
      expect(
        gate({ tool_name: "SendMessage", tool_input: { to: "main", message: "Halfway, still running." } })
      ).toBeNull();
    });

    it("a near miss, and blocked", () => {
      expect(gate({ tool_input: { message: "HANDOFF: tests" } })).toBeNull();
      expect(gate({ tool_input: { message: "Need a login.\nHANDOFF: blocked" } })).toBeNull();
    });

    it("the scribe's plain partial without a scribe-to-builder edge; with 239's edge it routes as a near miss", () => {
      const scribe = { agent_type: "maestro:scribe", tool_input: { message: "HANDOFF: partial" } };
      expect(gate(scribe)).toBeNull();
      writeCfg(config([edge("scribe", "backend", "condition", SCRIBE_PARTIAL)]));
      expect(gate(scribe)).toBeNull();
      expect(gate({ ...scribe, tool_input: { message: `HANDOFF: ${SCRIBE_PARTIAL}` } })).toBeNull();
      expect(gate({ ...scribe, tool_input: { message: "HANDOFF: done" } })?.permissionDecision).toBe("deny");
    });

    it("239's suffixed `(<builder>)` labels route when the workflow has several builders", () => {
      writeCfg(
        config(
          [
            edge("scribe", "backend", "condition", `${SCRIBE_PARTIAL} (backend)`),
            edge("scribe", "frontend", "condition", `${SCRIBE_PARTIAL} (frontend)`),
          ],
          ["frontend"]
        )
      );
      expect(
        gate({ agent_type: "maestro:scribe", tool_input: { message: `HANDOFF: ${SCRIBE_PARTIAL} (frontend)` } })
      ).toBeNull();
    });

    it("a team-meeting participant and an owner run", () => {
      writeState({
        workflow: "feature",
        meeting: { id: "m1", mode: "review", dir: "x", participants: ["test"], started_at: "t" },
      });
      expect(gate(done)).toBeNull();
      writeState({ workflow: "feature", owner_runs: { meeting_id: "m1", agents: ["test"], started_at: "t" } });
      expect(gate(done)).toBeNull();
      expect(readState().handback_refusals).toBeUndefined();
    });

    it("no active workflow, an unknown workflow, or an unreadable config: fails open", () => {
      writeState({ workflow: null });
      expect(gate(done)).toBeNull();
      writeState({ workflow: "nope" });
      expect(gate(done)).toBeNull();
      writeState({ workflow: "feature" });
      fs.writeFileSync(path.join(root, ".claude", "maestro.json"), "{ not json");
      expect(gate(done)).toBeNull();
    });

    it("no session directory: fails open", () => {
      fs.rmSync(sessDir(), { recursive: true });
      expect(gate(done)).toBeNull();
    });

    it("the plugin copy stands down when the project registers the hook itself (arbitration)", () => {
      const settings = {
        hooks: {
          PreToolUse: [
            {
              matcher: "SubagentHandback|SendMessage",
              hooks: [
                { type: "command", command: `node "$CLAUDE_PROJECT_DIR/.claude/scripts/maestro-handback-gate.cjs"` },
              ],
            },
          ],
        },
      };
      fs.writeFileSync(path.join(root, ".claude", "settings.json"), JSON.stringify(settings));
      // `290`: the plugin copy yields only when the project's own copy (the twin) exists to run instead.
      fs.mkdirSync(path.join(root, ".claude", "scripts"), { recursive: true });
      fs.writeFileSync(path.join(root, ".claude", "scripts", "maestro-handback-gate.cjs"), "");
      expect(gate(done)).toBeNull();
    });

    it("the lib bundle missing: fails open", () => {
      const copy = path.join(tmp, "plugin", "scripts");
      fs.cpSync(PLUGIN_SCRIPTS, copy, { recursive: true });
      fs.rmSync(path.join(copy, "lib", "maestro-session.cjs"));
      expect(gate(done, path.join(copy, "maestro-handback-gate.js"))).toBeNull();
    });

    it("the mark cannot be written: fails open (never refuses without the once-per-run mark)", () => {
      fs.mkdirSync(statePath() + ".tmp", { recursive: true });
      fs.chmodSync(sessDir(), 0o500);
      try {
        expect(gate(done)).toBeNull();
      } finally {
        fs.chmodSync(sessDir(), 0o700);
      }
    });
  });

  // AC3: a denied call, and no corrected call yet, keeps the stop hook waiting and ends interim, then
  // `missing` from handoff-issues --final; never an unrouted `done`.
  it("the stop hook never reads the refused call: interim stop, then `missing`, never unrouted done", () => {
    expect(gate(done)?.permissionDecision).toBe("deny");
    const transcript = path.join(tmp, "t.jsonl");
    // only the call so far: its denial has not reached the transcript, the session mark names it
    fs.writeFileSync(
      transcript,
      prompt("2099-10-01T10:00:01.000Z") + call("h1", "All green.\nHANDOFF: done", "2099-10-01T10:01:00.000Z")
    );
    const started = Date.now();
    const stop = runScript([SUBAGENT_LOG], {
      input: JSON.stringify({
        cwd: root,
        session_id: SESS,
        hook_event_name: "SubagentStop",
        agent_type: "maestro:test",
        agent_id: "a1",
        agent_transcript_path: transcript,
      }),
      encoding: "utf8",
      env: { ...env(), MAESTRO_HANDBACK_WAIT_MS: "400" },
    });
    expect(stop.status, stop.stderr).toBe(0);
    expect(Date.now() - started).toBeGreaterThanOrEqual(400); // it waited for a hand-back to flush
    const st = readState();
    expect(st.pending_interim?.a1).toBeTruthy();
    expect(st.handoff_issues ?? []).toEqual([]);
    const log = fs
      .readFileSync(path.join(sessDir(), "log.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    const h = log.filter((e) => e.kind === "handoff" && e.agent_id === "a1");
    expect(h.at(-1)?.interim).toBe(true);
    expect(JSON.stringify(h)).not.toContain("unrouted");

    // the denial lands in the transcript; handoff-issues --final still never takes the refused call
    fs.appendFileSync(transcript, denied("h1", "2099-10-01T10:01:01.000Z"));
    const issues = runScript([TASK_STATUS, "handoff-issues", "--final"], { encoding: "utf8", env: env() });
    expect(issues.status, issues.stderr).toBe(0);
    expect(issues.stdout).toContain("NO HANDOFF line"); // the `missing` issue
    expect(issues.stdout).not.toContain("unrouted");
    expect(issues.stdout).not.toContain("HANDOFF: done");
  });

  it("the corrected call after a refusal is the hand-back the stop hook routes", () => {
    expect(gate(done)?.permissionDecision).toBe("deny");
    const transcript = path.join(tmp, "t2.jsonl");
    fs.writeFileSync(
      transcript,
      prompt("2099-10-01T10:00:01.000Z") +
        call("h1", "All green.\nHANDOFF: done", "2099-10-01T10:01:00.000Z") +
        denied("h1", "2099-10-01T10:01:01.000Z") +
        call("h2", "All green.\nHANDOFF: success", "2099-10-01T10:02:00.000Z") +
        delivered("h2", "2099-10-01T10:02:01.000Z")
    );
    const stop = runScript([SUBAGENT_LOG], {
      input: JSON.stringify({
        cwd: root,
        session_id: SESS,
        hook_event_name: "SubagentStop",
        agent_type: "maestro:test",
        agent_id: "a1",
        agent_transcript_path: transcript,
      }),
      encoding: "utf8",
      env: { ...env(), MAESTRO_HANDBACK_WAIT_MS: "0" },
    });
    expect(stop.status, stop.stderr).toBe(0);
    const st = readState();
    expect(st.pending_interim?.a1).toBeUndefined();
    expect((st.handoff_issues ?? []).filter((i: { kind: string }) => i.kind !== "missing_payload")).toEqual([]);
  });
});

// ── one source, both ways, and terminal shapes (275 loop-back probes) ────────────────────────────────

describe("acceptedLabels and judgeHandback agree in both directions (275)", () => {
  it("every exact candidate is listed iff the gate lets its hand-back through", () => {
    const multi = config(
      [
        edge("scribe", "backend", "condition", `${SCRIBE_PARTIAL} (backend)`),
        edge("scribe", "frontend", "condition", `${SCRIBE_PARTIAL} (frontend)`),
      ],
      ["frontend"]
    );
    for (const c of [config(), multi])
      for (const agent of ["backend", "test", "scribe"]) {
        const routes = routesOf(c, agent);
        const listed = acceptedLabels(routes, "feature", agent);
        const candidates = ["success", ...routes.map((r) => r.label), "blocked"];
        for (const l of candidates) {
          const refused = judge(c, agent, `HANDOFF: ${l}`).refuse;
          expect(listed.includes(l), `${agent}: listed ${l}`).toBe(!refused);
        }
      }
  });

  it("a terminal step whose only edges are condition edges still offers success, and says it ends the path", () => {
    // test -> backend on `tests failed` is the only edge out of `test`: no success edge, so success ends the path
    const onlyCondition = {
      version: 3,
      agents_available: ["backend", "test"],
      skills_available: [],
      workflow_instances: [
        { name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] },
        { name: "test", agent: "test", loaded_skills: [], referenced_skills: [] },
      ],
      workflows: [
        {
          name: "feature",
          nodes: [agentNode("backend", 100), agentNode("test", 200)],
          edges: [edge("main-session", "backend", "success"), edge("test", "backend", "condition", "tests failed")],
        },
      ],
      rules: [],
    } as unknown as MaestroConfigV3;
    expect(acceptedLabels(routesOf(onlyCondition, "test"))).toEqual(["success", "tests failed", "blocked"]);
    expect(judge(onlyCondition, "test", "HANDOFF: success").refuse).toBe(false);
    const v = judge(onlyCondition, "test", "HANDOFF: done");
    expect(v.refuse).toBe(true);
    if (v.refuse)
      expect(v.reason).toContain("- `HANDOFF: success` (the work is done; this step ends the workflow's path)");
  });
});

// ── registrations (AC5) ──────────────────────────────────────────────────────────────────────────────

describe("the hand-back gate is registered everywhere (275)", () => {
  it("in the plugin's hooks.json, on PreToolUse matched on SubagentHandback|SendMessage", () => {
    const hooks = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8")).hooks;
    const entry = (hooks.PreToolUse as { matcher: string; hooks: { args?: string[] }[] }[]).find((e) =>
      e.hooks.some((h) => (h.args ?? []).some((a) => a.endsWith("/maestro-handback-gate.js")))
    );
    expect(entry?.matcher).toBe("SubagentHandback|SendMessage");
  });

  it("in the installed-mode registrations, and the script in the runtime assets", () => {
    const reg = HOOK_REGISTRATIONS.find((h) => h.id.includes("maestro-handback-gate"));
    expect(reg).toBeTruthy();
    expect(reg?.event).toBe("PreToolUse");
    expect(reg?.matcher).toBe("SubagentHandback|SendMessage");
    const assets = runtimeAssets(PLUGIN).map((a) => JSON.stringify(a));
    expect(assets.some((a) => a.includes("maestro-handback-gate.cjs"))).toBe(true);
  });

  it("in the terminal installer too", () => {
    const src = fs.readFileSync(path.join(PLUGIN_SCRIPTS, "maestro-install.js"), "utf8");
    expect(src).toContain('nodeHook("PreToolUse", "SubagentHandback|SendMessage", "maestro-handback-gate.cjs")');
    expect(src).toMatch(/HOOK_SCRIPTS = \[[\s\S]*"maestro-handback-gate"[\s\S]*\];/);
  });
});
