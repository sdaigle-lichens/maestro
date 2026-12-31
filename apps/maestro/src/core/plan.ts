// The orchestrator's success-path plan (`083`, `348`): built from the workflow's success path, marked
// step by step, reset by a loop-back. One implementation for `maestro-task-status.cjs` (`plan`,
// `plan-step`, `next`), `maestro-set-session-workflow.cjs` (builds it on record) and the
// `UserPromptSubmit` hook `maestro-next-action.js` (advances it on a report). Pure and `fs`-free.
//
// Statuses: `pending`, `done`, and `skipped` (`348`), which counts as finished everywhere `done` does
// (the review gate's current stop, `done`'s refusal, the rendered list).
//
// A hook only ever marks an `@<instance>` step whose instance resolves to the stopping agent's type.
// Review stops (`manager review`, `human review`) and skill steps (`/<skill>`) have no agent, so no
// hook path can mark them: the model does, with `plan-step`.

import { bareAgentName, successPathSteps } from "./success-path.js";
import type { MaestroInstanceV3, MaestroWorkflowV3, PlanStepStatus, SessionPlan } from "./types.js";

export const PLAN_STEP_STATUSES: readonly PlanStepStatus[] = ["done", "pending", "skipped"];
export const MANAGER_REVIEW_STEP = "manager review";
export const HUMAN_REVIEW_STEP = "human review";

export type PlanStep = SessionPlan["steps"][number];

/** `done` or `skipped`: nothing left to run for this step. */
export function isStepFinished(step: { status?: unknown } | null | undefined): boolean {
  return !!step && (step.status === "done" || step.status === "skipped");
}

export function isPlanStepStatus(s: unknown): s is PlanStepStatus {
  return typeof s === "string" && (PLAN_STEP_STATUSES as readonly string[]).includes(s);
}

export function isReviewStep(label: string): boolean {
  return label === MANAGER_REVIEW_STEP || label === HUMAN_REVIEW_STEP;
}

/** A session state's plan when it is a usable one (a non-empty step list), else null. */
export function planOf(state: { plan?: unknown } | null | undefined): SessionPlan | null {
  const plan = state && (state.plan as SessionPlan | null | undefined);
  return plan && Array.isArray(plan.steps) && plan.steps.length ? plan : null;
}

/** A fresh plan, every step pending. */
export function buildPlan(labels: string[], nowIso: string, workflow?: string | null): SessionPlan {
  return {
    steps: labels.map((label) => ({ label, status: "pending" as const })),
    created_at: nowIso,
    updated_at: nowIso,
    ...(workflow ? { workflow } : {}),
  };
}

export type RerecordResult = {
  plan: SessionPlan;
  /** Labels whose finished status (done or skipped) was carried over from the old plan. */
  kept: string[];
  /** Finished review stops reopened because a new unfinished step now runs before them. */
  reopened: string[];
};

/**
 * `359`: `plan <labels...>` over an existing plan. Each new step takes the status of the matching old
 * step: the k-th copy of a label maps to the old k-th copy, only when both plans hold that label the
 * same number of times (otherwise every copy is ambiguous and stays pending); a new label is pending; a
 * removed label is dropped. A finished review stop goes back to pending when an unfinished step runs
 * before it that did not run before it in the old plan (a new or ambiguous step, or one moved ahead of
 * it), so new work never lands past the review that gate forces. The loop-back count is kept; the routed
 * target is dropped (its index no longer holds). No usable old plan: a fresh one (`buildPlan`).
 */
