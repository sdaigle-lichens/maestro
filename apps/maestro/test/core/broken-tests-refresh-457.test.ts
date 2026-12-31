// `457`: the broken-tests list after a cold review fix. A builder that hands the fix back to the cold reviewer
// writes its test payload again in that run; the test agent gets that newest file, the cold reviewer nothing
// from the builder, and a builder that did not write it is reported without holding the route back. The routes
// are checked on this project's real config, the delivery with the real installed scripts.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { isBlockingIssue } from "../../src/core/handoff-check.js";
import { brokenTestsRefreshRoutes, handoffRoutes, routesFrom } from "../../src/core/handoff-routes.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";
import { PATHS_ONLY_PAYLOAD } from "../../src/core/step-names.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { configOf, hookSession, SCOPE, type HookSession } from "../helpers/hook-session-457.js";

vi.setConfig({ testTimeout: 30_000 });

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), "utf8");
const real = JSON.parse(read(".claude/maestro.json")) as MaestroConfigV3;
const COLD = "reviewer--cold-review";
const FIXED = "a fix of a cold review FAIL is done";

const cfg = configOf(
  ["backend", COLD, "test"],
  [
    ["main-session", "backend"],
    ["backend", "mr"],
    ["mr", "test"],
    ["mr", COLD, "on-track, a guard file changed"],
    [COLD, "test"],
    [COLD, "backend", "FAIL: blocking finding (cold review)"],
    ["backend", COLD, FIXED],
    ["test", "backend", "tests failed"],
  ],
  { [COLD]: { step: "cold review", payload: "paths only" }, mr: { type: "manager_review" } }
);

describe("457: which hand-backs ask for the test payload again", () => {
  const forWorkflow = (name: string) => {
    const wf = real.workflows.filter((w) => w.name === name);
    return brokenTestsRefreshRoutes(wf, real.workflow_instances);
  };

  it("the Backend workflow's cold review fix, and no other edge of the builder", () => {
    const routes = forWorkflow("Backend");
    expect(routes).toHaveLength(1);
    expect(routes[0]).toMatchObject({ sender: "backend", receiver: "test" });
    expect(routes[0]!.label).toMatch(/^a fix of a cold review FAIL is done/);
  });

  it("it is never a route of its own: the cold reviewer's payloads do not grow", () => {
    const wf = real.workflows.filter((w) => w.name === "Backend");
    const toCold = routesFrom(handoffRoutes(wf, real.workflow_instances), "backend").filter((r) => r.receiver === COLD);
    expect(toCold).toHaveLength(1);
    expect(handoffRoutes(wf, real.workflow_instances)).not.toContainEqual(forWorkflow("Backend")[0]);
  });

  it("a named step that gets the full payload asks for nothing", () => {
    const full = structuredClone(cfg);
    full.workflow_instances.find((i) => i.name === COLD)!.payload = "full";
    expect(brokenTestsRefreshRoutes(cfg.workflows, cfg.workflow_instances)).toHaveLength(1);
    expect(brokenTestsRefreshRoutes(full.workflows, full.workflow_instances)).toEqual([]);
  });
});

