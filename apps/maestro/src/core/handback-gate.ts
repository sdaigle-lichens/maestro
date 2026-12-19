// The hand-back gate (`275`): refuse a workflow subagent's bad hand-back at the moment it is made.
//
// `maestro-handback-gate.js` runs on PreToolUse, matched on `SubagentHandback|SendMessage`. A deny
// makes Claude Code tell the subagent its report was not delivered and to call again, with the deny
// reason shown to it. The SubagentStop judgement (`083`, `108`, `198`) still runs afterwards on the
// hand-back that does go through; this only gives the subagent one chance to correct its last line first.
//
// Bad hand-back: no `HANDOFF:` line, a FAIL verdict ending `HANDOFF: success`, or a label the step has no
// route for (`checkHandoff` and `checkRoute`, the same judgement as the stop hook). Never refused: a near
// miss (`198`, already routed), `blocked`, and a label a documented rule leaves unrouted on purpose
// (`DELIBERATELY_UNROUTED`). Refused at most once per run of one agent id: the mark is kept in
// session.json (`handback_refusals`), keyed by agent id and the run's start, and a resume clears it.
//
// Pure and `fs`-free: it rides in the maestro-session bundle (no `node:sqlite`). The hook reads the
// files and passes the pieces in.

import { BLOCKED_LABEL, checkHandoff, checkRoute, type HandoffIssue } from "./handoff-check.js";
import { HANDBACK_REFUSAL_MARKER, isHandbackCall, lastHandoffLabel } from "./handoff-label.js";
import type { RouteRef } from "./handoff-route.js";
import { bareAgentName } from "./success-path.js";
import type { HandbackRefusal } from "./types.js";

export { HANDBACK_REFUSAL_MARKER };

/**
 * Labels a documented rule leaves unrouted on purpose, per ROLE (`350`: the bare agent type, or a
 * renamed fork's template name). The scribe's agent file
 * says no workflow routes `partial` and that a workflow without the test-change route treats that label
 * as unrouted and asks the user: both are meant for the orchestrator's unrouted check, so refusing them
 * would push the scribe to a wrong label. A label that does fit an edge (task 239's
 * `PARTIAL: a code change or published plugin doc the scribe may not make`) is routed before this
 * list is read, and an ambiguous one is refused like any other.
 */
export const DELIBERATELY_UNROUTED: Readonly<Record<string, readonly string[]>> = {
  scribe: ["partial", "test change needed that scribe cannot make"],
};

export interface HandbackGateInput {
  /** `SubagentHandback` or `SendMessage`; any other tool is never judged. */
  toolName: unknown;
  toolInput: unknown;
  /** The calling subagent's type (`maestro:backend` or `backend`). */
  agentType: string;
  /** The agent's routes in the ACTIVE workflow only (`routesFrom(handoffRoutes(...))`). */
  routes: RouteRef[];
  /** The active workflow's name. */
  workflow: string;
  /**
   * `350`: the agent's role (`roleOf`, fork-template.ts) when it is a renamed fork: a fork of scribe
   * keeps scribe's `DELIBERATELY_UNROUTED` labels. Absent: the agent's own bare name.
   */
  role?: string;
}

export type HandbackGateVerdict =
  | { refuse: false; why: "not_handback" | "sound" | "near_miss" | "blocked" | "deliberately_unrouted" }
  | { refuse: true; issue: HandoffIssue; reason: string };

/** The report a hand-back call carries: the `message` (or another text field), else the whole input. */
function reportText(input: unknown): string {
  if (typeof input === "string") return input;
  if (!input || typeof input !== "object") return "";
  const o = input as Record<string, unknown>;
  const fields = ["message", "content", "text", "summary", "report"];
  for (const k of fields) if (typeof o[k] === "string" && lastHandoffLabel(o[k])) return o[k] as string;
  for (const k of fields) if (typeof o[k] === "string") return o[k] as string;
  return "";
}

type RouteJudgement =
  | { refuse: false; why: "sound" | "near_miss" | "blocked" | "deliberately_unrouted" }
  | { refuse: true; issue: HandoffIssue };

/**
 * The route half of the gate: does a report that HAS a HANDOFF line route from this step? The one rule
 * both `judgeHandback` and `acceptedLabels` read, so the list the deny reason offers is exactly what
 * the gate lets through. `checkRoute` accepts `success` from every step (on the last step of a path it
 * ends the path), so `success` is always offered.
 */
function judgeRoute(text: string, routes: RouteRef[], workflow: string, agentType: string): RouteJudgement {
  const issue = checkRoute(text, routes, workflow);
  if (!issue) return { refuse: false, why: "sound" };
  if (issue.kind === "near_miss") return { refuse: false, why: "near_miss" };
  if (issue.kind === "blocked") return { refuse: false, why: "blocked" };
  if (issue.kind !== "unrouted") return { refuse: false, why: "sound" };
  const kept = DELIBERATELY_UNROUTED[bareAgentName(agentType)] ?? [];
  if (!issue.candidates?.length && kept.includes((issue.label ?? "").toLowerCase()))
    return { refuse: false, why: "deliberately_unrouted" };
  return { refuse: true, issue };
}

