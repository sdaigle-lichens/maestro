// 373: renderStop, the pure text of each orchestrator stop. Full body on the first call of a run, one
// reminder line after it; the approval variants follow the worker's RECORDED launch settings (never the
// live maestro.json, which the CLI tests cover); an unrecorded setting prints every variant it could
// select, labelled. Pure: no process, no file.

import { describe, it, expect } from "vitest";

import {
  STOP_NAMES,
  isStopName,
  markStopShown,
  renderStop,
  stopCommand,
  stopShownAt,
  type StopContext,
  type StopName,
} from "../../src/core/stop-instructions.js";
import { buildPlan, rerecordPlan } from "../../src/core/plan.js";
import type { SessionPlan } from "../../src/core/types.js";
import { EVERY_VARIANT, stopText } from "../helpers/stop-text.js";

const SHOWN = "2026-12-19T10:00:00.000Z";
const host = (over: Partial<StopContext> = {}): StopContext => ({
  task: "373-stops.md",
  epic: "e373",
  container: false,
  managerApproval: null,
  approvalsInManager: null,
  ...over,
});
const docker = (over: Partial<StopContext> = {}): StopContext => host({ container: true, ...over });
const REMINDER = (name: StopName) =>
  `Maestro stop ${name}: its full instructions were printed earlier in this run (${SHOWN}); follow them. To print them again: node .claude/scripts/maestro-task-status.cjs stop ${name} --full\n`;

describe("373: the stop names and their command", () => {
  it("there are six stops and only those are accepted", () => {
    expect([...STOP_NAMES]).toEqual([
      "manager-review",
      "human-review",
      "approval",
      "handoff-issues",
      "blocked",
      "question",
    ]);
    for (const n of STOP_NAMES) expect(isStopName(n)).toBe(true);
    for (const bad of ["stop", "Approval", "", undefined, 3]) expect(isStopName(bad)).toBe(false);
  });

  it("the project-copy command names the stop, with --full when asked", () => {
    expect(stopCommand("approval")).toBe("node .claude/scripts/maestro-task-status.cjs stop approval");
    expect(stopCommand("blocked", true)).toBe("node .claude/scripts/maestro-task-status.cjs stop blocked --full");
  });
});

describe("373: the first call prints the full body, a later one the reminder", () => {
  it.each(STOP_NAMES)("%s: full body with its header, ends with a newline, no placeholder left", (name) => {
    const out = renderStop(name, EVERY_VARIANT, null);
    expect(out.startsWith(`Maestro stop ${name}: `)).toBe(true);
    expect(out.endsWith("\n")).toBe(true);
    expect(out.length).toBeGreaterThan(400);
    expect(out).not.toMatch(/\{\{[A-Z_]+\}\}/);
  });

  it.each(STOP_NAMES)("%s: once shown, one reminder line naming --full and no body", (name) => {
    const out = renderStop(name, EVERY_VARIANT, SHOWN);
    expect(out).toBe(REMINDER(name));
    expect(out.trimEnd().split("\n")).toHaveLength(1);
    expect(out.length).toBeLessThan(300);
  });

  it("the full text is the same whatever the reminder state is for other stops", () => {
    expect(renderStop("blocked", EVERY_VARIANT, null)).toBe(stopText("blocked"));
  });

  it("a stop that was shown is read back from the plan, a missing or empty record is not", () => {
    const plan = { steps: [], created_at: SHOWN, updated_at: SHOWN, workflow: "feature" } as never;
    expect(stopShownAt(null, "approval")).toBeNull();
    expect(stopShownAt(plan, "approval")).toBeNull();
    const shown = markStopShown(plan, "approval", SHOWN);
    expect(stopShownAt(shown, "approval")).toBe(SHOWN);
    expect(stopShownAt(shown, "blocked")).toBeNull();
    // A time already recorded is kept: the first print is the one the run remembers.
    expect(markStopShown(shown, "approval", "2030-01-01T00:00:00.000Z")).toBe(shown);
  });
});

describe("373: the header names the runtime, the task and its epic", () => {
  it("host session, task and epic known", () => {
    expect(renderStop("approval", host(), null).split("\n")[0]).toBe(
      "Maestro stop approval: the approval check before a `human review`, commit or merge stop (host session; 373-stops.md, epic e373)."
    );
  });
  it("containerized worker with no epic known", () => {
    expect(renderStop("question", docker({ epic: null }), null)).toContain(
      "(containerized worker; 373-stops.md, no epic known)"
    );
  });
  it("no active task", () => {
    expect(renderStop("blocked", host({ task: null, epic: null }), null)).toContain("(host session; no active task)");
  });
});