export function rerecordPlan(
  prior: SessionPlan | null | undefined,
  labels: string[],
  nowIso: string,
  workflow?: string | null
): RerecordResult {
  const fresh = buildPlan(labels, nowIso, workflow);
  const old = prior && Array.isArray(prior.steps) ? prior.steps : [];
  if (!old.length) return { plan: fresh, kept: [], reopened: [] };
  const count = (list: readonly unknown[], l: string) => list.filter((x) => x === l).length;
  const oldLabels = old.map((s) => s.label);
  const seen = new Map<string, number>();
  // For each new step: the index of its old match, or -1 (new or ambiguous).
  const match = labels.map((label) => {
    const k = seen.get(label) ?? 0;
    seen.set(label, k + 1);
    if (count(oldLabels, label) !== count(labels, label)) return -1;
    let n = -1;
    return old.findIndex((s) => s.label === label && ++n === k);
  });
  const steps = fresh.steps.map((s, i) => {
    const o = match[i] === -1 ? null : old[match[i]];
    return o && isPlanStepStatus(o.status) ? { ...s, status: o.status } : s;
  });
  const reopened: string[] = [];
  steps.forEach((s, j) => {
    if (!isReviewStep(s.label) || !isStepFinished(s)) return;
    const moved = steps.slice(0, j).some((p, i) => !isStepFinished(p) && (match[i] === -1 || match[i] > match[j]));
    if (!moved) return;
    steps[j] = { ...s, status: "pending" };
    reopened.push(s.label);
  });
  const plan: SessionPlan = { ...fresh, steps };
  if (typeof prior?.loopbacks === "number") plan.loopbacks = prior.loopbacks;
  if (typeof prior?.round_base === "number") plan.round_base = prior.round_base;
  // `373`: a stop printed in full stays printed for the rest of the run.
  if (prior?.stops_shown && typeof prior.stops_shown === "object") plan.stops_shown = { ...prior.stops_shown };
  if (prior && prior.stops_task !== undefined) plan.stops_task = prior.stops_task;
  // `401`: a kept off-plan target is a label, so it holds over a re-record unless the plan now has its step.
  if (typeof prior?.off_plan_target === "string" && !labels.includes(prior.off_plan_target))
    plan.off_plan_target = prior.off_plan_target;
  const kept = steps.filter((s) => isStepFinished(s)).map((s) => s.label);
  return { plan, kept, reopened };
}

/**
 * `361`: the round a channel file written now is named after, `<sender>.<round>.md`:
 * `round_base + loopbacks + 1` from the session plan (F12: `round_base` is absent, i.e. 0, until a fresh
 * plan is built over a scope that already holds lane files). No plan: round 1, exactly as before. The
 * review stop's round (`currentReviewStop`) and next-action's printed round never read `round_base`.
 */
export function channelRound(state: { plan?: unknown } | null | undefined): number {
  const plan = planOf(state);
  if (!plan) return 1;
  const n = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : 0);
  return n(plan.round_base) + n(plan.loopbacks) + 1;
}

/** The plan for a workflow: its success path's labels (`successPathSteps`, the sole source of order). */
export function planForWorkflow(
  wf: MaestroWorkflowV3,
  instances: MaestroInstanceV3[] | null | undefined,
  nowIso: string
): SessionPlan {
  return buildPlan(
    successPathSteps(wf, instances).filter((l) => !isMarkTaskDoneLabel(l)),
    nowIso,
    wf.name
  );
}

/**
 * `343`: mark-task-done is the `done` command itself, a non-agent step: never a plan step, never
 * marked, never blocking `done`. Matched on the label with case, spaces and underscores folded.
 */
export function isMarkTaskDoneLabel(label: unknown): boolean {
  return (
    typeof label === "string" &&
    label
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, "-") === "mark-task-done"
  );
}

/** Still to run: unfinished, and not a mark-task-done step left in a plan recorded before `343`. */
function isOpen(step: PlanStep): boolean {
  return !isStepFinished(step) && !isMarkTaskDoneLabel(step.label);
}

/** Index of the first open step, -1 when every step is finished (a mark-task-done step never counts). */
export function firstUnfinished(plan: SessionPlan): number {
  return plan.steps.findIndex(isOpen);
}

/** The steps `done` waits for. */
export function unfinishedSteps(plan: SessionPlan | null | undefined): PlanStep[] {
  return plan ? plan.steps.filter(isOpen) : [];
}

