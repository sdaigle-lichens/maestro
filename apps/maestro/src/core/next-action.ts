// After each hand-back, the orchestrator's next action comes from code (`348`): one line, NEXT / STOP /
// RUN / WAIT / ASK, or a loud `NO PLAN:` when the session has no plan to read it from.
//
// Two callers, one writer of the plan per agent RUN:
//   - `maestro-next-action.js` (UserPromptSubmit) settles the report a prompt carries (an
//     `<agent-message from=...>` or `<task-notification>` envelope) and prints the line;
//   - `maestro-task-status.cjs next` settles what the log holds that no hook settled, and prints it.
// A run is settled once, keyed `<agent_id>@<run start>` in session.json `settled_runs` (`runKey`): a
// resume keeps the agent id and is a new run, so it advances again; both hook orders apply a
// loop-back once. The stop hook never writes the plan; it reads `settled_runs` only to skip its own
// interim and issue writes for a run already settled.
//
// What a settle never does: mark a review stop or a skill step (no agent reports them). An agent outside
// the recorded workflow, or with no type, prints nothing and is not settled. A workflow agent with no
// planned `@` step (`401`, `@refactor`, a cold reviewer) is settled: its route is applied from where the
// plan stands (`advanceOffPlan`), and a target with no plan step is kept in `plan.off_plan_target`.

import { resumeTarget } from "./agent-runs.js";
import type { HandoffIssue } from "./handoff-check.js";
import { handbackRoute, isWorkflowAgent, recordedWorkflow, successEdgeTarget } from "./handback-judge.js";
import { currentReviewStop } from "./human-review-gate.js";
import {
  advanceOffPlan,
  advancePlan,
  agentStepIndexes,
  clearOffPlanTarget,
  agentStepInstance,
  isReviewStep,
  isStepFinished,
  MANAGER_REVIEW_STEP,
  nextStepIndex,
  planOf,
  skippedBefore,
  type HandbackRoute,
} from "./plan.js";
import type { GlobalHandoffInput } from "./handoff-resolution.js";
import { appendHandoffIssue, resumeHandover } from "./resume-delivery.js";
import { bareAgentName, nodeLabel, resolveSearchList, successPathSteps } from "./success-path.js";
import type { HandoffIssueRecord, MaestroConfigV3, MaestroSession } from "./types.js";
import { lastHandoffLabel } from "./handoff-label.js";
import { stopCommand } from "./stop-instructions.js";

/** The per-run settled key: an agent id plus its run's start (ms of its last dispatch at that time). */
export function runKey(agentId: string, runStartMs: number | null): string {
  return `${agentId}@${runStartMs ?? "?"}`;
}

export function isRunSettled(state: Partial<MaestroSession> | null | undefined, key: string): boolean {
  return !!(state && state.settled_runs && state.settled_runs[key]);
}

type LogLine = Record<string, unknown>;