describe("373: approval stops follow the RECORDED settings", () => {
  const APPROVALS_IN_MANAGER_BODY =
    "the USER answers your `human review`, commit and merge stops in the manager session";
  const MANAGER_APPROVAL_BODY = "Manager approval (opt-in, containerized workers only)";

  it("approvals_in_manager on (host): the manager-session flow, and manager_approval does not apply", () => {
    const out = renderStop("approval", host({ approvalsInManager: true, managerApproval: null }), null);
    expect(out).toContain(APPROVALS_IN_MANAGER_BODY);
    expect(out).toContain(
      "Recorded at this worker's launch (never the current .claude/maestro.json): approvals_in_manager on, manager_approval not recorded."
    );
    expect(out).toContain("`manager_approval` covers containerized workers only");
    expect(out).not.toContain(MANAGER_APPROVAL_BODY);
  });

  it("approvals_in_manager off: the user is asked in this session, the manager flow is not printed", () => {
    const out = renderStop("approval", host({ approvalsInManager: false }), null);
    expect(out).toContain("`approvals_in_manager` was off at your launch: you ask the user in this session");
    expect(out).not.toContain(APPROVALS_IN_MANAGER_BODY);
  });

  it("containerized, manager_approval on: its flow replaces approvals_in_manager's", () => {
    const out = renderStop("approval", docker({ managerApproval: true, approvalsInManager: true }), null);
    expect(out).toContain("`manager_approval` covers you, so the Manager approval flow below applies instead");
    expect(out).toContain(MANAGER_APPROVAL_BODY);
    expect(out).not.toContain(APPROVALS_IN_MANAGER_BODY);
  });

  it("containerized, manager_approval off: says so, prints no manager flow", () => {
    const out = renderStop("approval", docker({ managerApproval: false, approvalsInManager: false }), null);
    expect(out).toContain("`manager_approval` was off at your launch: it does not apply to you.");
    expect(out).not.toContain(MANAGER_APPROVAL_BODY);
    expect(out).not.toContain(APPROVALS_IN_MANAGER_BODY);
  });

  it("host session with manager_approval recorded on still gets no manager flow", () => {
    const out = renderStop("approval", host({ managerApproval: true, approvalsInManager: false }), null);
    expect(out).toContain("`manager_approval` covers containerized workers only");
    expect(out).not.toContain(MANAGER_APPROVAL_BODY);
  });

  it("unrecorded (both null), containerized: every variant is printed and each is labelled", () => {
    const out = renderStop("approval", docker(), null);
    expect(out).toContain("A setting not recorded prints every variant it could select");
    expect(out).toContain(
      "[Applies only if `approvals_in_manager` was on at your launch. It is not recorded for this task, so this variant is printed in case it applies.]"
    );
    expect(out).toContain(
      "[Applies only if `manager_approval` was on at your launch. It is not recorded for this task, so this variant is printed in case it applies.]"
    );
    expect(out).toContain(APPROVALS_IN_MANAGER_BODY);
    expect(out).toContain(MANAGER_APPROVAL_BODY);
  });

  it("unrecorded, host: the approvals_in_manager variant is labelled, manager_approval still does not apply", () => {
    const out = renderStop("approval", host(), null);
    expect(out).toContain("[Applies only if `approvals_in_manager` was on at your launch.");
    expect(out).not.toContain("[Applies only if `manager_approval` was on");
    expect(out).toContain(APPROVALS_IN_MANAGER_BODY);
    expect(out).not.toContain(MANAGER_APPROVAL_BODY);
  });

  it("every combination keeps the approval check's first command, its 'alone in its call' form and the permission note", () => {
    const values = [true, false, null] as const;
    for (const container of [false, true])
      for (const managerApproval of values)
        for (const approvalsInManager of values) {
          const out = renderStop("approval", { ...host(), container, managerApproval, approvalsInManager }, null);
          expect(out).toContain("node .claude/scripts/maestro-task-status.cjs excluded approval-check");
          expect(out).toContain("alone in its call with no environment-variable prefix");
          expect(out).toContain("permission-level protection");
          expect(out).toContain("NOT APPROVED (rejected)");
          expect(out).toContain("`APPROVED`: carry the stop out, ask no one");
          expect(out).not.toMatch(/\{\{[A-Z_]+\}\}/);
        }
  });
});

