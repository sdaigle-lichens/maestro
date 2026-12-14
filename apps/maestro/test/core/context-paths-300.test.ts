// `300` acceptance 2-6, through the REAL installed hooks (SubagentStart, SubagentStop, SessionEnd):
//  2. oversized project handoff and report files, and oversized GLOBAL defaults (a throwaway HOME's
//     sqlite), still fit, keep every label, and write the content with no file of its own under the
//     main checkout's `.claude/channels/<scope>/.context/<agent_id>/`, removed when the run ends;
//  3. a resumed agent after a first run that got its shapes or report by path is pointed to a file
//     that still exists;
//  4. a same-run hand-off too large to inline is named by an absolute path, recorded under the
//     agent's id at start, kept in its lane until that agent's stop, then retired and logged as
//     delivered by path; an inlined one behaves as today;
//  5. an interrupted run whose hand-off went by path is neither inlined twice nor lost on restart;
//  6. small contexts are unchanged in content.
// Real git repos under os.tmpdir(); HOME pinned to a throwaway folder; nothing mocked.

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { writeAgentReportDefault } from "../../src/core/report-defaults.js";
import {
  makeHarness,
  pickWorkflow,
  clearLane,
  putHandoff,
  start,
  stop,
  sessionEnd,
  readSessionState,
  readLog,
  readRepoConfig,
  scopeOf,
  pathsIn,
  expectedLabels,
  BIG_BODY,
  type Harness,
} from "./context-300-harness.js";
import { CONTEXT_BUDGET } from "../../src/core/context-budget.js";

vi.setConfig({ testTimeout: 900_000 });

const config = readRepoConfig();
const WF = "Backend";
const AGENT = "backend";
const MARK_SHAPE = "SHAPE-MARK-300";
const MARK_REPORT = "REPORT-MARK-300";
const MARK_GLOBAL = "GLOBAL-REPORT-MARK-300";
const MARK_HAND = "HANDOFF-PAYLOAD-300";

let h: Harness;
beforeAll(async () => {
  h = await makeHarness("paths", config);
  // Oversized PROJECT files: the payload protocol for backend -> test (`.claude/handoffs/<sender>/<receiver>.md`).
  fs.writeFileSync(
    path.join(h.root, ".claude", "handoffs", "backend", "test.md"),
    `${MARK_SHAPE}\n` + BIG_BODY("shape", 9_000)
  );
  // Oversized PROJECT report (`.claude/reports/<id>.md`, the one the hook reads first).
  fs.writeFileSync(
    path.join(h.root, ".claude", "reports", "backend.md"),
    `${MARK_REPORT}\n` + BIG_BODY("report", 9_000)
  );
  // Oversized GLOBAL report default (a throwaway HOME's sqlite), used once the project report is gone.
  writeAgentReportDefault(
    AGENT,
    `${MARK_GLOBAL}\n` + BIG_BODY("global", 9_000),
    path.join(h.home, ".claude", "maestro-report-defaults.sqlite")
  );
}, 900_000);
afterAll(() => {
  if (h) fs.rmSync(h.tmp, { recursive: true, force: true });
});

/** The `.context` folder SubagentStart writes an agent's moved parts into, in the main checkout. */
function contextOf(agentId: string, scope: string): string {
  return path.join(h.root, ".claude", "channels", scope, ".context", agentId);
}

/** Every file that the moved context parts left in `folder`. */
function listFiles(folder: string): string[] {
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder).map((f) => path.join(folder, f));
}

describe("oversized project and global files (2)", () => {
  it.each(["main", "worktree"] as const)(
    "%s session: fits, keeps every label, and moves the big parts to the main checkout's .context",
    (kind) => {
      pickWorkflow(h, kind, WF);
      const scope = scopeOf(h, kind);
      const id = `big-${kind}`;
      const ctx = start(h, kind, AGENT, id);

      expect(ctx.length).toBeLessThanOrEqual(CONTEXT_BUDGET);
      for (const label of expectedLabels(config, WF, AGENT)) {
        expect(ctx).toContain(`\`HANDOFF: ${label}\``);
      }
      // A worktree session reads its own tracked .claude/reports and handoffs, not the main checkout's
      // oversized copies, so the moved-part checks apply to the main session only.
      // Spill pointers must name real files; payload file names are where a route's file will be written.
      for (const p of pathsIn(ctx).filter((q) => q.includes("/.context/")))
        expect(fs.existsSync(p), `named spill file does not exist: ${p}`).toBe(true);
      if (kind === "main") {
        expect(ctx).not.toContain(MARK_REPORT);
        expect(ctx).not.toContain(MARK_SHAPE);
        const moved = listFiles(contextOf(id, scope));
        expect(moved.length, "a moved part is written under the main checkout's .context").toBeGreaterThan(0);
        expect(moved.some((f) => fs.readFileSync(f, "utf8").includes(MARK_REPORT))).toBe(true);
        expect(moved.some((f) => fs.readFileSync(f, "utf8").includes(MARK_SHAPE))).toBe(true);
        expect(ctx).toContain(path.join(h.root, ".claude", "channels", scope, ".context", id));
      }
    }
  );

  it("removes the run's moved parts at the final SessionEnd", () => {
    const scope = scopeOf(h, "main");
    const folder = contextOf("big-main", scope);
    expect(fs.existsSync(folder)).toBe(true);
    sessionEnd(h, "main", "clear");
    expect(fs.existsSync(folder), "the final SessionEnd removes the run's .context").toBe(false);
  });
});