function tsMs(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

function inWorkflow(e: LogLine): boolean {
  return e.meeting !== true && e.owner_run !== true;
}

/** The agent type the log's latest `dispatch` entry for this id names (`agent`), or null. */
export function dispatchedAgentType(lines: unknown[], agentId: string): string | null {
  let found: string | null = null;
  for (const l of lines ?? []) {
    const e = l as LogLine;
    if (!e || e.kind !== "dispatch" || e.agent_id !== agentId || !inWorkflow(e)) continue;
    if (typeof e.agent === "string" && e.agent) found = e.agent;
  }
  return found;
}

/** The start (ms) of the run of `agentId` that was current at `atMs`: its last dispatch at or before it. */
export function runStartAt(lines: unknown[], agentId: string, atMs: number | null): number | null {
  let found: number | null = null;
  for (const l of lines ?? []) {
    const e = l as LogLine;
    if (!e || e.kind !== "dispatch" || e.agent_id !== agentId) continue;
    const t = tsMs(e.ts);
    if (t === null || (atMs !== null && t > atMs)) continue;
    found = t;
  }
  return found;
}

function issueRecord(issue: HandoffIssue, agentType: string, agentId: string, nowIso: string): HandoffIssueRecord {
  return {
    ts: nowIso,
    agent: agentType,
    agent_id: agentId,
    kind: issue.kind,
    verdict: issue.verdict,
    label: issue.label,
    message: issue.message,
    ...(issue.files ? { files: issue.files } : {}),
    ...(issue.edge ? { edge: issue.edge } : {}),
    ...(issue.candidates ? { candidates: issue.candidates } : {}),
  };
}

export interface SettleInput {
  cfg: MaestroConfigV3 | null;
  state: MaestroSession;
  agentId: string;
  agentType: string;
  /** The run's start (ms): the settled key's second half. */
  runStart: number | null;
  /** The hand-back text, already judged. */
  message: string;
  /** The judge's verdict on it (`judgeReport`), or null. */
  issue: HandoffIssue | null;
  nowIso: string;
}

export type SettleResult =
  | { settled: false; reason: "no_plan" | "no_step" | "already"; state: MaestroSession }
  | {
      settled: true;
      state: MaestroSession;
      /** One line saying what changed, for the reader. */
      note: string;
      /** `401`: the kept off-plan target after this report (`plan.off_plan_target`), or null. */
      offPlan: string | null;
    };

/**
 * Apply one judged report of one agent run to the session (`348`). A blocking issue (anything but a
 * near-miss) is recorded and leaves the plan alone; two planned steps of the type record
 * `plan_mismatch`; otherwise `advancePlan`. A settled run also clears this agent's interim marker and
 * its `missing` issues (the stop came before the hand-back reached the transcript).
 */
export function settleHandback(i: SettleInput): SettleResult {
  const plan = planOf(i.state);
  if (!plan) return { settled: false, reason: "no_plan", state: i.state };
  const key = runKey(i.agentId, i.runStart);
  if (isRunSettled(i.state, key)) return { settled: false, reason: "already", state: i.state };
  const instances = i.cfg?.workflow_instances || [];
  const wf = recordedWorkflow(i.cfg, i.state);
  // `401`: no planned step settles only for an agent of the recorded workflow.
  const onPlan = agentStepIndexes(plan, i.agentType, instances).length > 0;
  if (!onPlan && !(wf && isWorkflowAgent(i.agentType, wf, i.cfg))) {
    return { settled: false, reason: "no_step", state: i.state };
  }
  const next: MaestroSession = { ...i.state };
  // Any report of the kept off-plan target's agent clears it first (`401`).
  const base = clearOffPlanTarget(plan, i.agentType, instances, i.nowIso);
  if (base !== plan) next.plan = base;
  let issue = i.issue;
  let note = "";
  const blocking = !!issue && issue.kind !== "near_miss";
  if (!blocking) {
    const label = lastHandoffLabel(i.message);
    let route: HandbackRoute | null = null;
    if (wf && i.cfg) route = handbackRoute(i.message, i.agentType, wf, i.cfg);
    else if (label !== null && label.toLowerCase() === "success") route = { kind: "success" };
    if (!route) {
      issue = {
        kind: "unrouted",
        verdict: null,
        label,
        message: wf
          ? `"HANDOFF: ${label}" names no edge of @${bareAgentName(i.agentType)} in workflow "${wf.name}": decide the route with the user.`
          : `No workflow is recorded for this session, so "HANDOFF: ${label}" cannot be routed: record it with maestro-set-session-workflow.cjs, or decide with the user.`,
      };
      note = `@${bareAgentName(i.agentType)}: not routed (${issue.kind}).`;
    } else {
      const res = onPlan
        ? advancePlan(base, { agentType: i.agentType, instances, route }, i.nowIso)
        : advanceOffPlan(
            base,
            { route, successTarget: wf && i.cfg ? successEdgeTarget(i.agentType, wf, i.cfg) : null },
            i.nowIso
          );
      if (res.kind === "mismatch") {
        issue = {
          kind: "plan_mismatch" as HandoffIssue["kind"],
          verdict: null,
          label,
          message: `${res.candidates.join(" and ")} both run agent ${bareAgentName(i.agentType)}: nothing was marked. Mark the right one with plan-step.`,
        };
        note = `plan mismatch: ${res.candidates.join(", ")}.`;
      } else if (res.kind === "advanced") {
        next.plan = res.plan;
        const routed =
          typeof res.plan.route_target === "number" && res.plan.route_target !== base.route_target
            ? res.plan.steps[res.plan.route_target]?.label
            : null;
        note = res.reset
          ? `loop-back to ${res.reset} (round ${(res.plan.loopbacks ?? 0) + 1}).`
          : res.offPlan
            ? `edge "${route.kind === "edge" ? route.edge : ""}" leads to ${res.offPlan}, which is not on the plan.`
            : res.marked
              ? `${res.marked} done.`
              : routed
                ? `@${bareAgentName(i.agentType)} routes to ${routed}.`
                : "";
      }
    }
  } else note = `@${bareAgentName(i.agentType)}: handoff problem (${issue!.kind}).`;
  next.settled_runs = { ...(next.settled_runs ?? {}), [key]: i.nowIso };
  if (next.pending_interim && next.pending_interim[i.agentId]) {
    const rest = { ...next.pending_interim };
    delete rest[i.agentId];
    next.pending_interim = rest;
  }
  if (Array.isArray(next.handoff_issues)) {
    next.handoff_issues = next.handoff_issues.filter((x) => !(x.kind === "missing" && x.agent_id === i.agentId));
  }
  if (issue)
    next.handoff_issues = appendHandoffIssue(next.handoff_issues, issueRecord(issue, i.agentType, i.agentId, i.nowIso));
  if (next.handoff_issues && next.handoff_issues.length === 0) delete next.handoff_issues;
  const kept = planOf(next)?.off_plan_target;
  return { settled: true, state: next, note, offPlan: typeof kept === "string" ? kept : null };
}

/** `<label>, and \`<command>\` ...`: an edge taken only on what a command prints (`346`). */
export function edgeCommand(label: string): string | null {
  const m = /,\s*and\s+`([^`]+)`/.exec(label);
  return m ? m[1] : null;
}

export interface NextActionInput {
  projectDir: string;
  cfg: MaestroConfigV3 | null;
  state: MaestroSession;
  lines: unknown[];
  /** This session's channel scope, for `deliver:` files; null skips them. */
  scope: string | null;
  runId: string | null;
  /** The agent whose report is being read now: never a WAIT. */
  reporterId?: string | null;
  /**
   * `361` (F1): the global-tier handoff reader, so a resume's line names the files the resumed agent
   * writes this round (`write:`). Absent (an older caller): no `write:` part and no recorded round.
   */
  readGlobal?: ((handoffId: string) => GlobalHandoffInput | null) | null;
  /** `350`: an agent's role, for its test-hint routes; default `roleResolver` over the session's roots. */
  roleOf?: (agent: string) => string;
}

function agentOfStep(label: string, cfg: MaestroConfigV3 | null): string {
  const name = agentStepInstance(label) ?? label;
  const inst = (cfg?.workflow_instances ?? []).find((x) => x.name === name);
  return bareAgentName(inst ? inst.agent : name);
}

function agentAction(label: string, i: NextActionInput, suffix: string): { line: string; state: MaestroSession } {
  const type = agentOfStep(label, i.cfg);
  const id = resumeTarget(i.lines, i.cfg, i.state, type);
  if (!id) return { line: `NEXT: Task ${label}${suffix}`, state: i.state };
  let state = i.state;
  let parts = "";
  if (i.scope) {
    try {
      // `361`: the newest round of each sender in `deliver:`, older rounds by path only (F4), and the
      // files this agent writes in the round it is given (`write:`, F1).
      const h = resumeHandover({
        projectDir: i.projectDir,
        scope: i.scope,
        cfg: i.cfg,
        state,
        agentType: type,
        agentId: id,
        runId: i.runId,
        readGlobal: i.readGlobal,
        roleOf: i.roleOf,
      });
      state = h.state;
      if (h.deliver.length) parts += ` — deliver: ${h.deliver.join(", ")}`;
      if (h.superseded.length)
        parts += ` — superseded: ${h.superseded.map((s) => `${s.file} (by round ${s.by})`).join(", ")}`;
      if (h.write.length) parts += ` — write: ${h.write.join(", ")}`;
    } catch {
      // Best-effort: a resume with no deliver line reads its lane at its next cold start.
    }
  }
  return { line: `NEXT: SendMessage ${id} (resume ${label})${parts}${suffix}`, state };
}

/** The one line the orchestrator acts on next. Also returns the state with any recorded resume deliveries. */
export function nextAction(i: NextActionInput): { line: string; state: MaestroSession } {
  const state = i.state;
  const plan = planOf(state);
  if (!plan) {
    const wf = recordedWorkflow(i.cfg, state);
    if (!wf) {
      const { activeWorkflowName } = resolveSearchList(i.cfg, state);
      return {
        line: `NO PLAN: no workflow is recorded for this session${activeWorkflowName ? ` (default "${activeWorkflowName}")` : ""}: run maestro-set-session-workflow.cjs "<workflow>", which records the plan.`,
        state,
      };
    }
    const labels = successPathSteps(wf, i.cfg?.workflow_instances).map((l) => JSON.stringify(l));
    return { line: `NO PLAN: run maestro-task-status.cjs plan ${labels.join(" ")}`, state };
  }
  const issues = (state.handoff_issues ?? []).filter((x) => x.kind !== "near_miss");
  if (issues.length) {
    const first = issues[0];
    return {
      line: `ASK: ${issues.length} handoff problem(s), first @${bareAgentName(first.agent)} ${first.kind}: ${first.message} Route deliberately or ask the user, then run handoff-issues to clear them (how to handle each: ${stopCommand("handoff-issues")}).`,
      state,
    };
  }
  const waiting = stillRunning(i, plan.created_at);
  if (waiting)
    return {
      line: `WAIT: ${waiting.label} still running (agent ${waiting.id}); its report brings the next action.`,
      state,
    };
  // `401`: the kept off-plan target, read from the plan, so the hook, `next` and `plan-step` agree.
  const offPlan = typeof plan.off_plan_target === "string" ? plan.off_plan_target : null;
  if (offPlan) return agentAction(offPlan, i, " (off the plan: its own report routes back)");
  const idx = nextStepIndex(plan);
  if (idx === -1)
    return { line: "NEXT: done — every planned step is finished: run maestro-task-status.cjs done", state };
  const step = plan.steps[idx];
  const run = conditionalRun(i, idx);
  if (run) return { line: run, state };
  const skips = skippedBefore(plan, idx);
  const suffix = skips.length ? `; skips: ${skips.join(", ")}` : "";
  if (isReviewStep(step.label)) {
    const stop = currentReviewStop(plan);
    const round = stop && stop.label === step.label ? ` (round ${stop.round})` : "";
    return {
      line: `STOP: ${step.label}${round} — run the review stop (${stopCommand(step.label === MANAGER_REVIEW_STEP ? "manager-review" : "human-review")}), then plan-step "${step.label}" done${suffix}`,
      state,
    };
  }
  if (step.label.startsWith("/")) {
    return { line: `NEXT: Skill ${step.label} — then plan-step "${step.label}" done${suffix}`, state };
  }
  return agentAction(step.label, i, suffix);
}

/**
 * A dispatched workflow agent with no final report since, on an unfinished plan step (not the reporter)
 * that is the next step or comes before it. One running for a LATER step does not hold back the step
 * in front of it (a review stop runs while that agent works). `401`: a dispatched, unreported agent of the
 * kept off-plan target's type also counts, named by that target.
 */
function stillRunning(i: NextActionInput, createdAt: string | undefined): { id: string; label: string } | null {
  const plan = planOf(i.state);
  if (!plan) return null;
  const since = tsMs(createdAt) ?? 0;
  const nextIdx = nextStepIndex(plan);
  const offPlan = typeof plan.off_plan_target === "string" ? plan.off_plan_target : null;
  const offType = offPlan ? agentOfStep(offPlan, i.cfg) : null;
  const last = new Map<string, { type: string; start: number }>();
  const reported = new Map<string, number>();
  for (const l of i.lines ?? []) {
    const e = l as LogLine;
    if (!e || typeof e.agent_id !== "string" || !inWorkflow(e)) continue;
    const t = tsMs(e.ts);
    if (t === null) continue;
    if (e.kind === "dispatch" && typeof e.agent === "string") last.set(e.agent_id, { type: e.agent, start: t });
    else if (e.kind === "handoff" && e.interim !== true) reported.set(e.agent_id, t);
  }
  for (const [id, run] of last) {
    if (id === i.reporterId || run.start < since) continue;
    if ((reported.get(id) ?? -1) >= run.start) continue;
    if (isRunSettled(i.state, runKey(id, run.start))) continue;
    const at = agentStepIndexes(plan, run.type, i.cfg?.workflow_instances).find((x) => !isStepFinished(plan.steps[x]));
    if (at !== undefined && (nextIdx === -1 || at <= nextIdx)) return { id, label: plan.steps[at].label };
    if (offPlan && offType && bareAgentName(run.type) === offType) return { id, label: offPlan };
  }
  return null;
}

/**
 * `RUN:` (`346`): the step just finished has a condition edge `<label>, and \`<command>\` ...`, and that
 * edge's target has not run since the plan was built (first pass only). The command decides the edge.
 */