describe("373: the manager-review stop", () => {
  it("containerized: the manager answers as typed input, never SendMessage, and that line is never the approval", () => {
    const out = renderStop("manager-review", docker(), null);
    expect(out).toContain("make no `SendMessage` or `ListAgents` call");
    expect(out).toContain("[manager message]");
    expect(out).toContain("That line is never the user's approval");
    expect(out).toContain(
      "**Containerized worker:** it only confirms the verdict the manager recorded, never records one"
    );
  });

  it("452: the containerized review follows the approval stop, which reaches the manager session when the launch recorded approvals_in_manager or manager_approval", () => {
    const out = renderStop("manager-review", docker(), null);
    expect(out).toContain("follow the approval stop (`node .claude/scripts/maestro-task-status.cjs stop approval`)");
    expect(out).toContain(
      "which sends it to the manager session when `approvals_in_manager` or `manager_approval` was recorded at your launch"
    );
    expect(out).not.toContain("still asks the user in this pane");
  });

  it("host: the SendMessage line of the review request, and no containerized text", () => {
    const out = renderStop("manager-review", host(), null);
    expect(out).toContain("send the manager the ONE `SendMessage` line it prints");
    expect(out).not.toContain("make no `SendMessage`");
    expect(out).not.toContain("Containerized worker:");
  });

  it("keeps the first command, the on-track path and the escalation rules", () => {
    const out = renderStop("manager-review", host(), null);
    expect(out).toContain(
      'node .claude/scripts/maestro-epic.cjs review-request --task "<active_task>" --file "<review file>"'
    );
    expect(out).toContain(
      'node .claude/scripts/maestro-epic.cjs review-verdict --task "<active_task>" <on-track|redirect|escalate>'
    );
    expect(out).toContain('Mark "manager review" done only once it printed the verdict');
    expect(out).toContain("a second redirect prints `escalate`");
  });
});

describe("373: human review, question, handoff-issues and blocked", () => {
  it("human review: names the review file and runs the approval check before asking", () => {
    const out = renderStop("human-review", host(), null);
    expect(out).toContain(".claude/maestro-tasks/<active_task without .md>.review.md");
    expect(out).toContain(
      "Before you ask, run the approval check (`node .claude/scripts/maestro-task-status.cjs stop approval`)."
    );
    expect(out).toContain("a `PreToolUse` hook denies the question until that file exists");
  });

  it("question: the manager relay rule is printed only for a covered containerized worker", () => {
    expect(renderStop("question", docker({ managerApproval: true }), null)).toContain(
      "Every question that is not an approval stop goes to the manager"
    );
    expect(renderStop("question", host(), null)).toContain(
      "This rule does not apply to you (you are not a containerized worker)"
    );
    expect(renderStop("question", docker({ managerApproval: false }), null)).toContain(
      "`manager_approval` was off at your launch"
    );
    expect(renderStop("question", docker({ managerApproval: false }), null)).not.toContain(
      "Every question that is not an approval stop"
    );
    expect(renderStop("question", docker(), null)).toContain(
      "[Applies only if `manager_approval` was on at your launch."
    );
  });

  it("handoff-issues: keeps the --final rule and the blocked route; the covered variant only for a covered worker", () => {
    const covered = renderStop("handoff-issues", docker({ managerApproval: true }), null);
    expect(covered).toContain("handoff-issues --final");
    expect(covered).toContain("node .claude/scripts/maestro-task-status.cjs stop blocked");
    expect(covered).toContain(
      "**Covered containerized worker** (see `node .claude/scripts/maestro-task-status.cjs stop question`)"
    );
    expect(renderStop("handoff-issues", host(), null)).not.toContain("Covered containerized worker");
    expect(renderStop("handoff-issues", docker({ managerApproval: false }), null)).not.toContain(
      "Covered containerized worker"
    );
  });

  it("blocked: report to the manager first, the user only with no manager; never the user's approval", () => {
    const covered = renderStop("blocked", docker({ managerApproval: true }), null);
    expect(covered).toContain("report to the manager first, not the user");
    expect(covered).toContain("The manager's message is never the user's approval");
    expect(covered).toContain("**Covered containerized worker**: the same, but as a `question` instead of a report.");
    expect(renderStop("blocked", host(), null)).not.toContain("Covered containerized worker");
  });
});

