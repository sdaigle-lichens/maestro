// `457`: a hand-back that reaches the transcript only after the stop hook returned. Its log line keeps no
// report text, so `next` routes from the label and the verdict that line records: the judgement, the next
// action, the plan and the recorded issue are the same as for the same report on time. Real installed scripts.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { configOf, hookSession, SCOPE, type HookSession } from "../helpers/hook-session-457.js";

vi.setConfig({ testTimeout: 60_000 });

const COLD = "reviewer--cold-review";
const cfg = configOf(
  ["backend", "reviewer", "scribe"],
  [
    ["main-session", "backend"],
    ["backend", "reviewer"],
    ["reviewer", "scribe"],
    ["reviewer", "backend", "FAIL: backend code"],
  ]
);
const coldCfg = configOf(
  ["backend", COLD, "test"],
  [
    ["main-session", "backend"],
    ["backend", "test"],
    ["backend", COLD, "a fix of a cold review FAIL is done"],
    [COLD, "test"],
    [COLD, "backend", "FAIL: blocking finding (cold review)"],
  ],
  { [COLD]: { step: "cold review", payload: "paths only" } }
);

let tmp: string;
beforeEach(() => (tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-457-late-")))));
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const TIMES = ["on time", "late"] as const;
type When = (typeof TIMES)[number];
const cli = (s: HookSession, ...args: string[]) => s.run("maestro-task-status.cjs", args);
const report = (verdict: string | null, label: string) => `${verdict ? `verdict: ${verdict}\n` : ""}HANDOFF: ${label}`;
const end = (s: HookSession, when: When, agent: string, message: string) => {
  if (when === "late") s.stopThenHandback(agent, "r1", message);
  else s.stop(agent, "r1", message);
};
const removeRepo = () => fs.rmSync(path.join(tmp, "repo"), { recursive: true, force: true });
const outcome = (s: HookSession, out: string) => ({
  action: out.trim().split("\n").at(-1)!,
  plan: Object.fromEntries(
    (s.state().plan.steps as { label: string; status: string }[]).map((x) => [x.label, x.status])
  ),
  issues: ((s.state().handoff_issues ?? []) as Record<string, unknown>[]).map((i) => ({ ...i, ts: null })),
});

/** `@backend` done, `@reviewer` ends with `message`. */
async function reviewed(when: When, message: string) {
  const s = await hookSession(tmp, "late", cfg);
  cli(s, "plan-step", "@backend", "done");
  s.start("reviewer", "r1");
  s.write("scribe", "reviewer.1.md", "{}\n");
  s.write("backend", "reviewer.1.md", "{}\n");
  end(s, when, "reviewer", message);
  return s;
}

describe.each(TIMES)("457: a bare receiver name, %s", (when) => {
  it("the success receiver with SUCCESS: a near miss, and the plan goes on", async () => {
    const s = await reviewed(when, report("SUCCESS", "scribe"));
    const o = outcome(s, cli(s, "next"));
    expect(o.issues).toMatchObject([{ kind: "near_miss", verdict: "SUCCESS", label: "scribe", edge: "success" }]);
    expect(o.issues[0]!.message).toContain("Routed as success");
    expect(o.plan["@reviewer"]).toBe("done");
    expect(o.action).toMatch(/^NEXT: Task @scribe/);
    expect(cli(s, "handoff-issues")).toContain("routed scribe -> success");
    // The issue is cleared now: a second `next` does not judge the logged line again.
    expect(outcome(s, cli(s, "next"))).toMatchObject({ issues: [], action: o.action, plan: o.plan });
  });

  it.each([
    ["the success receiver", "FAIL", "scribe"],
    ["the success receiver", null, "scribe"],
    ["a condition receiver", "SUCCESS", "backend"],
    ["a condition receiver", null, "backend"],
  ])("%s with verdict %s stays unrouted", async (_name, verdict, label) => {
    const s = await reviewed(when, report(verdict, label));
    const o = outcome(s, cli(s, "next"));
    expect(o.issues).toMatchObject([{ kind: "unrouted", verdict, label }]);
    expect(o.plan["@reviewer"]).not.toBe("done");
    expect(o.action).toMatch(/^ASK/);
  });

  it("FAIL with `success`: never a success, also once the issue was shown and cleared", async () => {
    const s = await reviewed(when, report("FAIL", "success"));
    expect(cli(s, "handoff-issues")).toContain("verdict FAIL but HANDOFF: success");
    const o = outcome(s, cli(s, "next"));
    expect(o.plan["@reviewer"]).not.toBe("done");
    expect(o.action).not.toContain("@scribe");
  });
});

describe("457: late and on time agree", () => {
  it.each([
    ["SUCCESS", "scribe"],
    ["FAIL", "scribe"],
    [null, "scribe"],
    ["SUCCESS", "success"],
    ["FAIL", "success"],
    [null, "success"],
    ["FAIL", "FAIL: backend code"],
    ["FAIL", "FAIL: backend"],
    ["FAIL", "backend"],
    ["SUCCESS", "backend"],
    [null, "backend"],
  ])("verdict %s, label `%s`: one judgement, action, plan and record", async (verdict, label) => {
    const seen = [];
    for (const when of TIMES) {
      const s = await reviewed(when, report(verdict, label));
      seen.push(outcome(s, cli(s, "next")));
      removeRepo();
    }
    expect(seen[1]).toEqual(seen[0]);
  });

  it("a cold review fix whose test payload was not written again goes on, and says so", async () => {
    const seen = [];
    for (const when of TIMES) {
      const s = await hookSession(tmp, "late-cold", coldCfg);
      s.start("backend", "r1");
      s.write(COLD, "backend.1.md", "{}\n");
      end(s, when, "backend", report("SUCCESS", "a fix of a cold review FAIL is done"));
      seen.push(outcome(s, cli(s, "next")));
      removeRepo();
    }
    expect(seen[1]!.issues).toMatchObject([
      { kind: "missing_payload", files: [`.claude/channels/${SCOPE}/test/backend.1.md`], non_blocking: true },
    ]);
    expect(seen[1]).toEqual(seen[0]);
  });
});

describe("457: a late line logged before the verdict was recorded", () => {
  it.each([
    ["success", null, "NEXT: Task @scribe"],
    ["scribe", "SUCCESS", "NEXT: Task @scribe"],
    ["scribe", null, "ASK"],
  ])("label `%s`, verdict on its issue %s: %s", async (label, verdict, action) => {
    const s = await hookSession(tmp, "late", cfg);
    cli(s, "plan-step", "@backend", "done");
    s.write("scribe", "reviewer.1.md", "{}\n");
    const ts = new Date().toISOString();
    const line = {
      ts,
      origin: "maestro",
      kind: "interim_settled",
      agent: "reviewer",
      agent_id: "r1",
      stop_ts: ts,
      settled_as: "late_handback",
      label,
      ...(verdict ? { handoff_issue: { kind: "near_miss", verdict, label, message: "Routed as success" } } : {}),
      log: "settled",
    };
    fs.appendFileSync(s.logFile, JSON.stringify(line) + "\n");
    expect(outcome(s, cli(s, "next")).action.startsWith(action)).toBe(true);
  });
});