function conditionalRun(i: NextActionInput, idx: number): string | null {
  const plan = planOf(i.state);
  const wf = recordedWorkflow(i.cfg, i.state);
  if (!plan || !wf || idx < 1) return null;
  const prev = plan.steps[idx - 1];
  if (prev.status !== "done") return null;
  const instances = i.cfg?.workflow_instances;
  const since = tsMs(plan.created_at) ?? 0;
  for (const node of wf.nodes ?? []) {
    if (nodeLabel(node.id, wf, instances) !== prev.label) continue;
    for (const e of wf.edges ?? []) {
      if (e.from !== node.id || e.kind !== "condition" || !e.label) continue;
      const cmd = edgeCommand(e.label);
      if (!cmd) continue;
      const target = nodeLabel(e.to, wf, instances);
      const type = agentOfStep(target, i.cfg);
      const ran = (i.lines ?? []).some((l) => {
        const x = l as LogLine;
        return x && x.kind === "handoff" && bareAgentName(x.origin as string) === type && (tsMs(x.ts) ?? 0) >= since;
      });
      if (ran) continue;
      return `RUN: ${cmd} — then take the edge it names: "${e.label}" -> ${target}; otherwise NEXT ${plan.steps[idx].label}`;
    }
  }
  return null;
}

/** One subagent report found in a prompt (`348`). `cut`: the envelope never closes, or carries a truncation marker. */
export interface ReportEnvelope {
  agentId: string;
  text: string;
  cut: boolean;
}