/**
 * Every label the step accepts, in the order the deny reason lists them: `success`, each
 * condition-edge label, and `blocked`. Each candidate is kept only when `judgeRoute` routes it exactly
 * (`sound` or `blocked`), so the list cannot drift from the gate's own judgement. The scribe's
 * deliberately unrouted labels are let through but never offered: they exist for the orchestrator's
 * unrouted check, not as a route.
 */
export function acceptedLabels(routes: RouteRef[], workflow = "", agentType = ""): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const candidates = ["success", ...routes.map((r) => r.label), BLOCKED_LABEL];
  for (const label of candidates) {
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const v = judgeRoute(`HANDOFF: ${label}`, routes, workflow, agentType);
    if (!v.refuse && (v.why === "sound" || v.why === "blocked")) out.push(label);
  }
  return out;
}

/** The deny reason: what was wrong, every accepted label, and what to do. Stands on its own. */
export function handbackRefusalReason(
  issue: HandoffIssue,
  routes: RouteRef[],
  workflow: string,
  toolName: string,
  agentType = ""
): string {
  const ends = !routes.some((r) => r.label.toLowerCase() === "success");
  const what =
    issue.kind === "missing"
      ? "your report has no `HANDOFF: <label>` line"
      : issue.kind === "contradiction"
        ? "your report's verdict is FAIL but it ends `HANDOFF: success`"
        : issue.candidates && issue.candidates.length
          ? `you wrote \`HANDOFF: ${issue.label}\`, which fits more than one route of this step in workflow "${workflow}" (${issue.candidates.join("; ")})`
          : `you wrote \`HANDOFF: ${issue.label}\`, which no route of this step in workflow "${workflow}" accepts`;
  const labels = acceptedLabels(routes, workflow, agentType).map((l) =>
    l === BLOCKED_LABEL
      ? `- \`HANDOFF: ${l}\` (only when you cannot go on without the user: a setup or environment problem)`
      : l.toLowerCase() === "success"
        ? `- \`HANDOFF: ${l}\` (the work is done${ends ? "; this step ends the workflow's path" : ""})`
        : `- \`HANDOFF: ${l}\``
  );
  const fix =
    issue.kind === "contradiction"
      ? " A FAIL verdict ends with the condition label for that defect; if the verdict itself is wrong, correct the verdict instead."
      : "";
  return (
    `${HANDBACK_REFUSAL_MARKER} Your hand-back was NOT delivered: ${what}.${fix}\n` +
    `This step accepts exactly these labels:\n${labels.join("\n")}\n` +
    `Call ${toolName} again with your whole report, its last line changed to one of these labels, copied exactly ` +
    "(including any text in parentheses). Change nothing else about your work. This check refuses a hand-back only once per run."
  );
}

/**
 * Judge one hand-back call. Pure: the caller has already decided the agent is a workflow agent of the
 * active workflow, not a meeting participant or an owner run, and not refused once in this run.
 */
export function judgeHandback(input: HandbackGateInput): HandbackGateVerdict {
  const toolName = typeof input.toolName === "string" ? input.toolName : "";
  if (!isHandbackCall(toolName, input.toolInput)) return { refuse: false, why: "not_handback" };
  const text = reportText(input.toolInput);
  let issue = checkHandoff(text);
  // `judgeRoute` reads the agent only for `DELIBERATELY_UNROUTED`, which is keyed by role.
  const role = input.role || input.agentType;
  if (!issue) {
    const v = judgeRoute(text, input.routes, input.workflow, role);
    if (!v.refuse) return v;
    issue = v.issue;
  }
  return {
    refuse: true,
    issue,
    reason: handbackRefusalReason(issue, input.routes, input.workflow, toolName, role),
  };
}

type Refusals = Record<string, HandbackRefusal> | undefined;

/** Was `agentId` already refused in the run that started at `runSince` (`runStartedAt`, null when unknown)? */
export function refusedThisRun(refusals: Refusals, agentId: string, runSince: number | null): boolean {
  const mark = refusals?.[agentId];
  if (!mark) return false;
  return (mark.run_since ?? null) === runSince;
}

/** A copy of `refusals` with `mark` recorded under its agent id (replacing an earlier run's mark). */
export function recordHandbackRefusal(refusals: Refusals, mark: HandbackRefusal): Record<string, HandbackRefusal> {
  return { ...(refusals ?? {}), [mark.agent_id]: mark };
}

/** A copy of `refusals` without `agentId`'s mark, or undefined when none is left. */
export function clearHandbackRefusal(refusals: Refusals, agentId: string): Record<string, HandbackRefusal> | undefined {
  if (!refusals) return undefined;
  const rest = { ...refusals };
  delete rest[agentId];
  return Object.keys(rest).length ? rest : undefined;
}

/** The refused call ids recorded for `agentId`, for the stop hook's transcript read. */
export function refusedHandbackIds(refusals: Refusals, agentId: string): string[] {
  const id = refusals?.[agentId]?.tool_use_id;
  return typeof id === "string" && id ? [id] : [];
}
