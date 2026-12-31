// `457`: the readers of a logged hand-back that no late-readers test reached: the finished-run list
// (agent-runs), the UserPromptSubmit hook, the stop hook's own transcript read, the hand-back gate, the
// `RUN:` line of `next`, the post-mortem's row and the desktop log view's run card. Each reads the same
// report on time and late. Real installed hooks and scripts, real logs; nothing is mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { agentRunsFromLog, hasCompletedRun } from "../../src/core/agent-runs.js";
import { buildRunRecord } from "../../src/core/run-metrics.js";
import type { SessionLogEntry } from "../../src/core/contracts.js";
import { buildInstances } from "../../src/renderer/src/utils/session-log.js";
import { pinnedEnv } from "../helpers/env.js";
import { configOf, hookSession, type Edge, type HookSession } from "../helpers/hook-session-457.js";
import { runScript } from "../helpers/run-script.js";

vi.setConfig({ testTimeout: 60_000 });

const PLUGIN_SCRIPTS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../plugins/maestro/scripts"
);
const FAIL_EDGE = "FAIL: backend code";
const EDGES: Edge[] = [
  ["main-session", "backend"],
  ["backend", "reviewer"],
  ["reviewer", "scribe"],
  ["reviewer", "backend", FAIL_EDGE],
];
const cfg = configOf(["backend", "reviewer", "scribe"], EDGES);