const TRUNCATION_RE =
  /\[(?:output |message )?truncated\b|\((?:output )?truncated\b|<truncated\b|\.\.\.\s*\[\d+ (?:more )?(?:chars|characters|lines)/i;
const AGENT_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * The subagent reports a prompt carries, in order. Two envelopes are read:
 *   <agent-message from="<id>" ...>text</agent-message>      (a SendMessage / hand-back delivery)
 *   <task-notification>...<task-id><id></task-id>...<result>text</result>...</task-notification>
 *                                                         (a background task ending; `357`: the
 *                                                         report is the `<result>` body only)
 * An id must be 1-128 of [A-Za-z0-9_-]. Anything else (another tag, an id with spaces, a `from` with
 * no quotes) is not a report.
 */
/**
 * Where the envelope opened just before `start` closes, counting same-kind envelopes quoted inside it
 * (`348` cold review round 2): a report quoting `<agent-message ...>...</agent-message>` is not cut at
 * the quoted close. -1 when it never closes (the text is then cut). `spans` gets the quoted ones.
 */
function matchingClose(
  prompt: string,
  start: number,
  open: RegExp,
  closeTag: string,
  spans: [number, number][] = []
): number {
  const re = new RegExp(`${open.source}|${closeTag.replace(/[/]/g, "\\/")}`, "g");
  re.lastIndex = start;
  const opened: number[] = [];
  for (let m = re.exec(prompt); m; m = re.exec(prompt)) {
    if (m[0] === closeTag) {
      if (!opened.length) return m.index;
      spans.push([opened.pop()!, m.index + closeTag.length]);
    } else {
      opened.push(m.index);
    }
  }
  return -1;
}

/**
 * The report a task-notification carries (`357`): the body of its `<result>` element only, so the
 * wrapper's other elements (`<status>`, `<summary>`, `<usage>`) are never read as the report, and a
 * report whose last line ends `HANDOFF: <label></result>` reads as `<label>`. The element runs from the
 * first `<result>` to the LAST `</result>`, so a report quoting `</result>` is not cut there. No
 * `<result>` element: no report (empty text). An element that never closes: `closed: false` (cut).
 */
function notificationResult(body: string): { text: string; closed: boolean } {
  const open = /<result\b[^>]*>/.exec(body);
  if (!open) return { text: "", closed: true };
  const from = open.index + open[0].length;
  const close = body.lastIndexOf("</result>");
  if (close < from) return { text: body.slice(from), closed: false };
  return { text: body.slice(from, close), closed: true };
}

export function parseReportEnvelopes(prompt: unknown): ReportEnvelope[] {
  if (typeof prompt !== "string" || !prompt) return [];
  // Every envelope, report or not: where it starts and ends, and where its body lies.
  type Span = { at: number; end: number; from: number; to: number; id: string; kind: "am" | "tn" };
  const all: Span[] = [];
  const am = /<agent-message\b[^>]*?\bfrom\s*=\s*"([^"]*)"[^>]*>/g;
  for (let m = am.exec(prompt); m; m = am.exec(prompt)) {
    const from = m.index + m[0].length;
    const close = matchingClose(prompt, from, /<agent-message\b[^>]*>/, "</agent-message>");
    const to = close === -1 ? prompt.length : close;
    all.push({
      at: m.index,
      end: close === -1 ? prompt.length : close + "</agent-message>".length,
      from,
      to,
      id: m[1],
      kind: "am",
    });
  }
  const tn = /<task-notification\b[^>]*>/g;
  for (let m = tn.exec(prompt); m; m = tn.exec(prompt)) {
    const from = m.index + m[0].length;
    const close = matchingClose(prompt, from, /<task-notification\b[^>]*>/, "</task-notification>");
    const to = close === -1 ? prompt.length : close;
    all.push({
      at: m.index,
      end: close === -1 ? prompt.length : close + "</task-notification>".length,
      from,
      to,
      id: "",
      kind: "tn",
    });
  }
  all.sort((a, b) => a.at - b.at);
  // A body with every envelope quoted inside it removed: a label or task id in a quoted envelope is
  // never the outer agent's own (`348` cold review round 2).
  const ownText = (s: Span): string => {
    let text = "";
    let pos = s.from;
    for (const q of all) {
      if (q.at < pos || q.at >= s.to) continue;
      text += prompt.slice(pos, q.at);
      pos = Math.min(q.end, s.to);
    }
    return text + prompt.slice(pos, s.to);
  };
  // Only envelopes that frame the prompt count (`348` cold review): one that starts inside an earlier
  // envelope's span is text quoted in that report, never its own agent's report. One report per id.
  const top: ReportEnvelope[] = [];
  const seen = new Set<string>();
  let coveredTo = -1;
  for (const s of all) {
    if (s.at < coveredTo) continue;
    coveredTo = s.end;
    let text = ownText(s);
    let id = s.id;
    let resultClosed = true;
    if (s.kind === "tn") {
      const idm = /<task-id>\s*([^<\s]+)\s*<\/task-id>/.exec(text);
      id = idm ? idm[1] : "";
      const body = notificationResult(text);
      text = body.text;
      resultClosed = body.closed;
    }
    if (!AGENT_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    const closed = s.end > s.to && resultClosed;
    top.push({ agentId: id, text, cut: !closed || TRUNCATION_RE.test(text) });
  }
  return top;
}

const MAP_KEYS = new Set(["settled_runs", "pending_interim", "resume_deliveries", "path_deliveries", "payload_rounds"]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * What a hook writes back after settling runs, merged onto a FRESH read of session.json (`348` cold
 * review). `before` is the state the hook read, `after` what it computed, `settledAgents` the ids it
 * settled. Only what the hook changed is applied, per entry: a map key (`settled_runs`,
 * `pending_interim`, `resume_deliveries`) per agent key, `handoff_issues` per record, anything else
 * whole. So a SubagentStop write for ANOTHER agent made in between (its interim marker, its issue) is
 * kept. A record the stop hook wrote in between for a run this hook settled (its interim marker, its
 * issue) is dropped: this hook's judgement of that run replaces it.
 */
export function mergeSettledWrite(
  fresh: MaestroSession,
  before: MaestroSession,
  after: MaestroSession,
  settledAgents: string[]
): MaestroSession {
  const f = { ...(fresh as unknown as Record<string, unknown>) };
  const b = before as unknown as Record<string, unknown>;
  const a = after as unknown as Record<string, unknown>;
  const mine = new Set(settledAgents);
  if (isMap(f.pending_interim)) {
    const pi = { ...f.pending_interim };
    for (const id of mine) if (!(isMap(b.pending_interim) && id in b.pending_interim)) delete pi[id];
    f.pending_interim = pi;
  }
  if (Array.isArray(f.handoff_issues)) {
    const prior = new Set((Array.isArray(b.handoff_issues) ? b.handoff_issues : []).map((x) => JSON.stringify(x)));
    f.handoff_issues = f.handoff_issues.filter(
      (x: { agent_id?: string }) => !(x && x.agent_id && mine.has(x.agent_id) && !prior.has(JSON.stringify(x)))
    );
  }
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (same(b[k], a[k])) continue;
    if (MAP_KEYS.has(k) && (isMap(a[k]) || a[k] === undefined) && (isMap(b[k]) || b[k] === undefined)) {
      const bm = isMap(b[k]) ? b[k] : {};
      const am = isMap(a[k]) ? a[k] : {};
      const out: Record<string, unknown> = isMap(f[k]) ? { ...f[k] } : {};
      for (const sk of Object.keys(bm)) if (!(sk in am)) delete out[sk];
      for (const sk of Object.keys(am)) if (!same(bm[sk], am[sk])) out[sk] = am[sk];
      f[k] = out;
    } else if (k === "handoff_issues" && (Array.isArray(a[k]) || a[k] === undefined)) {
      const bl = (Array.isArray(b[k]) ? b[k] : []).map((x) => JSON.stringify(x));
      const al = (Array.isArray(a[k]) ? a[k] : []).map((x) => JSON.stringify(x));
      const removed = new Set(bl.filter((x) => !al.includes(x)));
      const fl = (Array.isArray(f[k]) ? (f[k] as unknown[]) : []).map((x) => JSON.stringify(x));
      const kept = fl.filter((x) => !removed.has(x));
      for (const x of al) if (!bl.includes(x) && !kept.includes(x)) kept.push(x);
      f[k] = kept.map((x) => JSON.parse(x));
    } else if (a[k] === undefined) {
      delete f[k];
    } else {
      f[k] = a[k];
    }
  }
  for (const k of MAP_KEYS) if (isMap(f[k]) && Object.keys(f[k] as object).length === 0) delete f[k];
  if (Array.isArray(f.handoff_issues) && f.handoff_issues.length === 0) delete f.handoff_issues;
  return f as unknown as MaestroSession;
}
