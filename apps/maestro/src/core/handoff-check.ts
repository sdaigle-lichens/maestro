// Does a subagent's final message agree with itself? (083)
//
// The HANDOFF contract has two halves that can drift apart: the report's verdict and the terminal
// HANDOFF line. A run that reports FAIL but ends "HANDOFF: success", or ends with no HANDOFF line
// at all, leaves the orchestrator to guess. This is the one pure judgement both the SubagentStop
// hook and the tests use. fs-free.

import { lastHandoffLabel } from "./handoff-label.js";
import { resolveHandoffRoute, resolvedEdgeLabel, type RouteRef } from "./handoff-route.js";

/**
 * `453`: who a stop on a hand-back asks. An epic worker goes to its manager first, so the messages
 * never say "tell the user": they name the stop text that says whom to ask.
 */
const ASK_WHOM = "node .claude/scripts/maestro-task-status.cjs stop handoff-issues";

export type HandoffIssueKind = "missing" | "contradiction" | "missing_payload" | "unrouted" | "blocked" | "near_miss";

/**
 * The one label any workflow agent may end with when it cannot go on without the user: a setup or
 * environment problem (a port in use, a service that won't start, missing credentials or a
 * dependency it cannot install). Not a defect, so no fix loop takes it: with no edge for it the run
 * stops for the user. A workflow that does wire a `blocked` edge routes it like any other label.
 */
export const BLOCKED_LABEL = "blocked";

export interface HandoffIssue {
  kind: HandoffIssueKind;
  /** The report's verdict (normalised), or null when the report carries none. */
  verdict: "SUCCESS" | "FAIL" | null;
  /** The HANDOFF label found, or null. */
  label: string | null;
  /** One sentence addressed to the orchestrator. */
  message: string;
  /** `missing_payload` only: the receivers whose payload was not written. */
  receivers?: string[];
  /** `missing_payload` only: the project-relative channel files that were not written. */
  files?: string[];
  /** `near_miss` only (`198`): the exact label of the edge the written label was routed to. */
  edge?: string;
  /** `unrouted` only, when the label fit two or more edges (`198`): those edges' labels. */
  candidates?: string[];
  /** `457`: `missing_payload` only: reported, while the route goes on (`checkBrokenTestsRefresh`). */
  non_blocking?: true;
}

/** Does this issue (a judged or a recorded one) hold the route back? A near-miss and a `non_blocking` one do not. */
export function isBlockingIssue(issue: { kind: string; non_blocking?: boolean }): boolean {
  return issue.kind !== "near_miss" && issue.non_blocking !== true;
}

/** The slice of a `PayloadRoute` (handoff-payload.ts) this judgement needs. */
export interface PayloadRouteRef {
  label: string;
  receiver: string;
  channelFile: string;
}

