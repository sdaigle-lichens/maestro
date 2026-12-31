// `457`: every reader of a logged hand-back gives the same answer for a report that landed after the stop
// hook returned as for the same report on time. Real installed scripts and real hook logs; the restart
// restore and the metrics record are read from that same log through their core functions.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { withLateHandbacks } from "../../src/core/late-handback.js";
import { lastFinishedRunAt, latestWorkflowHandoff } from "../../src/core/resume-delivery.js";
import { buildRunRecord } from "../../src/core/run-metrics.js";
import { configOf, hookSession, SCOPE, type HookSession } from "../helpers/hook-session-457.js";

vi.setConfig({ testTimeout: 60_000 });

const cfg = configOf(
  ["backend", "reviewer", "scribe"],
  [
    ["main-session", "backend"],
    ["backend", "reviewer"],
    ["reviewer", "scribe"],
    ["reviewer", "backend", "FAIL: backend code"],
  ]
);

let tmp: string;
beforeEach(() => (tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-457-readers-")))));
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Landed: in the transcript only. Settled: `handoff-issues` has judged and logged it since. */
const WHEN = ["on time", "landed", "settled"] as const;
type When = (typeof WHEN)[number];
const cli = (s: HookSession, ...args: string[]) => s.run("maestro-task-status.cjs", args);
const report = (verdict: string | null, label: string) => `${verdict ? `verdict: ${verdict}\n` : ""}HANDOFF: ${label}`;
const freshRepo = () => fs.rmSync(path.join(tmp, "repo"), { recursive: true, force: true });

async function session(backendDone = true) {
  const s = await hookSession(tmp, "late-readers", cfg);
  if (backendDone) cli(s, "plan-step", "@backend", "done");
  return s;
}
function end(s: HookSession, when: When, agent: string, id: string, message: string) {
  if (when === "on time") s.stop(agent, id, message);
  else s.stopThenHandback(agent, id, message);
  if (when !== "on time") expect(s.log().at(-1)).toMatchObject({ kind: "handoff", interim: true });
  if (when === "settled") {
    cli(s, "handoff-issues");
    expect(s.log().at(-1)).toMatchObject({ kind: "interim_settled", settled_as: "late_handback" });
  }
}
async function reviewed(when: When, message: string, payload = false, backendDone = true) {
  const s = await session(backendDone);
  s.start("reviewer", "r1");
  if (payload) s.write("scribe", "reviewer.1.md", "{}\n");
  end(s, when, "reviewer", "r1", message);
  return s;
}

const REPORTS: [string | null, string][] = [
  ["SUCCESS", "scribe"],
  ["SUCCESS", "success"],
  ["FAIL", "scribe"],
  ["FAIL", "FAIL: backend code"],
  ["FAIL", "success"],
  [null, "scribe"],
  [null, "success"],
];

describe("457: the resume check (maestro-resume-target)", () => {
  it.each(REPORTS)("verdict %s, HANDOFF: %s: the same lines late as on time", async (verdict, label) => {
    const seen: string[][] = [];
    for (const when of WHEN) {
      const s = await reviewed(when, report(verdict, label));
      seen.push(["scribe", "backend"].map((a) => s.run("maestro-resume-target.cjs", [a])));
      freshRepo();
    }
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
    // The check reads the label; a FAIL ending "success" is held back by its `contradiction` issue.
    const goesOn = verdict === "SUCCESS" || label === "success";
    expect(seen[0]![0]!.includes("missing: ")).toBe(goesOn);
    expect(seen[0]![1]!.includes("missing: ")).toBe(label === "FAIL: backend code");
  });

  it.each(WHEN)("a payload the run wrote is handed over and never reported missing, %s", async (when) => {
    const s = await session();
    s.start("scribe", "s1");
    s.stop("scribe", "s1", report("SUCCESS", "success"));
    s.start("reviewer", "r1");
    s.write("scribe", "reviewer.1.md", "{}\n");
    end(s, when, "reviewer", "r1", report("SUCCESS", "scribe"));
    const out = s.run("maestro-resume-target.cjs", ["scribe"]);
    expect(out).toContain(`deliver: .claude/channels/${SCOPE}/scribe/reviewer.1.md`);
    expect(out).not.toContain("missing:");
  });

  it("the missing payload is one issue, also when `next` settles the same hand-back afterwards", async () => {
    const issues = async (when: When) => {
      const s = await reviewed(when, report("SUCCESS", "success"));
      s.run("maestro-resume-target.cjs", ["scribe"]);
      cli(s, "next");
      const found = s.state().handoff_issues.map((i: any) => [i.kind, i.agent_id, i.files]);
      freshRepo();
      return found;
    };
    const onTime = await issues("on time");
    expect(onTime).toEqual([["missing_payload", "r1", [`.claude/channels/${SCOPE}/scribe/reviewer.1.md`]]]);
    expect(await issues("landed")).toEqual(onTime);
    expect(await issues("settled")).toEqual(onTime);
  });

  it("an older hand-back settled late does not replace a newer one", async () => {
    const s = await session();
    s.start("backend", "b1");
    s.start("reviewer", "r1");
    s.stopThenHandback("backend", "b1", report("SUCCESS", "success"));
    s.stop("reviewer", "r1", report("FAIL", "FAIL: backend code"));
    const newest = { agentId: "r1", label: "FAIL: backend code", verdict: "FAIL" };
    expect(latestWorkflowHandoff(withLateHandbacks(s.log(), s.state()))).toMatchObject(newest);
    cli(s, "handoff-issues");
    expect(s.log().at(-1)).toMatchObject({ kind: "interim_settled", agent_id: "b1" });
    expect(latestWorkflowHandoff(s.log())).toMatchObject(newest);
  });

  it("an interim stop with no hand-back stays ignored, pending and settled as missing", async () => {
    const s = await session();
    s.start("reviewer", "r1");
    s.stopThenHandback("reviewer", "r1", "x");
    fs.writeFileSync(path.join(tmp, "r1.jsonl"), "");
    const silent = () => {
      const lines = withLateHandbacks(s.log(), s.state());
      expect(lines).toEqual(s.log());
      expect(latestWorkflowHandoff(lines)).toBeNull();
      expect(lastFinishedRunAt(lines, "reviewer")).toBeNull();
      expect(s.run("maestro-resume-target.cjs", ["scribe"])).not.toContain("missing:");
    };
    silent();
    cli(s, "handoff-issues", "--final");
    expect(s.log().at(-1)).toMatchObject({ kind: "interim_settled", settled_as: "missing" });
    silent();
  });
});

describe("457: the still-running check (plan-step)", () => {
  it.each(REPORTS)("verdict %s, HANDOFF: %s: the same action late as on time", async (verdict, label) => {
    const action = async (when: When, shown = false) => {
      const s = await reviewed(when, report(verdict, label), true, false);
      // Settling prints the issue and clears it, so its on-time twin has it shown and cleared too.
      if (shown) cli(s, "handoff-issues");
      const out = cli(s, "plan-step", "@backend", "done");
      freshRepo();
      return out;
    };
    const onTime = await action("on time");
    expect(onTime).not.toContain("WAIT");
    expect(await action("landed")).toBe(onTime);
    expect(await action("settled")).toBe(await action("on time", true));
  });

  it("an interim stop with no hand-back still means WAIT", async () => {
    const s = await session(false);
    s.start("reviewer", "r1");
    s.stopThenHandback("reviewer", "r1", "x");
    fs.writeFileSync(path.join(tmp, "r1.jsonl"), "");
    const pending = s.state().pending_interim;
    expect(cli(s, "plan-step", "@backend", "done")).toContain("WAIT");
    // Not a hand-back, so nothing is settled: the marker is exactly as it was, not even marked seen.
    expect(s.state().pending_interim).toEqual(pending);
  });
});

describe("457: the restart restore", () => {
  it.each(WHEN)("a payload its receiver already acted on is not put back, %s", async (when) => {
    const s = await session();
    // A first run delivers a payload to the reviewer, whose cold start consumes it.
    s.start("backend", "b1");
    s.write("reviewer", "backend.1.md", "{}\n");
    s.stop("backend", "b1", report("SUCCESS", "success"));
    s.start("reviewer", "r1");
    const lane = path.join(s.root, ".claude/channels", SCOPE, "reviewer/backend.1.md");
    expect(fs.existsSync(lane)).toBe(false);
    end(s, when, "reviewer", "r1", report("SUCCESS", "success"));
    const at = Date.parse(s.log().find((e) => e.kind === "handoff" && e.agent_id === "r1")!.ts);
    expect(lastFinishedRunAt(withLateHandbacks(s.log(), s.state()), "reviewer")).toBe(at);
    if (when === "settled") expect(lastFinishedRunAt(s.log(), "reviewer")).toBe(at);
    fs.appendFileSync(
      s.logFile,
      JSON.stringify({ ts: new Date(Date.now() + 5).toISOString(), origin: "main_session", kind: "session_end" }) + "\n"
    );
    expect(s.run("maestro-resume-target.cjs", ["reviewer"])).not.toContain("deliver:");
    expect(fs.existsSync(lane)).toBe(false);
    s.start("reviewer", "r2");
    expect(s.log().filter((e) => e.kind === "channel_delivery" && e.agent_id === "r2")).toEqual([]);
  });
});

describe("457: the run metrics", () => {
  it.each(REPORTS)("verdict %s, HANDOFF: %s: the same record late as on time", async (verdict, label) => {
    const seen: any[] = [];
    for (const when of WHEN) {
      const s = await reviewed(when, report(verdict, label), true);
      const r = buildRunRecord(s.log(), s.state(), cfg as any, "x")!;
      seen.push({
        outcome: r.outcome,
        handoffs: r.handoffs,
        loops: r.loop_backs,
        agents: r.agents.map(({ duration_ms: _d, ...a }) => a),
      });
      freshRepo();
    }
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
    if (verdict !== "SUCCESS")
      expect(seen[0].outcome).toBe(label === "success" && verdict === null ? "success" : "failure");
    else expect(seen[0]).toMatchObject({ outcome: "success", loops: [], agents: [{ success: 1, failure: 0 }] });
  });
});