describe("oversized GLOBAL report default (2, no project report file)", () => {
  it("fits, keeps every label, and moves the global report's text to the .context folder", () => {
    fs.rmSync(path.join(h.root, ".claude", "reports", "backend.md"), { force: true });
    pickWorkflow(h, "main", WF);
    const scope = scopeOf(h, "main");
    const id = "global-main";
    const ctx = start(h, "main", AGENT, id);
    expect(ctx.length).toBeLessThanOrEqual(CONTEXT_BUDGET);
    for (const label of expectedLabels(config, WF, AGENT)) {
      expect(ctx).toContain(`\`HANDOFF: ${label}\``);
    }
    expect(ctx).not.toContain(MARK_GLOBAL);
    const moved = listFiles(contextOf(id, scope));
    expect(moved.some((f) => fs.readFileSync(f, "utf8").includes(MARK_GLOBAL))).toBe(true);
    for (const p of pathsIn(ctx)) expect(fs.existsSync(p), `named file does not exist: ${p}`).toBe(true);
  });
});

describe("a resumed agent after a by-path first run (3)", () => {
  it("is pointed only to files that still exist, and its first run's moved parts are still there", () => {
    pickWorkflow(h, "main", WF);
    const scope = scopeOf(h, "main");
    const id = "resume-first";
    const first = start(h, "main", AGENT, id);
    const movedBefore = listFiles(contextOf(id, scope));
    expect(movedBefore.length).toBeGreaterThan(0);
    // A completed run (a kind:"handoff" log entry) is what makes the next SubagentStart a resume.
    stop(h, "main", AGENT, id, "done\nHANDOFF: success");

    const resumed = start(h, "main", AGENT, id);
    expect(resumed).toContain("Resumed run");
    expect(resumed.length).toBeLessThanOrEqual(CONTEXT_BUDGET);
    for (const p of pathsIn(resumed))
      expect(fs.existsSync(p), `resumed agent pointed to a missing file: ${p}`).toBe(true);
    for (const f of movedBefore) expect(fs.existsSync(f), `first run's moved part is gone: ${f}`).toBe(true);
    expect(first.length).toBeGreaterThan(0);
  });
});

describe("a same-run hand-off too large to inline (4)", () => {
  it("is named by absolute path, recorded under the agent id, kept until its stop, then retired and logged via path", () => {
    pickWorkflow(h, "main", WF);
    clearLane(h, "main", AGENT);
    const scope = scopeOf(h, "main");
    start(h, "main", AGENT, "warm-4"); // mints the session's run id
    const file = putHandoff(h, "main", AGENT, "upstream-300.1.md", BIG_BODY(MARK_HAND, 9_000));
    const id = "path-4";
    const ctx = start(h, "main", AGENT, id);

    expect(ctx.length).toBeLessThanOrEqual(CONTEXT_BUDGET);
    expect(ctx).not.toContain(MARK_HAND);
    expect(ctx).toContain(file);
    expect(fs.existsSync(file), "kept in its lane at start").toBe(true);
    expect(readSessionState(h.root, "sess-300-root").path_deliveries?.[id]).toEqual([
      {
        file: `.claude/channels/${scope}/${AGENT}/upstream-300.1.md`,
        sender: "upstream-300",
        run_id: expect.any(String),
      },
    ]);
    expect(readLog(h.root, "sess-300-root").filter((e) => e.kind === "channel_delivery" && e.agent_id === id)).toEqual(
      []
    );

    stop(h, "main", AGENT, id, "done\nHANDOFF: success");
    expect(fs.existsSync(file), "retired by the agent's stop").toBe(false);
    const delivered = readLog(h.root, "sess-300-root").filter(
      (e) => e.kind === "channel_delivery" && e.agent_id === id
    );
    expect(delivered.length).toBe(1);
    expect(delivered[0].via).toBe("path");
    expect(delivered[0].log).toContain("(path)");
    expect(delivered[0].via).not.toBe("resume");
  });

  it("an inlined hand-off behaves as today: inline, retired at start, logged without a path", () => {
    pickWorkflow(h, "main", WF);
    clearLane(h, "main", AGENT);
    start(h, "main", AGENT, "warm-4b");
    const file = putHandoff(h, "main", AGENT, "upstream-300.1.md", `${MARK_HAND}\nsmall payload\n`);
    const id = "inline-4";
    const ctx = start(h, "main", AGENT, id);
    expect(ctx).toContain(MARK_HAND);
    expect(ctx).not.toContain(file);
    expect(fs.existsSync(file), "retired at start").toBe(false);
    const delivered = readLog(h.root, "sess-300-root").filter(
      (e) => e.kind === "channel_delivery" && e.agent_id === id
    );
    expect(delivered.length).toBe(1);
    expect(delivered[0].via).toBeUndefined();
    expect(readSessionState(h.root, "sess-300-root").path_deliveries?.[id]).toBeUndefined();
  });
});