// verdict: FAIL, "verdict": "FAIL", Verdict: FAIL. The unfilled template value "SUCCESS | FAIL" is
// not a verdict, hence the negative lookahead for a following pipe.
const VERDICT_RE = /verdict["'*]*\s*[:=]\s*["'*]*\s*(SUCCESS|FAIL(?:URE|ED)?|PASS(?:ED)?)\b(?!\s*\|)/gi;

/** The LAST verdict a message states, normalised to SUCCESS or FAIL, or null. */
export function reportVerdict(msg: unknown): "SUCCESS" | "FAIL" | null {
  if (typeof msg !== "string") return null;
  const all = [...msg.matchAll(VERDICT_RE)];
  if (all.length === 0) return null;
  const v = all[all.length - 1][1].toUpperCase();
  return v.startsWith("FAIL") ? "FAIL" : "SUCCESS";
}

/**
 * The problem with a workflow agent's final message, or null when it is sound. msg is the text the
 * agent produced (or the SendMessage hand-back recovered for it).
 */
export function checkHandoff(msg: unknown): HandoffIssue | null {
  const label = lastHandoffLabel(msg);
  const verdict = reportVerdict(msg);
  if (label === null) {
    return {
      kind: "missing",
      verdict,
      label: null,
      message:
        "The subagent ended with no HANDOFF: line" +
        (verdict ? " (its report verdict is " + verdict + ")" : "") +
        ". Do not default to success: decide the route from its report, or resume it and ask for the matching HANDOFF line.",
    };
  }
  if (verdict === "FAIL" && label.toLowerCase() === "success") {
    return {
      kind: "contradiction",
      verdict,
      label,
      message:
        "The subagent's report verdict is FAIL but it ended HANDOFF: success, which is invalid. Do not continue the success path: " +
        "route to the workflow's matching condition edge for this defect, or resume the agent and ask for a corrected HANDOFF line.",
    };
  }
  return null;
}

/**
 * A condition label the active workflow has no edge for (`108`). A docs-only run whose scribe
 * stopped at `HANDOFF: partial` had nowhere to go, nothing flagged it, and the orchestrator
 * improvised an off-workflow dispatch. Null for `success` (the last node of a path has no success
 * edge either), for a missing line (`checkHandoff`'s job), or when a route with that label exists.
 * `routes` must be the sender's routes in the ACTIVE workflow only — the caller skips this check
 * when the workflow fell back to a guess, where an absent edge proves nothing.
 */
export function checkRoute(msg: unknown, routes: RouteRef[], workflow: string): HandoffIssue | null {
  const label = lastHandoffLabel(msg);
  if (label === null || label.toLowerCase() === "success") return null;
  const want = label.toLowerCase();
  const verdict = reportVerdict(msg);
  const res = resolveHandoffRoute(label, routes, verdict);
  if (res.kind === "exact") return null;
  if (want === BLOCKED_LABEL) {
    return {
      kind: "blocked",
      verdict: reportVerdict(msg),
      label,
      message:
        "The subagent stopped on something only the user can fix (setup or environment), not a code defect. First check: " +
        "if its reply names no setup or environment problem, only work left to do, it is not blocked: resume the same " +
        "agent (SendMessage to its agent_id) with that remaining work and tell neither the user nor the manager to fix " +
        "anything; when in doubt, treat it as blocked. Otherwise stop and ask whom `" +
        ASK_WHOM +
        "` names, saying exactly what the agent says must be done. Once it is done, resume the same agent (SendMessage to its " +
        "agent_id). Do not route to a fix loop and do not dispatch another agent.",
    };
  }
  if (res.kind === "near" && res.route.label.toLowerCase() === "success") {
    return {
      kind: "near_miss",
      verdict,
      label,
      edge: res.route.label,
      message:
        "The subagent ended HANDOFF: " +
        label +
        ' with verdict SUCCESS: the name of the agent its success edge leads to in workflow "' +
        workflow +
        '", not a label. Routed as success: go on as if it had ended HANDOFF: success, and tell the user which label was written and that it was read as success.',
    };
  }
  if (res.kind === "near") {
    return {
      kind: "near_miss",
      verdict,
      label,
      edge: res.route.label,
      message:
        "The subagent ended HANDOFF: " +
        label +
        ', which is not the exact label of any condition edge in workflow "' +
        workflow +
        '", but it fits exactly one: "' +
        res.route.label +
        '". Routed there: follow that edge as if the agent had ended with its exact label, and tell the user which label was written and which edge was taken.',
    };
  }
  const known = routes.filter((r) => r.label.toLowerCase() !== "success").map((r) => r.label);
  if (res.kind === "ambiguous") {
    const candidates = res.candidates.map((r) => r.label);
    return {
      kind: "unrouted",
      verdict,
      label,
      candidates,
      message:
        "The subagent ended HANDOFF: " +
        label +
        ', which is not the exact label of any condition edge in workflow "' +
        workflow +
        '" and fits more than one: ' +
        candidates.join("; ") +
        ". Stop: do not pick one yourself. Stop and ask whom `" +
        ASK_WHOM +
        "` names: say what the agent could not do and ask which edge applies (or switch workflow, dispatch an agent outside it, or stop). " +
        "Do not dispatch another agent on your own.",
    };
  }
  return {
    kind: "unrouted",
    verdict,
    label,
    message:
      "The subagent ended HANDOFF: " +
      label +
      ', which no condition edge in workflow "' +
      workflow +
      '" handles (its conditions: ' +
      (known.length ? known.join(", ") : "none") +
      "). Stop and ask whom `" +
      ASK_WHOM +
      "` names: say what the agent could not do and let them choose (switch workflow, dispatch an agent outside it, or stop). " +
      "Do not dispatch another agent on your own.",
  };
}

/**
 * The edge label a message's HANDOFF line routes to (`198`): the label itself when it matches an edge
 * exactly, the chosen edge's label for a unique near-miss, else null. `routes` are ALL the sender's
 * routes in the active workflow (not only those carrying a payload), so the rule sees every candidate.
 */
export function routedEdgeLabel(msg: unknown, routes: RouteRef[]): string | null {
  const label = lastHandoffLabel(msg);
  if (label === null) return null;
  return resolvedEdgeLabel(label, routes, reportVerdict(msg));
}

/**
 * The third issue (`087`): the HANDOFF label the agent took names a route whose receiver expects a
 * payload, and the sender wrote no channel file for it during this run. Null when the message has
 * no HANDOFF line (that is `checkHandoff`'s `missing`), when no route with that label expects a
 * payload, or when every such payload was written. `written` is the caller's filesystem probe.
 */
export function checkPayload<R extends PayloadRouteRef>(
  msg: unknown,
  routes: R[],
  written: (route: R) => boolean,
  allRoutes?: RouteRef[]
): HandoffIssue | null {
  const label = lastHandoffLabel(msg);
  if (label === null) return null;
  // `198`: judge against the RESOLVED edge's label when the caller passes every route of the sender.
  const edge = (allRoutes && routedEdgeLabel(msg, allRoutes)) || label;
  const want = edge.toLowerCase();
  const unwritten = routes.filter((r) => r.label.toLowerCase() === want && !written(r));
  if (unwritten.length === 0) return null;
  const receivers = unwritten.map((r) => r.receiver);
  const files = unwritten.map((r) => r.channelFile);
  return {
    kind: "missing_payload",
    verdict: reportVerdict(msg),
    label,
    receivers,
    files,
    // `457`: a near-miss label keeps the edge it was routed by, so a reader still sees where it went.
    ...(want === label.toLowerCase() ? {} : { edge }),
    message:
      "The subagent ended HANDOFF: " +
      label +
      " but wrote no payload to " +
      files.join(", ") +
      " during this run. Do not dispatch " +
      receivers.join(", ") +
      " without it, and do not skip it: resume this agent (SendMessage to its agent_id) and ask it to write that file, then route.",
  };
}

/**
 * `457`: the test payload a builder must write again when it hands a cold review fix back
 * (`brokenTestsRefreshRoutes`), and did not write in this run. A `missing_payload` marked `non_blocking`:
 * the route stays the cold re-review, and the builder is resumed for the file before that step starts: resumed
 * later, its second hand-back would route to one more cold round. `nearMiss` is
 * the near-miss the same label was routed by, so the one issue reported still says where it went.
 */
export function checkBrokenTestsRefresh<R extends PayloadRouteRef>(
  msg: unknown,
  routes: R[],
  written: (route: R) => boolean,
  allRoutes?: RouteRef[],
  nearMiss?: HandoffIssue | null
): HandoffIssue | null {
  const issue = checkPayload(msg, routes, written, allRoutes);
  if (!issue) return null;
  const files = (issue.files ?? []).join(", ");
  return {
    ...issue,
    ...(nearMiss?.edge ? { edge: nearMiss.edge } : {}),
    non_blocking: true,
    message:
      `${nearMiss ? `${nearMiss.message} Also: the` : "The"} subagent handed a cold review fix back but did not write its test payload again ` +
      `(${files}) during this run, so the broken-tests list in it may be old. This does not block the route: it stays the cold re-review. ` +
      `Before that step starts, resume this agent (SendMessage to its agent_id) to write that file, with its current brokenTests ` +
      `and test run, and its cold review payload again, and to end with the same HANDOFF line; then remake the .broken-tests.md ` +
      `file and start the cold re-review. If the cold re-review has already started, do not resume this agent for the file (its ` +
      `hand-back would lead to one more cold round): tell ${(issue.receivers ?? []).join(", ")} in its prompt that the list may be old.`,
  };
}