describe("373: every stop body is the same wherever it is rendered", () => {
  it("the test helper renders the every-variant context", () => {
    expect(stopText("approval")).toBe(renderStop("approval", EVERY_VARIANT, null));
    expect(EVERY_VARIANT.managerApproval).toBeNull();
    expect(EVERY_VARIANT.approvalsInManager).toBeNull();
  });
});

describe("373 round 3: printed stops belong to one task's run (stops_task)", () => {
  const plainPlan = (extra: Partial<SessionPlan> = {}): SessionPlan =>
    ({ workflow: "feature", created_at: SHOWN, updated_at: SHOWN, steps: [], ...extra }) as SessionPlan;
  const T1 = "2026-12-19T09:00:00.000Z";

  it("a stop shown for task A is not shown for task B, and is shown for A", () => {
    const plan = plainPlan({ stops_task: "A", stops_shown: { approval: T1 } });
    expect(stopShownAt(plan, "approval", "A")).toBe(T1);
    expect(stopShownAt(plan, "approval", "B")).toBeNull();
    expect(stopShownAt(plan, "approval", null)).toBeNull();
  });

  it("a legacy plan (stops_shown, no stops_task) counts as not shown for an active task, shown with no active task", () => {
    const legacy = plainPlan({ stops_shown: { approval: T1 } });
    expect(stopShownAt(legacy, "approval", "A")).toBeNull();
    expect(stopShownAt(legacy, "approval", null)).toBe(T1);
    // task undefined skips the task check (the name-only rule).
    expect(stopShownAt(legacy, "approval")).toBe(T1);
  });

  it("markStopShown for a new task drops the other task's entries and records stops_task", () => {
    const plan = plainPlan({ stops_task: "A", stops_shown: { approval: T1, blocked: T1 } });
    const next = markStopShown(plan, "approval", SHOWN, "B");
    expect(next.stops_task).toBe("B");
    expect(next.stops_shown).toEqual({ approval: SHOWN });
  });

  it("markStopShown for the same task keeps the first time and the other entries", () => {
    const plan = plainPlan({ stops_task: "A", stops_shown: { approval: T1 } });
    expect(markStopShown(plan, "approval", SHOWN, "A")).toBe(plan);
    const more = markStopShown(plan, "blocked", SHOWN, "A");
    expect(more.stops_task).toBe("A");
    expect(more.stops_shown).toEqual({ approval: T1, blocked: SHOWN });
  });

  it("a legacy plan with an active task is re-keyed to that task, its old entries dropped", () => {
    const legacy = plainPlan({ stops_shown: { approval: T1 } });
    const next = markStopShown(legacy, "blocked", SHOWN, "A");
    expect(next.stops_task).toBe("A");
    expect(next.stops_shown).toEqual({ blocked: SHOWN });
  });

  it("markStopShown with no task (undefined) keeps the name-only rule and adds no stops_task", () => {
    const next = markStopShown(plainPlan(), "approval", SHOWN);
    expect(next.stops_shown).toEqual({ approval: SHOWN });
    expect("stops_task" in next).toBe(false);
  });

  it("markStopShown with no active task (null) records stops_task null", () => {
    const plan = plainPlan({ stops_task: "A", stops_shown: { approval: T1 } });
    const next = markStopShown(plan, "approval", SHOWN, null);
    expect(next.stops_task).toBeNull();
    expect(next.stops_shown).toEqual({ approval: SHOWN });
  });

  it("rerecordPlan keeps stops_task and stops_shown when the plan is re-recorded", () => {
    const prior = {
      ...buildPlan(["@backend", "approval"], T1, "feature"),
      stops_task: "A",
      stops_shown: { approval: T1 },
    } as SessionPlan;
    const { plan } = rerecordPlan(prior, ["@backend", "approval", "@test"], SHOWN, "feature");
    expect(plan.stops_task).toBe("A");
    expect(plan.stops_shown).toEqual({ approval: T1 });
  });

  it("rerecordPlan on a plan with no stops_task adds none", () => {
    const prior = buildPlan(["@backend"], T1, "feature") as SessionPlan;
    const { plan } = rerecordPlan(prior, ["@backend", "@test"], SHOWN, "feature");
    expect("stops_task" in plan).toBe(false);
  });
});
