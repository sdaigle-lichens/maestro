// `457`: two readers of a logged hand-back that late-readers-457.test.ts does not reach: the post-mortem's
// row for a run whose hand-back landed late and was then settled, and the resume check when the sender
// was dispatched again after a late hand-back. Real installed scripts and real hook logs; the late
// hand-back is the one the stop hook did not see (`stopThenHandback`), as in the sibling file.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildRunRecord } from "../../src/core/run-metrics.js";
import { configOf, hookSession, SCOPE, type HookSession } from "../helpers/hook-session-457.js";
import { runScript } from "../helpers/run-script.js";

vi.setConfig({ testTimeout: 60_000 });

/** The plugin's digest, run as the 169 acceptance test runs it (the install does not copy it). */
const DIGEST = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../plugins/maestro/scripts/maestro-post-mortem.js"
);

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
beforeEach(() => (tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-457-more-")))));
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** On time; landed after the stop, not yet judged; or settled by `handoff-issues` after it landed. */
const WHEN = ["on time", "late", "settled"] as const;
type When = (typeof WHEN)[number];
const report = (verdict: string | null, label: string) => `${verdict ? `verdict: ${verdict}\n` : ""}HANDOFF: ${label}`;
const freshRepo = () => fs.rmSync(path.join(tmp, "repo"), { recursive: true, force: true });

function end(s: HookSession, when: When, agent: string, id: string, message: string) {
  if (when === "on time") s.stop(agent, id, message);
  else s.stopThenHandback(agent, id, message);
  if (when === "late" || when === "settled") expect(s.log().at(-1)).toMatchObject({ kind: "handoff", interim: true });
  if (when === "settled") {
    s.run("maestro-task-status.cjs", ["handoff-issues"]);
    expect(s.log().at(-1)).toMatchObject({ kind: "interim_settled", settled_as: "late_handback" });
  }
}

const POST_MORTEM: [string | null, string][] = [
  ["SUCCESS", "scribe"],
  ["FAIL", "FAIL: backend code"],
  [null, "success"],
];

describe("457: the post-mortem's row for a hand-back that landed late", () => {
  it.each(POST_MORTEM)("verdict %s, HANDOFF: %s: the same row as on time once settled", async (verdict, label) => {
    const row = async (when: When) => {
      const s = await hookSession(tmp, "late-more", cfg);
      s.run("maestro-task-status.cjs", ["plan-step", "@backend", "done"]);
      s.start("reviewer", "r1");
      s.write("scribe", "reviewer.1.md", "{}\n");
      end(s, when, "reviewer", "r1", report(verdict, label));
      const id = path.basename(path.dirname(s.logFile));
      const r0 = runScript([DIGEST, s.root, "--session", id, "--json"], {
        encoding: "utf8",
        env: { PATH: process.env.PATH ?? "", HOME: path.join(tmp, "home"), CLAUDE_PROJECT_DIR: s.root },
      });
      expect(r0.status, r0.stderr).toBe(0);
      const a = JSON.parse(r0.stdout ?? "");
      freshRepo();
      const r = a.subagents.find((x: { agent_id: string }) => x.agent_id === "r1");
      expect(r, `${when}: no row for r1`).toBeDefined();
      return r as Record<string, unknown>;
    };
    const onTime = await row("on time");
    const settled = await row("settled");
    // The settle fields say how the stop was settled, `settled_at` is the settle time, and `output` is the
    // report text, which a late line does not keep by design (`457`). Everything else is the hand-back's.
    const rest = ({
      interim: _i,
      settled: _s,
      pending: _p,
      inferred: _n,
      settled_at: _t,
      output: _o,
      ...others
    }: Record<string, unknown>) => others;
    expect(onTime).toMatchObject({ settled: null, pending: false });
    expect(settled).toMatchObject({ settled: "late_handback", pending: false });
    expect(rest(settled)).toEqual(rest(onTime));
  });
});

describe("457: the resume check after the sender was dispatched again", () => {
  it.each(WHEN)("the newer hand-back decides; the older one adds no missing payload, %s", async (when) => {
    const s = await hookSession(tmp, "late-more", cfg);
    s.run("maestro-task-status.cjs", ["plan-step", "@backend", "done"]);
    // A resumed receiver: scribe ran before, so the resume check applies to it.
    s.start("scribe", "s1");
    s.stop("scribe", "s1", report("SUCCESS", "success"));
    s.start("reviewer", "r1");
    end(s, when, "reviewer", "r1", report("SUCCESS", "scribe"));
    s.start("reviewer", "r2");
    s.write("scribe", "reviewer.2.md", "{}\n");
    s.stop("reviewer", "r2", report("SUCCESS", "scribe"));
    const out = s.run("maestro-resume-target.cjs", ["scribe"]);
    freshRepo();
    expect(out).toContain(`deliver: .claude/channels/${SCOPE}/scribe/reviewer.2.md`);
    expect(out).not.toContain("missing:");
  });
});

describe("457: two pending stops, one landed and one plain", () => {
  it("the landed one settles and is asked about, the plain one stays pending", async () => {
    const s = await hookSession(tmp, "late-more", cfg);
    s.start("reviewer", "r1");
    s.stopThenHandback("reviewer", "r1", report("SUCCESS", "scribe"));
    s.start("reviewer", "r2");
    s.stopThenHandback("reviewer", "r2", "x");
    // Plain: no hand-back ever reaches the transcript, as in late-readers-457.test.ts.
    fs.writeFileSync(path.join(tmp, "r2.jsonl"), "");
    const out = s.run("maestro-task-status.cjs", ["plan-step", "@backend", "done"]);
    // The landed stop is settled and asked about (no payload), as on time; the plain one is not settled.
    expect(out).toContain("ASK: 1 handoff problem(s), first @reviewer missing_payload");
    expect(out).not.toContain("NEXT");
    const settled = s
      .log()
      .filter((e) => e.kind === "interim_settled")
      .map((e) => [e.agent_id, e.settled_as]);
    expect(settled).toEqual([["r1", "late_handback"]]);
    const pending = JSON.stringify(s.state().pending_interim ?? []);
    expect(pending).toContain('"r2"');
    expect(pending).not.toContain('"r1"');
  });
});

describe("457: the run metrics when the session ends before anything settled the stop", () => {
  it.each([
    ["SUCCESS", "scribe"],
    ["FAIL", "FAIL: backend code"],
  ] as const)("verdict %s, HANDOFF: %s: the same record as on time", async (verdict, label) => {
    const record = async (when: When) => {
      const s = await hookSession(tmp, "late-more", cfg);
      s.start("reviewer", "r1");
      s.write("scribe", "reviewer.1.md", "{}\n");
      end(s, when, "reviewer", "r1", report(verdict, label));
      fs.appendFileSync(
        s.logFile,
        JSON.stringify({ ts: new Date(Date.now() + 5).toISOString(), origin: "main_session", kind: "session_end" }) +
          "\n"
      );
      const r = buildRunRecord(s.log() as any, s.state(), cfg as any, "x")!;
      freshRepo();
      return {
        outcome: r.outcome,
        handoffs: r.handoffs,
        loops: r.loop_backs,
        agents: r.agents.map(({ duration_ms: _d, ...a }) => a),
      };
    };
    expect(await record("late")).toEqual(await record("on time"));
  });
});
