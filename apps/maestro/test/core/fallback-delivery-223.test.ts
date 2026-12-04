// 223: a payload the ORCHESTRATOR wrote from a subagent's final message (the 104 fallback) carries no run_id
// stamp. Such a file counts as delivered only when it was written AFTER that agent's stop. These cases use
// the real fallbackDeliveries and payloadDeliveredAfter on real files in a literal temp root, nothing mocked.
// The worktree / Docker-worker case is a HAND-BUILT fixture: it is NOT captured live from a container.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";

import { fallbackDeliveries, payloadDeliveredAfter } from "../../src/core/resume-delivery.js";

const ROOT = "/tmp/claude-501/maestro-223-fallback-root";
const LANE = "/tmp/claude-501/maestro-223-fallback-root/.claude/channels/session-sess-139/backend";
const OTHER_RECEIVER = "/tmp/claude-501/maestro-223-fallback-root/.claude/channels/session-sess-139/test";
const OTHER_SCOPE = "/tmp/claude-501/maestro-223-fallback-root/.claude/channels/task-045/backend";
const LEGACY = "/tmp/claude-501/maestro-223-fallback-root/.claude/channels/backend";
const CONSUMED = "/tmp/claude-501/maestro-223-fallback-root/.claude/channels/session-sess-139/.consumed/backend";
const SCOPE = "session-sess-139";
const REL = ".claude/channels/session-sess-139/backend/test.1.md";
const REL_OTHER = ".claude/channels/session-sess-139/test/backend.1.md";

/** The stop time the agent's SubagentStop recorded, and a fixed clock for mtimes. */
const SINCE = "2026-12-01T10:00:00.000Z";
const SINCE_MS = Date.parse(SINCE);
const AFTER = new Date(SINCE_MS + 5_000);
const BEFORE = new Date(SINCE_MS - 120_000);

function put(file: string, runId: string | null, when: Date | null) {
  mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  writeFileSync(file, (runId ? "<!-- maestro:run_id=" + runId + " -->\n" : "") + '{"x":1}\n');
  if (when) utimesSync(file, when, when);
}

beforeEach(() => {
  rmSync(ROOT, { recursive: true, force: true });
});
afterEach(() => {
  rmSync(ROOT, { recursive: true, force: true });
});

describe("fallbackDeliveries lists the orchestrator's unstamped lane files (223)", () => {
  it("returns an unstamped lane file for the receiver, with an empty run_id", () => {
    put(LANE + "/test.1.md", null, AFTER);
    expect(fallbackDeliveries(ROOT, SCOPE, "backend")).toEqual([expect.objectContaining({ file: REL, run_id: "" })]);
  });

  it("leaves out a file stamped with a run id (the normal delivered path)", () => {
    put(LANE + "/test.1.md", "run-139-current", AFTER);
    expect(fallbackDeliveries(ROOT, SCOPE, "backend")).toEqual([]);
  });

  it("leaves out another receiver's lane, another scope and the legacy unscoped root", () => {
    put(OTHER_RECEIVER + "/backend.1.md", null, AFTER);
    put(OTHER_SCOPE + "/test.1.md", null, AFTER);
    put(LEGACY + "/test.1.md", null, AFTER);
    expect(fallbackDeliveries(ROOT, SCOPE, "backend")).toEqual([]);
  });

  it("is empty when the lane does not exist", () => {
    expect(fallbackDeliveries(ROOT, SCOPE, "backend")).toEqual([]);
  });

  // NOT captured live: a hand-built fixture of a Docker worker's worktree run. The orchestrator writes the
  // fallback file into the MAIN checkout's lane (projectDir is the main root), the worktree has no lane.
  it("NOT captured live: a worktree run finds the fallback file in the main checkout's lane", () => {
    put(LANE + "/test.1.md", null, AFTER);
    expect(fallbackDeliveries(ROOT, SCOPE, "backend").map((d) => d.file)).toEqual([REL]);
  });
});

describe("payloadDeliveredAfter: an unstamped payload counts only when written after the stop (223)", () => {
  it("true when the file was written after the agent's stop", () => {
    put(LANE + "/test.1.md", null, AFTER);
    expect(payloadDeliveredAfter(ROOT, [REL], SINCE)).toBe(true);
  });

  it("an OLDER unstamped file is not a delivery: false, so the post-mortem still reports it missing", () => {
    put(LANE + "/test.1.md", null, BEFORE);
    expect(payloadDeliveredAfter(ROOT, [REL], SINCE)).toBe(false);
  });

  it("true when the file already moved to .consumed/ after the stop", () => {
    put(CONSUMED + "/test.1.md", "run-139-current", AFTER);
    expect(payloadDeliveredAfter(ROOT, [REL], SINCE)).toBe(true);
  });

  it("false when any one of several files was not written after the stop", () => {
    put(LANE + "/test.1.md", null, AFTER);
    put(OTHER_RECEIVER + "/backend.1.md", null, BEFORE);
    expect(payloadDeliveredAfter(ROOT, [REL, REL_OTHER], SINCE)).toBe(false);
  });

  it("false for an unparseable or missing stop time, an empty file list, a missing file, or a non-channel path", () => {
    put(LANE + "/test.1.md", null, AFTER);
    expect(payloadDeliveredAfter(ROOT, [REL], "not-a-time")).toBe(false);
    expect(payloadDeliveredAfter(ROOT, [REL], undefined)).toBe(false);
    expect(payloadDeliveredAfter(ROOT, [], SINCE)).toBe(false);
    expect(payloadDeliveredAfter(ROOT, [".claude/channels/session-sess-139/backend/absent.1.md"], SINCE)).toBe(false);
    expect(payloadDeliveredAfter(ROOT, ["src/a.ts"], SINCE)).toBe(false);
  });
});