describe("457: the file delivery, with the real installed scripts", () => {
  let tmp: string;
  let s: HookSession;
  const file = `.claude/channels/${SCOPE}/test/backend`;
  const body = (test: string) =>
    JSON.stringify({ filesChanged: ["BUILDER-ACCOUNT"], brokenTests: [{ tests: [test] }] });

  beforeEach(async () => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-457-refresh-")));
    s = await hookSession(tmp, "refresh", cfg);
    // What the agent sync writes for a "paths only" step (`syncGeneratedAgents`), so its payload is expected.
    const overlay = path.join(s.root, ".claude", "handoffs", "backend", `${COLD}.md`);
    fs.mkdirSync(path.dirname(overlay), { recursive: true });
    fs.writeFileSync(overlay, PATHS_ONLY_PAYLOAD);
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  /**
   * The builder's first pass and the cold review's FAIL; returns the builder's own context. `followed`: the
   * orchestrator also took each NEXT line, so the plan moves and the fix run writes round 2 of its files.
   */
  function upToTheFinding(followed = false): string {
    const ctx = s.start("backend", "b1");
    s.write("test", "backend.1.md", body("OLD-LIST"));
    s.stop("backend", "b1", "verdict: SUCCESS\nHANDOFF: success");
    if (followed) {
      nextLine("b1", "success");
      s.run("maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    }
    s.start(COLD, "c1");
    s.write("backend", `${COLD}.1.md`, "{}\n");
    s.stop(COLD, "c1", "verdict: FAIL\nHANDOFF: FAIL: blocking finding (cold review)");
    if (followed) nextLine("c1", "FAIL: blocking finding (cold review)", "FAIL");
    // The orchestrator reads, and so clears, what was recorded up to here.
    s.run("maestro-task-status.cjs", ["handoff-issues"]);
    return ctx;
  }

  /** The builder's fix run (a resume of b1). `write` is what it leaves in its lanes. */
  function fixRun(write: () => void): string {
    const old = path.join(s.root, `${file}.1.md`);
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(old, past, past);
    s.start("backend", "b1");
    s.write(COLD, "backend.1.md", JSON.stringify({ broken_tests: "457-x.broken-tests.md" }));
    write();
    return s.stop("backend", "b1", `verdict: SUCCESS\nHANDOFF: ${FIXED}`);
  }

  /** The line the orchestrator gets with this agent's report. */
  function nextLine(id = "b1", label = FIXED, verdict = "SUCCESS"): string {
    return s.run("maestro-next-action.cjs", [], {
      cwd: s.root,
      session_id: "sess-457-aaa",
      hook_event_name: "UserPromptSubmit",
      prompt: `<agent-message from="${id}">\nverdict: ${verdict}\nHANDOFF: ${label}\n</agent-message>`,
    });
  }

  it("the builder is told, in its first context, which file to write again and for which label", () => {
    const ctx = upToTheFinding();
    expect(ctx).toContain("REQUIRED when you hand a cold review fix back");
    expect(ctx).toContain(`\`HANDOFF: ${FIXED}\` → also write \`${file}.1.md\` (for \`test\`)`);
    expect(ctx).toContain("`brokenTests` and your test run");
  });

  it("a builder that wrote it: nothing is reported, the test agent gets the new list, the cold reviewer nothing", () => {
    upToTheFinding();
    fixRun(() => s.write("test", "backend.1.md", body("NEW-LIST")));
    expect(s.state().handoff_issues ?? []).toEqual([]);

    const cold = s.start(COLD, "c2");
    expect(cold).toContain("457-x.broken-tests.md");
    expect(cold).not.toMatch(/BUILDER-ACCOUNT|NEW-LIST|OLD-LIST/);
    expect(cold).not.toContain(`${file}.1.md`);
    const test = s.start("test", "t1");
    expect(test).toContain("NEW-LIST");
    expect(test).not.toContain("OLD-LIST");
  });

  it("a builder that did not is reported with the file, and the route goes on to the cold review", () => {
    upToTheFinding();
    const out = fixRun(() => {});
    expect(out).toContain(`${file}.1.md`);
    expect(out).toContain("does not block the route");
    const issues = s.state().handoff_issues;
    expect(issues).toMatchObject([{ kind: "missing_payload", files: [`${file}.1.md`], non_blocking: true }]);
    expect(isBlockingIssue(issues[0])).toBe(false);

    const line = nextLine();
    expect(line).toContain("before the cold re-review starts");
    expect(line).toMatch(/NEXT: .*@reviewer--cold-review/);
    expect(line).not.toMatch(/ASK/);

    const listed = s.run("maestro-task-status.cjs", ["handoff-issues"]);
    expect(listed).toContain(`TEST PAYLOAD not written again (does not block the route) for HANDOFF: ${FIXED}`);
    expect(listed).toContain(`${file}.1.md`);
  });

  it("the texts ask for the resume before the cold re-review, for both payloads, and never after it started", () => {
    upToTheFinding();
    const out = fixRun(() => {});
    const rules = s.run("maestro-task-status.cjs", ["stop", "handoff-issues"]);
    for (const text of [out, s.run("maestro-task-status.cjs", ["handoff-issues"]), rules]) {
      expect(text).toMatch(/Before that step starts, resume/);
      expect(text).toContain("cold review payload again");
      expect(text).toMatch(/If the cold re-review has already started, do not resume/);
      expect(text).not.toContain("at the latest");
    }
  });

  it("a builder resumed as told: nothing left to report, one cold round, then the test step", () => {
    upToTheFinding(true);
    const cold = () => s.write(COLD, "backend.2.md", JSON.stringify({ broken_tests: "457-x.broken-tests.md" }));
    fixRun(cold);
    expect(nextLine()).toContain("test/backend.2.md again after its cold review fix");
    s.run("maestro-task-status.cjs", ["handoff-issues"]);
    fixRun(() => {
      cold();
      s.write("test", "backend.2.md", body("NEW-LIST"));
    });
    expect(s.state().handoff_issues ?? []).toEqual([]);
    expect(nextLine()).toMatch(/NEXT: .*@reviewer--cold-review/);
    s.start(COLD, "c2");
    s.write("test", `${COLD}.1.md`, "{}\n");
    s.stop(COLD, "c2", "verdict: SUCCESS\nHANDOFF: success");
    expect(nextLine("c2", "success")).toMatch(/NEXT: .*@test/);
  });

  it("a cold review payload missing as well is the issue named, and it blocks", () => {
    upToTheFinding();
    s.start("backend", "b1");
    s.stop("backend", "b1", `verdict: SUCCESS\nHANDOFF: ${FIXED}`);
    const [issue] = s.state().handoff_issues;
    expect(issue).toMatchObject({ kind: "missing_payload", files: [`.claude/channels/${SCOPE}/${COLD}/backend.1.md`] });
    expect(isBlockingIssue(issue)).toBe(true);
  });
});

describe("457: the wording that goes with it", () => {
  it("both builders' test payload text asks for the whole payload again after a cold review fix", () => {
    for (const builder of ["backend", "frontend"]) {
      const text = read(`.claude/handoffs/${builder}/test.md`);
      expect(text).toContain("When you hand a cold review fix back, write this whole payload again in that run");
      expect(text).toContain("`brokenTests` and your test run");
    }
  });

  it("the orchestrator remakes the separate file from the newest payload, before the cold re-review", () => {
    const text = renderRuntime("routing", false);
    expect(text).toContain("before the cold re-review, write that file again");
    expect(text).toContain("the builder's newest test payload");
    expect(text).toContain("never the builder's test payload");
  });

  it("the paths-only step still gets that file's path and no more", () => {
    expect(PATHS_ONLY_PAYLOAD).toContain(".broken-tests.md");
    expect(PATHS_ONLY_PAYLOAD).toContain("Only these paths.");
  });
});