/**
 * The step the next action names: a routed edge target while it is unfinished, else the first unfinished.
 * `357`: a forward edge never passes over an unfinished review stop (manager or human review, "a hard stop,
 * never bypassed"). While one lies between the first unfinished step and the target, that stop comes
 * first; the target runs once every such stop is finished. So `skippedBefore` never names a review stop
 * on a forward edge, and the review gate's current stop (`currentReviewStop`, same rule) agrees.
 */
export function nextStepIndex(plan: SessionPlan): number {
  const first = firstUnfinished(plan);
  const t = plan.route_target;
  if (typeof t !== "number" || t < 0 || t >= plan.steps.length || !isOpen(plan.steps[t])) return first;
  for (let i = Math.max(0, first); i < t; i++) {
    if (isReviewStep(plan.steps[i].label) && isOpen(plan.steps[i])) return i;
  }
  return t;
}

/** The numbered list `plan`, `plan-step`, `plan-show` and `next` print. */
export function renderPlan(plan: SessionPlan): string {
  const next = nextStepIndex(plan);
  const mark = (s: PlanStep) => (s.status === "done" ? "x" : s.status === "skipped" ? "-" : " ");
  const lines = plan.steps.map(
    (s, i) =>
      `  ${i + 1}. [${mark(s)}] ${s.label}${s.status === "skipped" ? " (skipped)" : ""}${i === next ? "   <- next" : ""}`
  );
  const left = unfinishedSteps(plan).length;
  return (
    lines.join("\n") +
    "\n" +
    (left === 0
      ? "Every planned step is done — you may run `done` (mark-task-done)."
      : `Not finished: ${left} step(s) pending — \`done\` will refuse until they are done.`)
  );
}

function stamp(plan: SessionPlan, nowIso: string): SessionPlan {
  return { ...plan, updated_at: nowIso };
}

/**
 * A loop-back to step `index`: it and every later step go back to pending, except a `manager review`
 * already done after it (`150`: the manager checks direction once; a test or reviewer loop-back does
 * not reopen it; a stop named as the target still resets). Counts one loop-back (`130`: a new review
 * round). Not idempotent, which is why only one writer applies it per run (`348`).
 */
export function resetFrom(plan: SessionPlan, index: number, nowIso: string): SessionPlan {
  const steps = plan.steps.map((s, i) => {
    if (i < index) return s;
    if (i > index && s.label === MANAGER_REVIEW_STEP && s.status === "done") return s;
    return { ...s, status: "pending" as const };
  });
  const loopbacks = (typeof plan.loopbacks === "number" ? plan.loopbacks : 0) + 1;
  const next: SessionPlan = { ...plan, steps, loopbacks, updated_at: nowIso };
  delete next.route_target;
  return next;
}

export type SetStepResult = { ok: true; plan: SessionPlan; index: number } | { ok: false; error: string };

/**
 * `plan-step <label> <status>`. done/skipped: the FIRST unfinished step with that label. pending: a
 * loop-back, the LAST step with that label and everything after it (`resetFrom`).
 */
export function setPlanStep(plan: SessionPlan, label: string, status: PlanStepStatus, nowIso: string): SetStepResult {
  let index = -1;
  if (status === "pending") {
    for (let i = plan.steps.length - 1; i >= 0; i--) {
      if (plan.steps[i].label === label) {
        index = i;
        break;
      }
    }
  } else index = plan.steps.findIndex((s) => s.label === label && !isStepFinished(s));
  if (index === -1) {
    return {
      ok: false,
      error: `no ${status === "pending" ? "" : "pending "}plan step labelled "${label}" — steps are: ${plan.steps
        .map((s) => `"${s.label}"`)
        .join(", ")}`,
    };
  }
  if (status === "pending") return { ok: true, plan: resetFrom(plan, index, nowIso), index };
  const steps = plan.steps.map((s, i) => (i === index ? { ...s, status } : s));
  const next: SessionPlan = stamp({ ...plan, steps }, nowIso);
  if (next.route_target === index) delete next.route_target;
  return { ok: true, plan: next, index };
}

/** The instance name of an `@<instance>` step label, or null for a review stop or skill step. */
export function agentStepInstance(label: string): string | null {
  return label.startsWith("@") && label.length > 1 ? label.slice(1) : null;
}

