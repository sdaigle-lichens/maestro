// `359`: re-recording a plan keeps each matching step's status. The pure rules (rerecordPlan in
// src/core/plan.ts) and the CLI's Kept/Reopened lines, through the plugin's own maestro-task-status.cjs
// against a temp project with a pinned HOME and session id. Nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildPlan, nextStepIndex, renderPlan, rerecordPlan } from "../../src/core/plan.js";
import type { SessionPlan } from "../../src/core/types.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(here, "../../../../plugins/maestro/scripts/maestro-task-status.cjs");
const NOW = "2026-12-19T10:00:00.000Z";
const LATER = "2026-12-19T11:00:00.000Z";

type St = "done" | "pending" | "skipped";

/** A plan for `labels` with explicit statuses by position (`statuses[i]` for step i, default pending). */
function planOf(labels: string[], statuses: St[] = [], extra: Partial<SessionPlan> = {}): SessionPlan {
  const p = buildPlan(labels, NOW, "feature");
  p.steps = p.steps.map((s, i) => ({ ...s, status: statuses[i] ?? "pending" }));
  return { ...p, ...extra };
}

const statusesOf = (p: SessionPlan) => p.steps.map((s) => s.status);
const labelsOf = (p: SessionPlan) => p.steps.map((s) => s.label);

describe("359: rerecordPlan — status carried by label", () => {
  it("one inserted step keeps the finished step done, and the new step is the next one", () => {
    const prior = planOf(["@backend", "@test"], ["done", "pending"]);
    const { plan, kept, reopened } = rerecordPlan(prior, ["@backend", "@reviewer-cold", "@test"], LATER, "feature");
    expect(labelsOf(plan)).toEqual(["@backend", "@reviewer-cold", "@test"]);
    expect(statusesOf(plan)).toEqual(["done", "pending", "pending"]);
    expect(kept).toEqual(["@backend"]);
    expect(reopened).toEqual([]);
    expect(nextStepIndex(plan)).toBe(1);
    expect(
      renderPlan(plan)
        .split("\n")
        .find((l) => l.includes("@reviewer-cold"))
    ).toContain("<- next");
  });

  it("a finished step is kept as skipped too, and the plan takes the new time and workflow", () => {
    const prior = planOf(["@backend", "@test"], ["skipped", "pending"]);
    const { plan, kept } = rerecordPlan(prior, ["@backend", "@test", "@scribe"], LATER, "other");
    expect(statusesOf(plan)).toEqual(["skipped", "pending", "pending"]);
    expect(kept).toEqual(["@backend"]);
    expect(plan.created_at).toBe(LATER);
    expect(plan.updated_at).toBe(LATER);
    expect(plan.workflow).toBe("other");
  });

  it("repeated labels map copy for copy, in order", () => {
    const prior = planOf(["@backend", "@test", "@backend"], ["done", "pending", "skipped"]);
    const { plan } = rerecordPlan(prior, ["@backend", "@scribe", "@backend"], LATER, "feature");
    expect(statusesOf(plan)).toEqual(["done", "pending", "skipped"]);
  });

  it("a repeated label whose count changed is ambiguous: every copy stays pending", () => {
    const prior = planOf(["@backend", "@backend"], ["done", "done"]);
    const grown = rerecordPlan(prior, ["@backend", "@backend", "@backend"], LATER, "feature");
    expect(statusesOf(grown.plan)).toEqual(["pending", "pending", "pending"]);
    expect(grown.kept).toEqual([]);
    const shrunk = rerecordPlan(prior, ["@backend"], LATER, "feature");
    expect(statusesOf(shrunk.plan)).toEqual(["pending"]);
  });

  it("a new label is pending, and a removed label is dropped (a removed mark-task-done step too)", () => {
    const prior = planOf(["@old", "@backend", "mark-task-done"], ["done", "done", "done"]);
    const { plan, kept } = rerecordPlan(prior, ["@backend", "@fresh"], LATER, "feature");
    expect(labelsOf(plan)).toEqual(["@backend", "@fresh"]);
    expect(statusesOf(plan)).toEqual(["done", "pending"]);
    expect(kept).toEqual(["@backend"]);
  });

  it("a step with an invalid status in the old plan is pending", () => {
    const prior = planOf(["@backend"]);
    prior.steps[0] = { ...prior.steps[0], status: "bogus" as unknown as St };
    expect(statusesOf(rerecordPlan(prior, ["@backend"], LATER, "feature").plan)).toEqual(["pending"]);
  });

  it("no usable prior plan is a fresh plan", () => {
    for (const prior of [null, undefined, planOf([])]) {
      const { plan, kept, reopened } = rerecordPlan(prior as SessionPlan | null, ["@backend", "@test"], NOW, "feature");
      expect(plan).toEqual(buildPlan(["@backend", "@test"], NOW, "feature"));
      expect(kept).toEqual([]);
      expect(reopened).toEqual([]);
    }
  });

  it("the loop-back count is kept, and a route target is dropped", () => {
    const prior = planOf(["@backend", "@test"], ["pending", "pending"], { loopbacks: 2, route_target: 0 });
    const { plan } = rerecordPlan(prior, ["@backend", "@test", "@scribe"], LATER, "feature");
    expect(plan.loopbacks).toBe(2);
    expect(plan.route_target).toBeUndefined();
  });

  it("a prior plan without a loop-back count gets no loopbacks key", () => {
    const { plan } = rerecordPlan(planOf(["@backend"]), ["@backend"], LATER, "feature");
    expect("loopbacks" in plan).toBe(false);
  });
});