describe("an interrupted by-path run (5)", () => {
  it("is neither inlined twice nor lost when the agent is started again", () => {
    pickWorkflow(h, "main", WF);
    clearLane(h, "main", AGENT);
    const scope = scopeOf(h, "main");
    start(h, "main", AGENT, "warm-5");
    const file = putHandoff(h, "main", AGENT, "upstream-300.1.md", BIG_BODY(MARK_HAND, 9_000));

    // Run one is cut off before its stop: its hand-off went by path and stays in the lane.
    const cut = start(h, "main", AGENT, "cut-5");
    expect(cut).toContain(file);
    expect(readSessionState(h.root, "sess-300-root").path_deliveries?.["cut-5"]).toBeDefined();

    // The agent is started again (a new run of the same session).
    const again = start(h, "main", AGENT, "again-5");
    const mentions = again.split(file).length - 1;
    const inlined = again.split(MARK_HAND).length - 1;
    expect(mentions + inlined, "the hand-off is delivered exactly once").toBe(1);
    expect(readSessionState(h.root, "sess-300-root").path_deliveries?.["cut-5"]).toBeUndefined();
    expect(fs.existsSync(file), "not lost: still in the lane for the run that now owns it").toBe(true);

    // The cut-off run's late stop must not retire a file the new run owns.
    stop(h, "main", AGENT, "cut-5", "late\nHANDOFF: success");
    expect(fs.existsSync(file)).toBe(true);
    expect(
      readLog(h.root, "sess-300-root").filter((e) => e.kind === "channel_delivery" && e.agent_id === "cut-5")
    ).toEqual([]);

    // The owning run's stop retires it, once.
    stop(h, "main", AGENT, "again-5", "done\nHANDOFF: success");
    expect(fs.existsSync(file)).toBe(false);
    expect(
      readLog(h.root, "sess-300-root").filter((e) => e.kind === "channel_delivery" && e.agent_id === "again-5")
    ).toHaveLength(1);
    expect(scope).toBeTruthy();
  });
});

describe("a small starting context (6)", () => {
  it("is unchanged in content: no moved parts, no .context folder, and the same text on every start", () => {
    // The main session reads the main checkout's files, which this check shrinks first. (A worktree
    // session reads its own committed shapes and can exceed the budget with no change of this run.)
    pickWorkflow(h, "main", WF);
    const scope = scopeOf(h, "main");
    clearLane(h, "main", AGENT);
    fs.writeFileSync(path.join(h.root, ".claude", "handoffs", "backend", "test.md"), "small shape\n");
    fs.writeFileSync(path.join(h.root, ".claude", "reports", "backend.md"), "small report\n");
    const a = start(h, "main", AGENT, "small-a");
    const b = start(h, "main", AGENT, "small-b");
    expect(a.length).toBeLessThanOrEqual(CONTEXT_BUDGET);
    expect(b.length).toBeLessThanOrEqual(CONTEXT_BUDGET);
    expect(
      pathsIn(a).filter((p) => p.includes("/.context/")),
      "nothing moved: no .context pointer lines"
    ).toEqual([]);
    expect(fs.existsSync(path.join(h.root, ".claude", "channels", scope, ".context", "small-a"))).toBe(false);
    expect(a).not.toContain(MARK_GLOBAL);
    expect(a).toContain("small report");
    for (const label of expectedLabels(config, WF, AGENT)) {
      expect(a).toContain(`\`HANDOFF: ${label}\``);
      expect(b).toContain(`\`HANDOFF: ${label}\``);
    }
  });
});