/** Does this `@` step's instance resolve to `agentType` (both sides bare)? */
export function stepIsAgent(
  label: string,
  agentType: string,
  instances: MaestroInstanceV3[] | null | undefined
): boolean {
  const name = agentStepInstance(label);
  const want = bareAgentName(agentType);
  if (!name || !want) return false;
  const inst = (instances ?? []).find((i) => i.name === name);
  return bareAgentName(inst ? inst.agent : name) === want;
}

/** Indexes of the `@` steps whose instance resolves to `agentType` (one, when types are unique per workflow). */
export function agentStepIndexes(
  plan: SessionPlan,
  agentType: string,
  instances: MaestroInstanceV3[] | null | undefined
): number[] {
  const out: number[] = [];
  plan.steps.forEach((s, i) => {
    if (stepIsAgent(s.label, agentType, instances)) out.push(i);
  });
  return out;
}

/** Where a judged hand-back goes: down the success path, or along a condition edge to a step label. */
export type HandbackRoute = { kind: "success" } | { kind: "edge"; edge: string; target: string | null };

export type AdvanceResult =
  /** No `@` step of this type: an agent outside the plan. Nothing changes and the run is not settled. */
  | { kind: "no_step" }
  /** Two or more `@` steps of this type (a hand-edited workflow): nothing marked, `plan_mismatch`. */
  | { kind: "mismatch"; candidates: string[] }
  | {
      kind: "advanced";
      plan: SessionPlan;
      /** The step marked done, when one was. */
      marked: string | null;
      /** A loop-back's target, when the edge pointed back (or to the stopping step itself). */
      reset: string | null;
      /**
       * An edge target the plan has no step for (`refactor` off the success path), set by this report. It is
       * kept in the plan's `off_plan_target` (`401`) until a report of that target's agent clears it.
       */
      offPlan: string | null;
    };

/**
 * Apply one judged hand-back of `agentType` to the plan (`348`). Marks only the one `@` step of that type:
 *
 * - success: that step done (a repeat is a no-op);
 * - an edge to an earlier step or to itself: the loop-back reset from the target (`resetFrom`);
 * - an edge to a later step: the stopping step done, the target becomes `route_target`, so the next
 *   action names it and lists the unfinished steps it passes over (`skips:`). An unfinished review stop
 *   in between is never passed over (`357`, `nextStepIndex`): it runs first, the target after it;
 * - an edge to a node with no plan step: nothing marked, the target kept as `off_plan_target` (`401`).
 */
export function advancePlan(
  plan: SessionPlan,
  input: { agentType: string; instances: MaestroInstanceV3[] | null | undefined; route: HandbackRoute },
  nowIso: string
): AdvanceResult {
  const found = agentStepIndexes(plan, input.agentType, input.instances);
  if (found.length === 0) return { kind: "no_step" };
  if (found.length > 1) return { kind: "mismatch", candidates: found.map((i) => plan.steps[i].label) };
  const index = found[0];
  const markDone = (p: SessionPlan): SessionPlan => {
    const steps = p.steps.map((s, i) => (i === index ? { ...s, status: "done" as const } : s));
    const next: SessionPlan = { ...p, steps, updated_at: nowIso };
    if (next.route_target === index) delete next.route_target;
    return next;
  };
  const route = input.route;
  if (route.kind === "success") {
    return { kind: "advanced", plan: markDone(plan), marked: plan.steps[index].label, reset: null, offPlan: null };
  }
  const target = route.target;
  let t = -1;
  if (target) {
    for (let i = plan.steps.length - 1; i >= 0; i--) {
      if (plan.steps[i].label === target) {
        t = i;
        break;
      }
    }
  }
  if (t === -1) {
    if (!target) return { kind: "advanced", plan, marked: null, reset: null, offPlan: null };
    return {
      kind: "advanced",
      plan: withOffPlanTarget(plan, target, nowIso),
      marked: null,
      reset: null,
      offPlan: target,
    };
  }
  if (t <= index) {
    return {
      kind: "advanced",
      plan: resetFrom(plan, t, nowIso),
      marked: null,
      reset: plan.steps[t].label,
      offPlan: null,
    };
  }
  const next = markDone(plan);
  next.route_target = t;
  return { kind: "advanced", plan: next, marked: plan.steps[index].label, reset: null, offPlan: null };
}