describe("359: a finished review stop goes back to pending after a new unfinished step", () => {
  it("a new unfinished step inserted before a done manager review reopens it", () => {
    const prior = planOf(["@backend", "manager review", "@test"], ["done", "done", "pending"]);
    const { plan, kept, reopened } = rerecordPlan(
      prior,
      ["@backend", "@reviewer-cold", "manager review", "@test"],
      LATER,
      "feature"
    );
    expect(statusesOf(plan)).toEqual(["done", "pending", "pending", "pending"]);
    expect(reopened).toEqual(["manager review"]);
    expect(kept).toEqual(["@backend"]);
    expect(nextStepIndex(plan)).toBe(1);
  });

  it("a skipped review stop is reopened the same way", () => {
    const prior = planOf(["@backend", "human review"], ["done", "skipped"]);
    const { plan, reopened } = rerecordPlan(prior, ["@backend", "@extra", "human review"], LATER, "feature");
    expect(statusesOf(plan)).toEqual(["done", "pending", "pending"]);
    expect(reopened).toEqual(["human review"]);
  });

  it("a new step inserted after a done review leaves the review done", () => {
    const prior = planOf(["@backend", "manager review", "@test"], ["done", "done", "pending"]);
    const { plan, reopened } = rerecordPlan(
      prior,
      ["@backend", "manager review", "@test", "@reviewer-cold"],
      LATER,
      "feature"
    );
    expect(statusesOf(plan)).toEqual(["done", "done", "pending", "pending"]);
    expect(reopened).toEqual([]);
  });

  it("a pending step moved ahead of a done review reopens it", () => {
    const prior = planOf(["@backend", "manager review", "@test"], ["pending", "done", "pending"]);
    const { plan, reopened } = rerecordPlan(prior, ["@test", "manager review", "@backend"], LATER, "feature");
    expect(statusesOf(plan)).toEqual(["pending", "pending", "pending"]);
    expect(reopened).toEqual(["manager review"]);
  });

  it("a loop-back that kept the review done does not reopen it when a step is added after it", () => {
    const prior = planOf(["@backend", "manager review", "@test"], ["pending", "done", "pending"], { loopbacks: 1 });
    const { plan, reopened } = rerecordPlan(
      prior,
      ["@backend", "manager review", "@test", "@reviewer-cold"],
      LATER,
      "feature"
    );
    expect(statusesOf(plan)).toEqual(["pending", "done", "pending", "pending"]);
    expect(reopened).toEqual([]);
    expect(plan.loopbacks).toBe(1);
  });
});

