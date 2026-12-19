// `361`: per-round channel file names, in-process. The pure helpers only; the hook-level loops are
// @test's (backend -> test -> backend -> test with backend resumed).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  highestLaneRound,
  matchesRoundFile,
  newestRounds,
  roundFileName,
  roundFileOf,
} from "../../src/core/handoff-channels.js";
import { channelRound, rerecordPlan } from "../../src/core/plan.js";
import { dropResolvedMissingPayloads, givenRound, recordGivenRound } from "../../src/core/resume-delivery.js";
import type { HandoffIssueRecord, MaestroSession } from "../../src/core/types.js";

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-361-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const put = (...parts: string[]) => {
  const f = path.join(tmp, ".claude", "channels", ...parts);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, "{}\n");
};

describe("round names (361)", () => {
  it("no plan is round 1; the round is round_base + loopbacks + 1", () => {
    expect(channelRound({})).toBe(1);
    const plan = { steps: [{ label: "@backend", status: "pending" }], created_at: "", updated_at: "" };
    expect(channelRound({ plan } as MaestroSession)).toBe(1);
    expect(channelRound({ plan: { ...plan, loopbacks: 2 } } as MaestroSession)).toBe(3);
    expect(channelRound({ plan: { ...plan, loopbacks: 1, round_base: 4 } } as MaestroSession)).toBe(6);
  });

  it("the scribe lane always writes .1.md; other lanes the round", () => {
    expect(roundFileName("backend", "test", 3)).toBe("backend.3.md");
    expect(roundFileName("backend", "scribe", 3)).toBe("backend.1.md");
    expect(roundFileName("backend", "test", null)).toBe("backend.1.md");
    expect(roundFileOf("backend.10.md")).toEqual({ sender: "backend", round: 10 });
    expect(roundFileOf("notes.md")).toBeNull();
  });

  it("matches by lane and sender at any round at or above the minimum", () => {
    const want = ".claude/channels/s/test/backend.1.md";
    expect(matchesRoundFile(want, ".claude/channels/s/test/backend.2.md")).toBe(true);
    expect(matchesRoundFile(want, ".claude/channels/s/test/backend.2.md", 3)).toBe(false);
    expect(matchesRoundFile(want, ".claude/channels/s/test/reviewer.2.md")).toBe(false);
    expect(matchesRoundFile(want, ".claude/channels/s/other/backend.2.md")).toBe(false);
  });

  it("newest round per sender by number (10 beats 2); scribe keeps everything", () => {
    const names = ["backend.2.md", "backend.10.md", "reviewer.1.md"];
    const r = newestRounds(names, (n) => n, "test");
    expect(r.newest.sort()).toEqual(["backend.10.md", "reviewer.1.md"]);
    expect(r.superseded).toEqual([{ item: "backend.2.md", by: 10 }]);
    expect(newestRounds(names, (n) => n, "scribe").superseded).toEqual([]);
  });

  it("highestLaneRound scans lanes and .consumed, never the scribe lane", () => {
    put("task-361", "test", "backend.3.md");
    put("task-361", ".consumed", "backend", "test.5.md");
    put("task-361", "scribe", "backend.9.md");
    expect(highestLaneRound(tmp, "task-361")).toBe(5);
    expect(highestLaneRound(tmp, "task-999")).toBe(0);
  });

  it("a re-recorded plan keeps its round_base", () => {
    const prior = {
      steps: [{ label: "@backend", status: "done" as const }],
      created_at: "",
      updated_at: "",
      round_base: 4,
    };
    expect(rerecordPlan(prior, ["@backend", "@test"], "now", null).plan.round_base).toBe(4);
  });
});

describe("given round (361, F9)", () => {
  it("a missing payload is resolved only by a file of the sender's given round or later", () => {
    const state = recordGivenRound({} as MaestroSession, "b1", 2);
    expect(givenRound(state, "b1")).toBe(2);
    expect(givenRound(state, "other")).toBeNull();
    const issue = {
      kind: "missing_payload",
      agent: "test",
      agent_id: "b1",
      message: "",
      ts: new Date(0).toISOString(),
      files: [".claude/channels/s/test/backend.1.md"],
    } as unknown as HandoffIssueRecord;
    const old = [{ file: ".claude/channels/s/test/backend.1.md", sender: "backend", run_id: "r" }];
    const now = [{ file: ".claude/channels/s/test/backend.2.md", sender: "backend", run_id: "r" }];
    const min = (aid: string) => givenRound(state, aid);
    expect(dropResolvedMissingPayloads([issue], old, undefined, min)).toHaveLength(1);
    expect(dropResolvedMissingPayloads([issue], now, undefined, min)).toEqual([]);
    // No record: today's rule, any round.
    expect(dropResolvedMissingPayloads([issue], old)).toEqual([]);
  });
});