function withOffPlanTarget(plan: SessionPlan, target: string, nowIso: string): SessionPlan {
  return { ...plan, off_plan_target: target, updated_at: nowIso };
}

/** The last step labelled `label`, or -1. */
function lastStepIndex(plan: SessionPlan, label: string | null): number {
  if (!label) return -1;
  for (let i = plan.steps.length - 1; i >= 0; i--) if (plan.steps[i].label === label) return i;
  return -1;
}

/**
 * `401`: the plan with its kept off-plan target cleared when `agentType` is that target's agent. Any
 * report of that agent clears it, before the report itself is applied.
 */
export function clearOffPlanTarget(
  plan: SessionPlan,
  agentType: string,
  instances: MaestroInstanceV3[] | null | undefined,
  nowIso: string
): SessionPlan {
  const t = plan.off_plan_target;
  if (typeof t !== "string" || !stepIsAgent(t, agentType, instances)) return plan;
  const next: SessionPlan = { ...plan, updated_at: nowIso };
  delete next.off_plan_target;
  return next;
}

/**
 * `401`: one judged hand-back of a workflow agent with no planned step (`@refactor`, a cold reviewer).
 * Nothing of its own is marked. The pivot is the first unfinished step (where the plan stands), not the
 * sender's index:
 *
 * - an edge to a planned step at or before the pivot (or any planned step once all are finished): the
 *   loop-back reset from that step (`resetFrom`, so a passed manager review stays passed);
 * - an edge to a later step: `route_target`, so the next action lists the skips and an unfinished review
 *   stop still comes first (`nextStepIndex`);
 * - an edge to another node with no plan step: `off_plan_target`;
 * - success: nothing marked. `successTarget` (the target of the sender's success edge, when it has one)
 *   that is an unfinished planned step after the pivot becomes `route_target`; a finished step is never
 *   reopened, a target at or before the pivot is already where the plan stands. A success target that is an
 *   agent with no plan step becomes `off_plan_target` (`453`: the Refactor workflow's cold review goes on to `@test`).
 */
export function advanceOffPlan(
  plan: SessionPlan,
  input: { route: HandbackRoute; successTarget?: string | null },
  nowIso: string
): Extract<AdvanceResult, { kind: "advanced" }> {
  const pivot = firstUnfinished(plan);
  const route = input.route;
  const none = { kind: "advanced" as const, plan, marked: null, reset: null, offPlan: null };
  if (route.kind === "success") {
    const t = lastStepIndex(plan, input.successTarget ?? null);
    if (t === -1 && input.successTarget?.startsWith("@")) {
      return { ...none, plan: withOffPlanTarget(plan, input.successTarget, nowIso), offPlan: input.successTarget };
    }
    if (t === -1 || pivot === -1 || t <= pivot || !isOpen(plan.steps[t])) return none;
    return { ...none, plan: { ...plan, route_target: t, updated_at: nowIso } };
  }
  const target = route.target;
  const t = lastStepIndex(plan, target);
  if (t === -1) {
    if (!target) return none;
    return { ...none, plan: withOffPlanTarget(plan, target, nowIso), offPlan: target };
  }
  if (pivot === -1 || t <= pivot) {
    return { ...none, plan: resetFrom(plan, t, nowIso), reset: plan.steps[t].label };
  }
  return { ...none, plan: { ...plan, route_target: t, updated_at: nowIso } };
}

/** The unfinished steps before `index` that a routed target passes over (`skips: @test`). */
export function skippedBefore(plan: SessionPlan, index: number): string[] {
  return plan.steps
    .slice(0, Math.max(0, index))
    .filter((s) => !isStepFinished(s))
    .map((s) => s.label);
}