// ---- CLI: the plugin's own maestro-task-status.cjs on a temp project ----

const SESS = "sess-359-aaaa";
let tmp: string;
let root: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-359-")));
  root = path.join(tmp, "repo");
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(root, ".claude", "maestro_sessions", SESS), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  writeState({ workflow: "feature" });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const sessionFile = () => path.join(root, ".claude", "maestro_sessions", SESS, "session.json");
const readState = (): { plan?: SessionPlan; [k: string]: unknown } =>
  JSON.parse(fs.readFileSync(sessionFile(), "utf8"));
const writeState = (s: unknown) => fs.writeFileSync(sessionFile(), JSON.stringify(s, null, 2));

function cli(...args: string[]) {
  const r = runScript([SCRIPT, ...args], {
    encoding: "utf8",
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SESS }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

describe("359: the plan command's Kept / Reopened output", () => {
  it("a first record names no carried step", () => {
    const r = cli("plan", "@backend", "manager review", "@test");
    expect(r.code).toBe(0);
    expect(r.stdout.split("\n")[0]).toBe("Maestro plan: recorded 3 step(s).");
    expect(r.stdout).not.toContain("Kept from the earlier plan");
    expect(r.stdout).not.toContain("Reopened");
  });

  it("an inserted step keeps the finished @backend, names it as kept, and plan-show names the new step next", () => {
    cli("plan", "@backend", "@test");
    expect(cli("plan-step", "@backend", "done").code).toBe(0);
    const r = cli("plan", "@backend", "@reviewer-cold", "@test");
    expect(r.code).toBe(0);
    expect(r.stdout.split("\n")[0]).toBe(
      'Maestro plan: recorded 3 step(s). Kept from the earlier plan: "@backend" (finished).'
    );
    expect(r.stdout).not.toContain("Reopened");
    const show = cli("plan-show");
    expect(show.stdout.split("\n").find((l) => l.includes("@reviewer-cold"))).toContain("<- next");
    expect(readState().plan?.steps.map((s) => s.status)).toEqual(["done", "pending", "pending"]);
  });

  it("a done manager review after an inserted step is named as reopened, not kept", () => {
    cli("plan", "@backend", "manager review", "@test");
    cli("plan-step", "@backend", "done");
    cli("plan-step", "manager review", "done");
    const r = cli("plan", "@backend", "@reviewer-cold", "manager review", "@test");
    expect(r.stdout.split("\n")[0]).toBe(
      'Maestro plan: recorded 4 step(s). Kept from the earlier plan: "@backend" (finished). Reopened (a new step now runs before it): "manager review".'
    );
    expect(readState().plan?.steps.map((s) => s.status)).toEqual(["done", "pending", "pending", "pending"]);
  });

  it("a loop-back still resets from its step, counts a loop-back, and keeps the earlier steps", () => {
    cli("plan", "@backend", "@test");
    cli("plan-step", "@backend", "done");
    cli("plan-step", "@test", "done");
    cli("plan", "@backend", "@reviewer-cold", "@test");
    cli("plan-step", "@backend", "done");
    cli("plan-step", "@reviewer-cold", "done");
    const reset = cli("plan-step", "@backend", "pending");
    expect(reset.code).toBe(0);
    const p = readState().plan!;
    expect(p.steps.map((s) => s.status)).toEqual(["pending", "pending", "pending"]);
    expect(p.loopbacks).toBe(1);
  });

  it("mark-task-done is still refused, and the recorded plan is unchanged", () => {
    cli("plan", "@backend", "@test");
    cli("plan-step", "@backend", "done");
    const before = readState().plan;
    const r = cli("plan", "@backend", "mark-task-done");
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("plan REFUSED");
    expect(readState().plan).toEqual(before);
  });
});