let tmp: string;
beforeEach(() => (tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-457-rest-")))));
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Landed: in the transcript only. Settled: `handoff-issues` has judged and logged it since. */
const WHEN = ["on time", "landed", "settled"] as const;
type When = (typeof WHEN)[number];
const report = (verdict: string | null, label: string) => `${verdict ? `verdict: ${verdict}\n` : ""}HANDOFF: ${label}`;
const freshRepo = () => fs.rmSync(path.join(tmp, "repo"), { recursive: true, force: true });
const cli = (s: HookSession, ...args: string[]) => s.run("maestro-task-status.cjs", args);
const sid = (s: HookSession) => path.basename(path.dirname(s.logFile));

const REPORTS: [string | null, string][] = [
  ["SUCCESS", "scribe"],
  ["SUCCESS", "success"],
  ["FAIL", "scribe"],
  ["FAIL", FAIL_EDGE],
  ["FAIL", "success"],
  [null, "scribe"],
  [null, "success"],
];
/** `payload`: whether the run wrote the file its success edge needs. */
const CASES = REPORTS.flatMap(([v, l]) => [true, false].map((p) => [v, l, p] as [string | null, string, boolean]));

function end(s: HookSession, when: When, agent: string, id: string, message: string) {
  if (when === "on time") s.stop(agent, id, message);
  else s.stopThenHandback(agent, id, message);
  if (when !== "on time") expect(s.log().at(-1)).toMatchObject({ kind: "handoff", interim: true });
  if (when === "settled") {
    cli(s, "handoff-issues");
    expect(s.log().at(-1)).toMatchObject({ kind: "interim_settled", settled_as: "late_handback" });
  }
}
async function reviewed(when: When, message: string, payload = true) {
  const s = await hookSession(tmp, "late-rest", cfg);
  cli(s, "plan-step", "@backend", "done");
  s.start("reviewer", "r1");
  if (payload) s.write("scribe", "reviewer.1.md", "{}\n");
  end(s, when, "reviewer", "r1", message);
  return s;
}
/** A script the install does not copy, run from the plugin folder. */
function pluginScript(s: HookSession, name: string, args: string[]) {
  const r = runScript([path.join(PLUGIN_SCRIPTS, name), ...args], {
    encoding: "utf8",
    env: pinnedEnv(path.join(tmp, "home"), { CLAUDE_PROJECT_DIR: s.root, CLAUDE_CODE_SESSION_ID: sid(s) }),
  });
  expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  return r.stdout ?? "";
}

describe("457: the finished-run list (agent-runs)", () => {
  it.each(REPORTS)("verdict %s, HANDOFF: %s: the same run, resumable and in the meeting", async (verdict, label) => {
    const seen: unknown[] = [];
    for (const when of WHEN) {
      const s = await reviewed(when, report(verdict, label));
      const resume = s.run("maestro-resume-target.cjs", ["reviewer"]);
      // A start of the same id is read as a resume: the short reminder, never the first run's full text.
      const again = s.start("reviewer", "r1");
      // The meeting refuses a table that was never rendered, which the install leaves to the app.
      s.run("maestro-render-orchestrator.cjs", [s.root]);
      const meeting = pluginScript(s, "maestro-team-meeting.cjs", ["start", "--mode", "post-mortem", s.root]);
      seen.push({
        runs: agentRunsFromLog(s.log()).map((r) => [r.agentType, r.agentId]),
        completed: hasCompletedRun(s.log(), "r1"),
        resume,
        meeting: JSON.parse(meeting).meeting.participants,
        again,
      });
      freshRepo();
    }
    expect(seen[0]).toMatchObject({ runs: [["reviewer", "r1"]], completed: true, meeting: ["reviewer"] });
    expect((seen[0] as { resume: string }).resume).toContain("r1");
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
  });
});

/** The prompt hook, given the report as the orchestrator receives it. `cut`: the text is read from the agent's transcript. */
function prompt(s: HookSession, id: string, message: string, cut = false) {
  const transcript = path.join(tmp, "main", "s.jsonl");
  if (cut) {
    const dir = path.join(tmp, "main", "s", "subagents");
    fs.mkdirSync(dir, { recursive: true });
    const ts = new Date(Date.now() + 1).toISOString();
    const content = [{ type: "tool_use", id: "h", name: "SubagentHandback", input: { message } }];
    fs.writeFileSync(
      path.join(dir, `agent-${id}.jsonl`),
      JSON.stringify({ type: "assistant", timestamp: ts, message: { role: "assistant", content } }) + "\n"
    );
  }
  const body = cut
    ? `<agent-message from="${id}">cut off here`
    : `<agent-message from="${id}">${message}</agent-message>`;
  const out = s.run("maestro-next-action.cjs", [], {
    cwd: s.root,
    session_id: sid(s),
    hook_event_name: "UserPromptSubmit",
    prompt: body,
    transcript_path: transcript,
  });
  fs.rmSync(path.join(tmp, "main"), { recursive: true, force: true });
  return out.trim() ? (JSON.parse(out).hookSpecificOutput.additionalContext as string) : "";
}
const planOf = (s: HookSession) =>
  s.state().plan.steps.map((x: { label: string; status: string }) => [x.label, x.status]);
const issuesOf = (s: HookSession) =>
  (s.state().handoff_issues ?? []).map((i: Record<string, unknown>) => ({ ...i, ts: undefined }));

describe("457: the prompt hook (maestro-next-action)", () => {
  it.each(CASES)(
    "verdict %s, HANDOFF: %s, payload %s: the same line, plan and issues",
    async (verdict, label, payload) => {
      const message = report(verdict, label);
      for (const cut of [false, true]) {
        // "settled" went through `handoff-issues`, which shows and clears the issue: its twin on time did too.
        for (const [when, shown] of [
          ["landed", false],
          ["settled", true],
        ] as const) {
          const run = async (w: When) => {
            const s = await reviewed(w, message, payload);
            if (w === "on time" && shown) cli(s, "handoff-issues");
            const line = prompt(s, "r1", message, cut);
            const seen = { line, plan: planOf(s), issues: issuesOf(s), next: cli(s, "next"), after: planOf(s) };
            freshRepo();
            return seen;
          };
          expect(await run(when), `${when}, cut ${cut}`).toEqual(await run("on time"));
        }
      }
    }
  );
});

/** The logged stop of `id`, without what differs by design: the time, and the text the stop hook was given. */
const stopLine = (s: HookSession, id: string) => {
  const l = s.log().filter((e) => e.kind === "handoff" && e.agent_id === id);
  expect(l).toHaveLength(1);
  const { status, label, verdict, handoff_issue } = l[0]!;
  return { status, label, verdict, handoff_issue };
};

describe("457: the stop hook (maestro-subagent-log)", () => {
  it.each(CASES)(
    "verdict %s, HANDOFF: %s, payload %s: a hand-back in the transcript is logged as one in the final message",
    async (verdict, label, payload) => {
      const message = report(verdict, label);
      const seen: unknown[] = [];
      for (const how of ["message", "transcript"]) {
        const s = await hookSession(tmp, "late-rest", cfg);
        cli(s, "plan-step", "@backend", "done");
        s.start("reviewer", "r1");
        if (payload) s.write("scribe", "reviewer.1.md", "{}\n");
        if (how === "message") s.stop("reviewer", "r1", message);
        else {
          const file = path.join(tmp, "r1.jsonl");
          const ts = new Date(Date.now() + 1).toISOString();
          const line = (type: string, content: unknown) =>
            JSON.stringify({ type, timestamp: ts, message: { role: type, content } }) + "\n";
          const call = { type: "tool_use", id: "h", name: "SubagentHandback", input: { message } };
          fs.writeFileSync(file, line("user", "do it") + line("assistant", [call]));
          s.run("maestro-subagent-log.cjs", [], {
            cwd: s.root,
            session_id: sid(s),
            hook_event_name: "SubagentStop",
            agent_type: "reviewer",
            agent_id: "r1",
            agent_transcript_path: file,
          });
        }
        expect(s.log().at(-1)).not.toHaveProperty("interim");
        seen.push({ stop: stopLine(s, "r1"), plan: planOf(s), issues: issuesOf(s) });
        freshRepo();
      }
      expect(seen[1]).toEqual(seen[0]);
    }
  );
});

describe("457: the hand-back gate (maestro-handback-gate)", () => {
  const gate = (s: HookSession, message: string, call: string) => {
    const out = s.run("maestro-handback-gate.cjs", [], {
      cwd: s.root,
      session_id: sid(s),
      hook_event_name: "PreToolUse",
      tool_name: "SubagentHandback",
      agent_type: "reviewer",
      agent_id: "r1",
      tool_use_id: call,
      tool_input: { message },
    });
    return out.trim() ? JSON.parse(out).hookSpecificOutput : null;
  };

  it.each([...REPORTS, ["SUCCESS", "deploy"] as [string, string]])(
    "verdict %s, HANDOFF: %s: the same answer for a resumed run, however its last hand-back ended",
    async (verdict, label) => {
      const seen: unknown[] = [];
      for (const when of WHEN) {
        const s = await reviewed(when, report("SUCCESS", "success"));
        s.start("reviewer", "r1");
        const first = gate(s, report(verdict, label), "h1");
        const refused = Object.keys(s.state().handback_refusals ?? {});
        seen.push({ first, refused, second: gate(s, report(verdict, label), "h2") });
        freshRepo();
      }
      // A label the workflow has no edge for is the one the gate refuses, once.
      if (label === "deploy") expect(seen[0]).toMatchObject({ first: { permissionDecision: "deny" }, refused: ["r1"] });
      expect(seen[1]).toEqual(seen[0]);
      expect(seen[2]).toEqual(seen[0]);
    }
  );
});

describe("457: the RUN line of `next`", () => {
  const COMMAND_EDGE = "code changed after the review, and `node check.mjs` says so";
  const cmdCfg = configOf(
    ["backend", "reviewer", "scribe"],
    [...EDGES.slice(0, 3), ["backend", "reviewer", COMMAND_EDGE]]
  );

  it.each(REPORTS)("verdict %s, HANDOFF: %s: the target has run, late as on time", async (verdict, label) => {
    const next = async (when: When | "not run") => {
      const s = await hookSession(tmp, "late-rest-run", cmdCfg);
      s.start("backend", "b1");
      s.write("reviewer", "backend.1.md", "{}\n");
      if (when !== "not run") {
        s.start("reviewer", "r1");
        end(s, when, "reviewer", "r1", report(verdict, label));
      }
      // Clears what the reviewer's own report left, so `next` gets to the backend's edge.
      cli(s, "handoff-issues");
      cli(s, "plan-step", "@reviewer", "pending");
      s.stop("backend", "b1", report("SUCCESS", "success"));
      cli(s, "plan-step", "@backend", "done");
      const out = cli(s, "next");
      freshRepo();
      return out;
    };
    expect(await next("not run")).toContain("RUN: node check.mjs");
    const onTime = await next("on time");
    expect(onTime).not.toContain("RUN:");
    expect(await next("landed")).toEqual(onTime);
    expect(await next("settled")).toEqual(onTime);
  });
});

describe("457: the shown status and label", () => {
  it.each(CASES)(
    "verdict %s, HANDOFF: %s, payload %s: post-mortem row, run card and metrics as on time once settled",
    async (verdict, label, payload) => {
      const seen: { row: Record<string, unknown>; card: unknown; metrics: unknown }[] = [];
      for (const when of ["on time", "settled"] as const) {
        const s = await reviewed(when, report(verdict, label), payload);
        const digest = JSON.parse(pluginScript(s, "maestro-post-mortem.js", [s.root, "--session", sid(s), "--json"]));
        const row = digest.subagents.find((x: { agent_id: string }) => x.agent_id === "r1");
        const cards = buildInstances(s.log() as unknown as SessionLogEntry[]).filter((c) => c.origin === "reviewer");
        expect(cards).toHaveLength(1);
        const metrics = buildRunRecord(s.log() as never, s.state() as never, cfg, "x")!;
        seen.push({
          row: {
            status: row.status,
            label: row.label,
            issue: row.handoff_issue,
            text: row.handoff_issue_message,
            outcomes: digest.outcomes,
          },
          card: { status: cards[0]!.status, label: cards[0]!.label },
          metrics: [metrics.outcome, metrics.handoffs, metrics.loop_backs],
        });
        freshRepo();
      }
      expect(seen[1]).toEqual(seen[0]);
      expect(seen[0]!.card).toEqual({ status: seen[0]!.row.status, label });
      const goesOn = label === "success" || (label === "scribe" && verdict === "SUCCESS");
      expect(seen[0]!.row.status).toBe(goesOn ? "success" : "condition");
    }
  );
});

describe("457: the run card of the desktop log view", () => {
  const cards = (s: HookSession) =>
    buildInstances(s.log() as unknown as SessionLogEntry[])
      .filter((c) => c.origin === "reviewer")
      .map((c) => [c.status, c.label]);

  it("a late hand-back stays unknown until it is settled", async () => {
    const s = await reviewed("landed", report("SUCCESS", "success"));
    expect(cards(s)).toEqual([["unknown", null]]);
    cli(s, "handoff-issues");
    expect(cards(s)).toEqual([["success", "success"]]);
  });

  it("a stop settled as missing stays unknown", async () => {
    const s = await hookSession(tmp, "late-rest", cfg);
    s.start("reviewer", "r1");
    s.stopThenHandback("reviewer", "r1", "");
    // The hand-back never came: the transcript is back to what the stop hook read.
    const file = path.join(tmp, "r1.jsonl");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").split("\n").slice(0, 2).join("\n") + "\n");
    cli(s, "handoff-issues");
    cli(s, "handoff-issues");
    expect(s.log().at(-1)).toMatchObject({ kind: "interim_settled", settled_as: "missing" });
    expect(cards(s)).toEqual([["unknown", null]]);
  });

  it("a later run of the same agent id keeps its own status", async () => {
    const s = await reviewed("settled", report("FAIL", FAIL_EDGE));
    s.start("reviewer", "r1");
    s.stop("reviewer", "r1", report("SUCCESS", "success"));
    expect(cards(s)).toEqual([
      ["condition", FAIL_EDGE],
      ["success", "success"],
    ]);
  });
});
