// `300` acceptance 1: the REAL SubagentStart hook, for every agent of every workflow in this repo's
// maestro.json, in a main-checkout session, a Docker session and a host worktree session, with no
// hand-off and with a same-run hand-off of 3,200 characters (over the 3,008 the criterion names).
// Each output must stay within the budget (8,500 = the 10,000 cap less a 1,500 margin) and keep the
// agent's HANDOFF labels and the payload file names it must write. Real git repos under os.tmpdir(),
// throwaway HOME, installed scripts; nothing mocked.

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "node:fs";

import { CONTEXT_BUDGET } from "../../src/core/context-budget.js";
import { roundFileName } from "../../src/core/handoff-channels.js";
import { channelRound } from "../../src/core/plan.js";
import {
  makeHarness,
  pickWorkflow,
  clearLane,
  putHandoff,
  start,
  readRepoConfig,
  readSessionState,
  whereOf,
  expectedLabels,
  expectedReceivers,
  BIG_BODY,
  type Harness,
  type Kind,
} from "./context-300-harness.js";

vi.setConfig({ testTimeout: 900_000 });

const config = readRepoConfig();
const BUDGET = CONTEXT_BUDGET;
const HANDOFF_MARK = "HANDOFF-PAYLOAD-300";

// The file a sender's payload to `receiver` must be named after: the round the hook would use, read from
// the session's own plan (round_base + loopbacks + 1, scribe always .1.md). Exact, never a pattern.
function expectedRoundFile(h: Harness, kind: Kind, agent: string, receiver: string): string {
  const w = whereOf(h, kind);
  return roundFileName(agent, receiver, channelRound(readSessionState(w.projectDir, w.session)));
}

// Every (workflow, agent) pair the repo's workflows place an agent node in.
const cases: Array<{ workflow: string; agent: string }> = [];
for (const wf of config.workflows as Array<{ name: string; nodes: Array<{ instance?: string }> }>) {
  const seen = new Set<string>();
  for (const node of wf.nodes) {
    if (!node.instance) continue;
    const inst = (config.workflow_instances as Array<{ name: string; agent: string }>).find(
      (i) => i.name === node.instance
    );
    if (!inst || seen.has(inst.agent)) continue;
    seen.add(inst.agent);
    cases.push({ workflow: wf.name, agent: inst.agent });
  }
}

const KINDS: Kind[] = ["main", "docker", "worktree"];
const sizes: Array<{ kind: Kind; workflow: string; agent: string; hand: boolean; chars: number }> = [];

describe.each(KINDS)("SubagentStart size matrix, %s session", (kind) => {
  let h: Harness;
  beforeAll(async () => {
    h = await makeHarness(`matrix-${kind}`, config);
  }, 900_000);
  afterAll(() => {
    if (h) fs.rmSync(h.tmp, { recursive: true, force: true });
  });

  it.each(cases.map((c) => [c.workflow, c.agent, false] as const))("%s / %s, no hand-off", (workflow, agent) => {
    pickWorkflow(h, kind, workflow);
    clearLane(h, kind, agent);
    const ctx = start(h, kind, agent, `${kind}-${workflow}-${agent}-n`.replace(/\s+/g, "_"));
    sizes.push({ kind, workflow, agent, hand: false, chars: ctx.length });
    expect(ctx.length, "additionalContext over the budget").toBeLessThanOrEqual(BUDGET);
    for (const label of expectedLabels(config, workflow, agent)) {
      expect(ctx, `missing HANDOFF label ${label}`).toContain(`\`HANDOFF: ${label}\``);
    }
    for (const receiver of expectedReceivers(config, workflow, agent, h.root)) {
      expect(ctx, `missing payload file for ${agent} -> ${receiver}`).toContain(
        `${receiver}/${expectedRoundFile(h, kind, agent, receiver)}`
      );
    }
  });

  it.each(cases.map((c) => [c.workflow, c.agent, true] as const))(
    "%s / %s, with a 3,200-character same-run hand-off",
    (workflow, agent) => {
      pickWorkflow(h, kind, workflow);
      clearLane(h, kind, agent);
      // The first hook run of a session mints its run id; a hand-off is stamped with it.
      const id = `${kind}-${workflow}-${agent}-h`.replace(/\s+/g, "_");
      start(h, kind, agent, `${id}-warm`);
      const body = BIG_BODY(HANDOFF_MARK, 3_200);
      expect(body.length).toBeGreaterThanOrEqual(3_008);
      const file = putHandoff(h, kind, agent, "upstream-300.1.md", body);
      const ctx = start(h, kind, agent, id);
      sizes.push({ kind, workflow, agent, hand: true, chars: ctx.length });
      expect(ctx.length, "additionalContext over the budget").toBeLessThanOrEqual(BUDGET);
      for (const label of expectedLabels(config, workflow, agent)) {
        expect(ctx, `missing HANDOFF label ${label}`).toContain(`\`HANDOFF: ${label}\``);
      }
      for (const receiver of expectedReceivers(config, workflow, agent, h.root)) {
        expect(ctx, `missing payload file for ${agent} -> ${receiver}`).toContain(
          `${receiver}/${expectedRoundFile(h, kind, agent, receiver)}`
        );
      }
      // The hand-off reaches the agent in full, or by its absolute lane path (never a preview).
      const inline = ctx.includes(HANDOFF_MARK);
      const byPath = ctx.includes(file);
      expect(inline || byPath, "the same-run hand-off is neither inline nor named by path").toBe(true);
    }
  );
});

afterAll(() => {
  // Printed for the report: the largest starting context each (kind, hand-off) case produced.
  const worst = new Map<string, number>();
  for (const s of sizes) {
    const key = `${s.kind}/${s.hand ? "hand-off" : "no hand-off"}`;
    worst.set(key, Math.max(worst.get(key) ?? 0, s.chars));
  }
  console.info(`context-size-300 largest additionalContext: ${JSON.stringify(Object.fromEntries(worst))}`);
});
