// The one judge of a landed hand-back (`348`): the stop hook (`maestro-subagent-log.js`), the
// `UserPromptSubmit` hook (`maestro-next-action.js`) and `maestro-task-status.cjs` (`handoff-issues`,
// `next`) all call it, so a report is judged the same way whichever reads it first.
//
// Order (unchanged from the inline judges it replaces): the label and verdict (`checkHandoff`), then the
// route in the RECORDED workflow only (`108`: a guessed workflow is no evidence of a missing edge; a
// unique near-miss `198` is kept aside, non-blocking), then the payload (`087`), measured from the
// start of the whole run (`160`) and skipped for a resumed run that only re-verified (`153`).
//
// Also where a hand-back GOES (`handbackRoute`): down the success path, or along the condition edge
// its label resolves to, named by the target's plan label. Pure apart from the payload check's reads.

import { checkHandoff, checkPayload, checkRoute, reportVerdict, type HandoffIssue } from "./handoff-check.js";
import { lastHandoffLabel } from "./handoff-label.js";
import { payloadRoutes, payloadWrittenSince } from "./handoff-payload.js";
import { resolveHandoffRoute } from "./handoff-route.js";
import { handoffRoutes, routesFrom, testHintRoutes, type HandoffRoute } from "./handoff-routes.js";
import type { GlobalHandoffInput } from "./handoff-resolution.js";
import { roleResolver, roleRoots } from "./fork-template.js";
import type { HandbackRoute } from "./plan.js";
import { givenRound } from "./resume-delivery.js";
import { bareAgentName, nodeLabel, resolveSearchList } from "./success-path.js";
import type { MaestroConfigV3, MaestroSession, MaestroWorkflowV3 } from "./types.js";

export interface JudgeReportInput {
  /** The hand-back text (final message, or the hand-back call's text). */
  message: string;
  agentType: string;
  cfg: MaestroConfigV3 | null;
  state: Partial<MaestroSession> | null;
  /** Project root the channels live under. */
  cwd: string;
  /** This session's channel scope; null skips the payload check. */
  scope: string | null;
  /** When the whole run started (ms, `agentRunStartedAt`): a payload written since counts. */
  since: number | null;
  /** A resumed run that changed no file only re-verified (`runProfile`): no payload to write. */
  reverifyOnly?: boolean;
  readGlobal: (handoffId: string) => GlobalHandoffInput | null;
  /**
   * `350`: an agent's role (`roleResolver`). Default: the fork records of `cwd` and the session's
   * main checkout (`roleRoots`), so every caller agrees on a renamed fork's test hints and pairs.
   */
  roleOf?: (agent: string) => string;
  /**
   * `361` (F9): the judged run's `agent_id`. Its recorded given round (`payload_rounds`) names the
   * expected file and is the lowest round a written file may carry; no id or no record: any round.
   */
  agentId?: string | null;
}

/** The recorded workflow when the search list is exactly it, else null (`108`). */
export function recordedWorkflow(
  cfg: MaestroConfigV3 | null,
  state: Partial<MaestroSession> | null
): MaestroWorkflowV3 | null {
  if (!cfg || cfg.version !== 3) return null;
  const { searchList, activeWorkflowName } = resolveSearchList(cfg, (state ?? {}) as MaestroSession);
  if (!activeWorkflowName || searchList.length !== 1 || searchList[0].name !== activeWorkflowName) return null;
  return searchList[0];
}

/** The judged issue of this hand-back, or null. A near-miss is returned only when nothing worse is. */
export function judgeReport(i: JudgeReportInput): HandoffIssue | null {
  let issue = checkHandoff(i.message);
  if (issue) return issue;
  const cfg = i.cfg;
  if (!cfg || cfg.version !== 3) return null;
  const instances = cfg.workflow_instances || [];
  const { searchList } = resolveSearchList(cfg, (i.state ?? {}) as MaestroSession);
  let nearMiss: HandoffIssue | null = null;
  let activeRoutes: HandoffRoute[] | undefined;
  const wf = recordedWorkflow(cfg, i.state);
  if (wf) {
    activeRoutes = routesFrom(handoffRoutes([wf], instances), i.agentType);
    issue = checkRoute(i.message, activeRoutes, wf.name);
    if (issue && issue.kind === "near_miss") {
      nearMiss = issue;
      issue = null;
    }
    if (issue) return issue;
  }
  if (!i.scope || i.reverifyOnly) return nearMiss;
  try {
    const roleOf =
      i.roleOf ??
      roleResolver(
        roleRoots(i.cwd, (i.state as { worktree?: { main_root?: unknown } | null } | null | undefined)?.worktree)
      );
    const routes = routesFrom(handoffRoutes(searchList, instances), i.agentType);
    const hints = routesFrom(testHintRoutes(searchList, instances, roleOf), i.agentType);
    const since = i.since;
    const minRound = givenRound(i.state, i.agentId);
    return (
      checkPayload(
        i.message,
        payloadRoutes(i.cwd, i.scope, [...routes, ...hints], i.readGlobal, null, roleOf, minRound),
        (r) => payloadWrittenSince(i.cwd, r, since, minRound),
        activeRoutes
      ) || nearMiss
    );
  } catch {
    // Best-effort, as before: never fail a hand-back on a payload check.
    return nearMiss;
  }
}

/**
 * Where this hand-back goes in workflow `wf`: `success`, or the condition edge its label resolves to
 * (exact, or a unique near-miss) from the agent node(s) of `agentType`, with the target's plan label.
 * Null when there is no label, or it names no edge (an unrouted or `blocked` label: the user decides).
 */
export function handbackRoute(
  message: string,
  agentType: string,
  wf: MaestroWorkflowV3,
  cfg: MaestroConfigV3
): HandbackRoute | null {
  const label = lastHandoffLabel(message);
  if (label === null) return null;
  if (label.toLowerCase() === "success") return { kind: "success" };
  const instances = cfg.workflow_instances || [];
  const want = bareAgentName(agentType);
  const agentNodes = new Set(
    (wf.nodes ?? [])
      .filter((n) => n.type === "agent" && bareAgentName(instances.find((x) => x.name === n.instance)?.agent) === want)
      .map((n) => n.id)
  );
  const edges = (wf.edges ?? [])
    .filter((e) => agentNodes.has(e.from) && e.kind === "condition" && e.label)
    .map((e) => {
      const target = (wf.nodes ?? []).find((n) => n.id === e.to);
      const inst = target && target.type === "agent" ? instances.find((x) => x.name === target.instance) : undefined;
      return { label: e.label as string, receiver: inst ? bareAgentName(inst.agent) : null, to: e.to };
    });
  const res = resolveHandoffRoute(label, edges, reportVerdict(message));
  if (res.kind !== "exact" && res.kind !== "near") return null;
  return { kind: "edge", edge: res.route.label, target: nodeLabel(res.route.to, wf, instances) || null };
}
