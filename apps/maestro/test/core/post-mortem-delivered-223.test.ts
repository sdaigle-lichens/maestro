import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";

// 223: the digest run as the REAL maestro-post-mortem.js against a real session directory (no mocks).
// A missing_payload whose lane file the orchestrator delivered after the stop (the 104 fallback) is not a
// problem of the run. With nothing delivered, or only an OLDER unstamped file, it is still reported.
const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(findUpPluginRoot(here)!, "scripts", "maestro-post-mortem.js");
const SID = "sess-223-pm";
const STOP = "2026-12-01T10:00:00.000Z";
const STOP_MS = Date.parse(STOP);
const AFTER = new Date(STOP_MS + 5000);
const BEFORE = new Date(STOP_MS - 120000);
const LANE_REL = ".claude/channels/task-045/backend/test.1.md";
const CONSUMED_REL = ".claude/channels/task-045/.consumed/backend/test.1.md";

let root = "";
beforeEach(() => {
  root = fs.mkdtempSync(path.resolve(os.tmpdir(), "pm223-"));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function put(rel: string, when: Date) {
  const file = path.resolve(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{"ok":true}\n');
  fs.utimesSync(file, when, when);
}

// A backend run dispatched at 09:59 that stopped at STOP with a judged missing_payload for LANE_REL.
function writeSession() {
  const dir = path.resolve(root, ".claude", "maestro_sessions", SID);
  fs.mkdirSync(dir, { recursive: true });
  const dispatch = {
    kind: "dispatch",
    ts: "2026-12-01T09:59:00.000Z",
    origin: "main_session",
    agent: "backend",
    agent_id: "p1",
    input: "go",
    offered_skills: { loaded: [], referenced: [] },
  };
  const handoff = {
    kind: "handoff",
    ts: STOP,
    origin: "backend",
    agent_id: "p1",
    status: "success",
    label: "success",
    output: "done",
    handoff_issue: {
      kind: "missing_payload",
      verdict: null,
      label: "success",
      message: `Expected ${LANE_REL}.`,
      files: [LANE_REL],
    },
  };
  fs.writeFileSync(path.resolve(dir, "log.jsonl"), `${JSON.stringify(dispatch)}\n${JSON.stringify(handoff)}\n`);
  fs.writeFileSync(path.resolve(dir, "session.json"), "{}");
}

function digest(): { outcomes: Record<string, number>; problems: Array<{ agent_id: string; handoff_issue?: string }> } {
  const res = spawnSync("node", [SCRIPT, root, "--session", SID, "--json"], { encoding: "utf8" });
  expect(res.status, res.stderr).toBe(0);
  return JSON.parse(res.stdout);
}

describe("post-mortem: a missing_payload delivered after the stop is not a problem (223)", () => {
  it("a lane file written after the stop counts as delivered: no problem, and the run is a success", () => {
    writeSession();
    put(LANE_REL, AFTER);
    const a = digest();
    expect(a.problems).toEqual([]);
    expect(a.outcomes.missing_payload).toBeUndefined();
    expect(a.outcomes.success).toBe(1);
  });

  it("a payload that already moved to .consumed/ after the stop is delivered too", () => {
    writeSession();
    put(CONSUMED_REL, AFTER);
    const a = digest();
    expect(a.problems).toEqual([]);
    expect(a.outcomes.missing_payload).toBeUndefined();
  });

  it("with nothing delivered, missing_payload is still reported", () => {
    writeSession();
    const a = digest();
    expect(a.problems.find((p) => p.agent_id === "p1")?.handoff_issue).toBe("missing_payload");
    expect(a.outcomes.missing_payload).toBe(1);
  });

  it("an OLDER unstamped lane file does not count as delivered: still reported", () => {
    writeSession();
    put(LANE_REL, BEFORE);
    const a = digest();
    expect(a.problems.find((p) => p.agent_id === "p1")?.handoff_issue).toBe("missing_payload");
    expect(a.outcomes.missing_payload).toBe(1);
  });
});
