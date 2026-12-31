// `457` (test agent, independent): the missing-payload check of a resumed receiver must give the same answer for a
// hand-back that landed late as for the same report on time (ticket: every reader of a logged label gives the same
// answer, including the missing-payload check on a resume). Real installed scripts, real hook sessions.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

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
beforeEach(() => (tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-457-late-resume-")))));
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const payload = `.claude/channels/${SCOPE}/scribe/reviewer.1.md`;

async function ended(when: "on time" | "late", verdict: string | null, label: string): Promise<HookSession> {
  const s = await hookSession(tmp, "late-resume", cfg);
  s.run("maestro-task-status.cjs", ["plan-step", "@backend", "done"]);
  s.start("reviewer", "r1");
  const message = `${verdict ? `verdict: ${verdict}\n` : ""}HANDOFF: ${label}`;
  if (when === "late") s.stopThenHandback("reviewer", "r1", message);
  else s.stop("reviewer", "r1", message);
  return s;
}

describe.each(["on time", "late"] as const)("457: the resumed receiver's missing-payload check, %s", (when) => {
  it("SUCCESS to the success receiver names the payload the receiver's resume must have", async () => {
    const s = await ended(when, "SUCCESS", "scribe");
    expect(s.run("maestro-resume-target.cjs", ["scribe"])).toContain(`missing: ${payload} (from reviewer)`);
  });

  it.each([
    ["FAIL", "scribe"],
    [null, "scribe"],
  ])("verdict %s to the success receiver asks for no payload", async (verdict, label) => {
    const s = await ended(when, verdict, label);
    expect(s.run("maestro-resume-target.cjs", ["scribe"])).not.toContain("missing:");
  });
});
