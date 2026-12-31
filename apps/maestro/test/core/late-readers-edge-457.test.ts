// `457`: the missing-payload issue of a hand-back keeps the edge it was routed by when the label was a near
// miss (the bare success receiver name), and an exact label carries none. Checked two ways: the function that
// builds the issue (`checkPayload`), and the printed `handoff-issues` line from a real hook run, on time,
// landed and settled alike. The resume check's own recorded issue is a different record (no edge); its
// wording is a known follow-up, so it is not asserted here.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { checkPayload } from "../../src/core/handoff-check.js";
import { configOf, hookSession, type Edge, type HookSession } from "../helpers/hook-session-457.js";

const FAIL_EDGE = "FAIL: backend code";
const EDGES: Edge[] = [
  ["main-session", "backend"],
  ["backend", "reviewer"],
  ["reviewer", "scribe"],
  ["reviewer", "backend", FAIL_EDGE],
];
const cfg = configOf(["backend", "reviewer", "scribe"], EDGES);

const ROUTES = [
  { label: "success", receiver: "scribe", channelFile: ".claude/channels/task-457/scribe/reviewer.1.md" },
  { label: FAIL_EDGE, receiver: "backend", channelFile: ".claude/channels/task-457/backend/reviewer.1.md" },
];
const nothingWritten = () => false;

const WHEN = ["on time", "landed", "settled"] as const;
type When = (typeof WHEN)[number];
const report = (verdict: string, label: string) => `verdict: ${verdict}\nHANDOFF: ${label}`;

let tmp: string;
beforeEach(() => (tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-457-edge-")))));
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Reviewer ends with `message` and writes no payload; returns the printed `handoff-issues` output. */
async function printedIssues(when: When, message: string): Promise<string> {
  const s: HookSession = await hookSession(tmp, "late-edge", cfg);
  s.run("maestro-task-status.cjs", ["plan-step", "@backend", "done"]);
  s.start("reviewer", "r1");
  if (when === "on time") s.stop("reviewer", "r1", message);
  else s.stopThenHandback("reviewer", "r1", message);
  return s.run("maestro-task-status.cjs", ["handoff-issues"]);
}

describe("457: a near-miss label with no payload keeps its edge", () => {
  it("checkPayload: a near-miss label carries the edge it was routed by", () => {
    // The sender's full routes (`allRoutes`) let the bare receiver name resolve to its success edge.
    const issue = checkPayload(report("SUCCESS", "Scribe"), ROUTES, nothingWritten, ROUTES);
    expect(issue).toMatchObject({ kind: "missing_payload", label: "Scribe", edge: "success" });
  });

  it("checkPayload: an exact label carries no edge field", () => {
    const issue = checkPayload(report("FAIL", FAIL_EDGE), ROUTES, nothingWritten, ROUTES);
    expect(issue).toMatchObject({ kind: "missing_payload", label: FAIL_EDGE });
    expect(issue).not.toHaveProperty("edge");
  });

  it.each(WHEN)("%s: handoff-issues prints the edge for the near miss", async (when) => {
    const out = await printedIssues(when, report("SUCCESS", "scribe"));
    expect(out).toContain("routed scribe -> success; NO PAYLOAD written for HANDOFF: scribe");
  });

  it.each(WHEN)("%s: an exact label prints no route part", async (when) => {
    const out = await printedIssues(when, report("FAIL", FAIL_EDGE));
    expect(out).toContain(`NO PAYLOAD written for HANDOFF: ${FAIL_EDGE}`);
    expect(out).not.toContain("routed ");
  });
});
