// `357` Part 2: a forward condition edge never passes over an unfinished manager or human review stop.
// The next step, the review gate's current stop and renderPlan's <- next marker must agree; a loop-back
// (edge to an earlier step) is unchanged.

import { describe, it, expect } from "vitest";

import { currentReviewStop } from "../../src/core/human-review-gate.js";
import { buildPlan, isReviewStep, nextStepIndex, renderPlan, skippedBefore } from "../../src/core/plan.js";
import type { SessionPlan } from "../../src/core/types.js";

const LABELS = ["@backend", "manager review", "@test", "human review", "@scribe"];
const now = "2026-12-18T10:00:00.000Z";

/** The plan with explicit statuses (`s` per label, default pending) and a route target. */
function planWith(statuses: Record<string, "done" | "pending" | "skipped">, route_target?: number): SessionPlan {
  const p = buildPlan(LABELS, now);
  p.steps = p.steps.map((s) => ({ ...s, status: statuses[s.label] ?? "pending" }));
  if (route_target !== undefined) p.route_target = route_target;
  return p;
}

describe("357: a forward edge routes to the unfinished review stop first", () => {
  it("the review labels are the stops the rule guards", () => {
    expect(isReviewStep("manager review")).toBe(true);
    expect(isReviewStep("human review")).toBe(true);
  });

  it("backend -> test over an open manager review: the manager review is next, then the target", () => {
    const p = planWith({ "@backend": "done" }, 2);
    expect(nextStepIndex(p)).toBe(1);
    expect(currentReviewStop(p)?.label).toBe("manager review");
    expect(
      renderPlan(p)
        .split("\n")
        .find((l) => l.includes("manager review"))
    ).toContain("<- next");
    expect(skippedBefore(p, nextStepIndex(p))).toEqual([]);
  });

  it("once the manager review is done, the edge target is next", () => {
    const p = planWith({ "@backend": "done", "manager review": "done" }, 2);
    expect(nextStepIndex(p)).toBe(2);
    expect(currentReviewStop(p)).toBeNull();
  });

  it("test -> scribe over an open human review: the human review is next, and the gate names it", () => {
    const p = planWith({ "@backend": "done", "manager review": "done", "@test": "done" }, 4);
    expect(nextStepIndex(p)).toBe(3);
    expect(currentReviewStop(p)?.label).toBe("human review");
    expect(skippedBefore(p, 3)).toEqual([]);
  });

  it("two open review stops in the span: the first one comes first", () => {
    const p = planWith({ "@backend": "done" }, 4);
    expect(nextStepIndex(p)).toBe(1);
    expect(currentReviewStop(p)?.label).toBe("manager review");
  });

  it("a review stop already skipped is finished: the edge target is next", () => {
    const p = planWith({ "@backend": "done", "manager review": "skipped" }, 2);
    expect(nextStepIndex(p)).toBe(2);
  });

  it("a route target that is itself a review stop is that stop", () => {
    const p = planWith({ "@backend": "done" }, 1);
    expect(nextStepIndex(p)).toBe(1);
    expect(currentReviewStop(p)?.label).toBe("manager review");
  });

  it("a non-review unfinished step before the review still yields to the review stop", () => {
    const p = planWith({}, 2);
    expect(nextStepIndex(p)).toBe(1);
    expect(currentReviewStop(p)?.label).toBe("manager review");
  });

  it("a forward edge's skips never name a review stop", () => {
    for (const route of [2, 4]) {
      const p = planWith({ "@backend": "done" }, route);
      expect(skippedBefore(p, nextStepIndex(p)).filter(isReviewStep)).toEqual([]);
    }
  });
});

describe("357: loop-backs are unchanged", () => {
  it("an edge to an earlier step routes to that step even with an open review stop after it", () => {
    const p = planWith({}, 0);
    expect(nextStepIndex(p)).toBe(0);
    expect(skippedBefore(p, 0)).toEqual([]);
  });
});
