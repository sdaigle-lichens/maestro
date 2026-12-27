// `196`: the fallback to a human review says a manager verdict recorded later replaces the pending
// human review, and that the brief names which one decided the stop. Checked where the text lives:
// the gate's denial, `review-request`'s fallback words, the orchestrator template, the manager skill.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { checkHumanReview, LATE_VERDICT_NOTE } from "../../src/core/human-review-gate.js";
import { reviewDeliveryWords } from "../../src/core/epics.js";
import { findUpPluginRoot } from "../../src/core/install.js";
import { withStops } from "../helpers/stop-text.js";

const PLUGIN_ROOT = findUpPluginRoot(path.dirname(fileURLToPath(import.meta.url)))!;
const read = (...p: string[]) => fs.readFileSync(path.join(PLUGIN_ROOT, ...p), "utf8");

describe("late manager verdict over a fallback human review (196)", () => {
  it("the note says the verdict replaces the pending review and that the brief records who decided", () => {
    expect(LATE_VERDICT_NOTE).toContain("replaces the pending human review");
    expect(LATE_VERDICT_NOTE).toContain("verdict id");
    expect(LATE_VERDICT_NOTE).toContain("user's answer");
  });

  it("the manager-review gate denial carries it", () => {
    const res = checkHumanReview({
      tasksDir: "/p/.claude/maestro-tasks",
      toolName: "AskUserQuestion",
      state: {
        active_task: "130-foo.md",
        plan: { steps: [{ label: "manager review", status: "pending" }] },
      } as never,
      exists: () => false,
    });
    expect(res.allow).toBe(false);
    expect((res as { reason: string }).reason).toContain(LATE_VERDICT_NOTE);
  });

  it("review-request's fallback words carry it, with and without a recorded manager", () => {
    const base = { id: "m001", epic: "e", round: 1, task: "130-foo.md", file: "f.md" };
    expect(reviewDeliveryWords({ ...base, manager: null }, false)).toContain(LATE_VERDICT_NOTE);
    expect(reviewDeliveryWords({ ...base, manager: "mgr" }, false)).toContain(LATE_VERDICT_NOTE);
  });

  it("the orchestrator template and the manager skill say it", () => {
    const template = withStops(read("templates", "maestro", "SKILL.md")); // 373: the manager-review stop's output
    expect(template).toContain("## Fallback to human review");
    expect(template).toContain("replaces the pending human review");
    expect(template).toContain("the manager's verdict id");
    // 412: manager review requests moved to the manager skill's references/manager-review.md.
    expect(read("skills", "maestro-manager", "references", "manager-review.md")).toContain(
      "replaces that pending human review"
    );
  });
});
