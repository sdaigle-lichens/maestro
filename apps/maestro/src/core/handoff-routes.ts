// Which handoff routes a project's workflow graph actually wires — the ONE answer to that
// question, for everyone who asks it.
//
// LIFTED OUT OF plugins/maestro/scripts/maestro-inject-agent-context.js's `collect()`, which had
// carried its own copy of this walk since the hook was written. `033` needed the same walk on the
// install side (to decide which `.claude/handoffs/<sender>/<receiver>.md` files to materialize),
// and two answers to "which handoffs does this project have" is how the installed files and the
// app's editing surface start disagreeing. So the hook now calls this, and the sync calls this,
// and there is nothing left to drift.
//
// Deliberately NOT an `agents_available` cross product: that materializes 18 files for a
// fullstack project whose workflows wire 6-8. A route exists because an edge exists.
//
// Pure — no `fs`, no `node:sqlite`, no config reading. It takes the workflows to search and the
// instance table to resolve node to agent, exactly what both callers already hold: the hook passes
// its `searchList` (the active workflow, or the union-and-warn fallback), the sync passes every
// workflow in the config.

import { isStepInstance, stepPayloadOf } from "./step-names.js";
import { bareAgentName, nodeAgent, nodeById } from "./success-path.js";
import type { MaestroInstanceV3, MaestroNodeV3, MaestroWorkflowV3 } from "./types.js";

export interface HandoffRoute {
  /** The agent emitting the HANDOFF line. Always a BARE name. */
  sender: string;
  /**
   * The agent that receives it, BARE — or null when the edge leads nowhere an agent can be
   * reached (a dangling edge, or a condition edge into a `human_review`/`manager_review` node). A null receiver is
   * still a real route: the orchestrator can emit the HANDOFF line, there is just no protocol to
   * attach to it.
   */
  receiver: string | null;
  /** `"success"`, or the condition edge's own label. */
  label: string;
  /**
   * `457`: set (true) on a `success` route when the receiver's bare name does not stand for this route
   * alone, for a reason this list does not show: the sender's success edges lead to more than one
   * agent, or a condition edge that has no route of its own here (no label, a repeated label, one behind
   * a review step) leads to that receiver too. `resolveHandoffRoute` then never reads the name as success.
   */
  receiverShared?: true;
}

/**
 * Every route leaving every agent node in `workflows`, first-wins per `(sender, label)`.
 *
 * Two resolution rules, both inherited verbatim from the hook:
 *
 *   - a SUCCESS edge resolves THROUGH non-agent nodes (`human_review`, `manager_review`, a `skill` node) by
 *     following that node's own success edge onward, so a review step between two agents doesn't
 *     hide the handoff behind it;
 *   - a CONDITION edge does not — it means "this specific thing happened", and silently rerouting
 *     it down somebody else's success path would attach the wrong protocol to it.
 *
 * An unlabeled condition edge is skipped entirely: the orchestrator matches a `HANDOFF:` line to a
 * route by its label, so a route with no label is unaddressable.
 */
export function handoffRoutes(
  workflows: MaestroWorkflowV3[] | null | undefined,
  instances: MaestroInstanceV3[] | null | undefined
): HandoffRoute[] {
  const out: HandoffRoute[] = [];
  const seen = new Set<string>();
  // `457`: every success receiver and every condition target per sender, kept or not, for `receiverShared`.
  const onward = new Map<string, Set<string | null>>();
  const conditional = new Map<string, Set<string | null>>();
  const note = (map: Map<string, Set<string | null>>, sender: string, to: string | null): void => {
    map.set(sender, (map.get(sender) ?? new Set()).add(to));
  };

  for (const wf of workflows ?? []) {
    const nodes = wf.nodes ?? [];
    const edges = wf.edges ?? [];

    // `followSuccess` is what separates the two rules above. Bounded by `visited` because a
    // workflow graph is user-authored and a success cycle through two human_review nodes would
    // otherwise recurse forever — the canvas does not prevent one.
    const agentOfNode = (
      node: MaestroNodeV3 | undefined,
      followSuccess: boolean,
      visited: Set<string> = new Set()
    ): string | null => {
      if (!node || visited.has(node.id)) return null;
      visited.add(node.id);
      if (node.type === "agent") return nodeAgent(node, instances);
      if (!followSuccess) return null;
      const next = edges.find((e) => e.from === node.id && e.kind === "success");
      return next ? agentOfNode(nodeById(wf, next.to), true, visited) : null;
    };

    for (const node of nodes) {
      const sender = nodeAgent(node, instances);
      if (sender === null) continue;

      for (const edge of edges) {
        if (edge.from !== node.id) continue;
        note(
          edge.kind === "success" ? onward : conditional,
          sender,
          // Through a review step, unlike the route itself: the name must mean one thing only.
          agentOfNode(nodeById(wf, edge.to), true)
        );
        const label = edge.kind === "success" ? "success" : edge.label;
        if (!label) continue;
        const key = `${sender} ${label}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ sender, receiver: agentOfNode(nodeById(wf, edge.to), edge.kind === "success"), label });
      }
    }
  }

  for (const r of out) {
    if (r.label !== "success" || !r.receiver) continue;
    const shown = out.some((o) => o !== r && o.sender === r.sender && o.receiver === r.receiver);
    const several = (onward.get(r.sender)?.size ?? 0) > 1;
    if (several || (!shown && conditional.get(r.sender)?.has(r.receiver))) r.receiverShared = true;
  }
  return out;
}

/** The implementers whose test hints reach a later `@test` step that their own edges never route to. */
export const TEST_HINT_SENDERS: readonly string[] = ["backend", "frontend", "mobile"];

/** The lane test hints are written to. */
export const TEST_HINT_RECEIVER = "test";

/**
 * Test-hint routes (`155`): one `{ sender, receiver, label: "success" }` per implementer in
 * `TEST_HINT_SENDERS` and per `@test` agent node LATER on its success path (through any node, agents
 * included), unless the sender's own success edge already leads to that receiver, which is a normal
 * route and carries the same payload. The default workflow is the case this exists for:
 * backend -> frontend -> manager_review -> test, where no backend edge ever reaches the test lane.
 *
 * `350`: by ROLE. `roleOf` (a `roleResolver` from fork-template.ts) maps a bare agent to the template
 * it was forked from, so a renamed fork of backend sends hints and a renamed fork of test receives
 * them in its OWN lane (the receiver is that node's own bare agent, never the role). Without `roleOf`
 * every agent plays its own name, the pre-`350` behaviour.
 *
 * Not a route the orchestrator can take — never merge these into `handoffRoutes()`, whose output is
 * what a `HANDOFF:` label is checked against. They feed only the payload instruction (SubagentStart),
 * the missing-payload check on `HANDOFF: success` (SubagentStop) and the install-time sync. The
 * delivery itself needs nothing new: `@test`'s SubagentStart inlines every same-run file in its lane.
 *
 * Condition edges are not followed: a later step means one on the success path, not a fix loop.
 */
export function testHintRoutes(
  workflows: MaestroWorkflowV3[] | null | undefined,
  instances: MaestroInstanceV3[] | null | undefined,
  roleOf: (agent: string) => string = (agent) => agent
): HandoffRoute[] {
  const out: HandoffRoute[] = [];
  const seen = new Set<string>();
  const direct = new Set(
    handoffRoutes(workflows, instances)
      .filter((r) => r.label === "success" && r.receiver)
      .map((r) => `${r.sender}/${r.receiver}`)
  );

  for (const wf of workflows ?? []) {
    const nodes = wf.nodes ?? [];
    const edges = wf.edges ?? [];

    // Every test-role agent after `fromId` on the success path, in walk order. Bounded by `visited`:
    // a user-authored success cycle must not recurse forever.
    const testsLater = (fromId: string, visited: Set<string>, found: string[]): string[] => {
      for (const edge of edges) {
        if (edge.from !== fromId || edge.kind !== "success" || visited.has(edge.to)) continue;
        visited.add(edge.to);
        const agent = nodeAgent(nodeById(wf, edge.to), instances);
        if (agent && roleOf(agent) === TEST_HINT_RECEIVER && !found.includes(agent)) found.push(agent);
        testsLater(edge.to, visited, found);
      }
      return found;
    };

    for (const node of nodes) {
      const sender = nodeAgent(node, instances);
      if (!sender || !TEST_HINT_SENDERS.includes(roleOf(sender))) continue;
      for (const receiver of testsLater(node.id, new Set([node.id]), [])) {
        const key = `${sender}/${receiver}`;
        if (direct.has(key) || seen.has(key)) continue;
        seen.add(key);
        out.push({ sender, receiver, label: "success" });
      }
    }
  }

  return out;
}

/**
 * `457`: the test payload a builder writes again when a cold review fix is done. One
 * `{ sender, receiver, label }` per implementer (`TEST_HINT_SENDERS`, by role) with a condition edge
 * straight to a named step that gets "paths only" (`stepPayloadOf`: the cold reviewer), and per
 * `@test`-role agent that sender already writes a payload for (its own success route, or its test-hint
 * route). `label` is that condition edge's label.
 *
 * Like `testHintRoutes`, never a route the orchestrator takes, so never merged into `handoffRoutes()`:
 * the paths-only step must not see this payload. The fix can change which tests are broken; the
 * orchestrator remakes the step's `.broken-tests.md` from the newest payload, and `@test` reads the
 * newest one when its step comes. A payload not written again is reported and never blocks the route.
 */
export function brokenTestsRefreshRoutes(
  workflows: MaestroWorkflowV3[] | null | undefined,
  instances: MaestroInstanceV3[] | null | undefined,
  roleOf: (agent: string) => string = (agent) => agent
): HandoffRoute[] {
  const lanes = [
    ...handoffRoutes(workflows, instances).filter((r) => r.label === "success"),
    ...testHintRoutes(workflows, instances, roleOf),
  ].filter((r) => r.receiver && roleOf(r.receiver) === TEST_HINT_RECEIVER);
  const out: HandoffRoute[] = [];
  const seen = new Set<string>();
  for (const wf of workflows ?? []) {
    for (const edge of wf.edges ?? []) {
      if (edge.kind !== "condition" || !edge.label) continue;
      const sender = nodeAgent(nodeById(wf, edge.from), instances);
      if (!sender || !TEST_HINT_SENDERS.includes(roleOf(sender))) continue;
      const target = nodeById(wf, edge.to);
      const step = target?.type === "agent" ? (instances ?? []).find((x) => x.name === target.instance) : undefined;
      if (!isStepInstance(step) || stepPayloadOf(step) !== "paths only") continue;
      for (const lane of lanes) {
        const key = `${sender} ${edge.label} ${lane.receiver}`;
        if (lane.sender !== sender || seen.has(key)) continue;
        seen.add(key);
        out.push({ sender, receiver: lane.receiver, label: edge.label });
      }
    }
  }
  return out;
}

/**
 * The steps that run AFTER `agent` on the success path of `workflows`, in order, deduplicated:
 * `@<agent>` for agent nodes, the node type (`manager_review`, `human_review`) or `skill:<id>`
 * otherwise. Condition edges are not followed, the same rule as `testHintRoutes`. Lets a checking
 * agent (@test) tell work a later step owns (docs for @scribe) from a defect it must FAIL on.
 * Empty when the agent is not in these workflows or is the last step.
 */
export function laterSuccessSteps(
  workflows: MaestroWorkflowV3[] | null | undefined,
  instances: MaestroInstanceV3[] | null | undefined,
  agent: string
): string[] {
  const bare = bareAgentName(agent);
  const label = (node: MaestroNodeV3): string => {
    // A dangling instance keeps its own name in the label, where the routes above get null.
    if (node.type === "agent") return `@${nodeAgent(node, instances) ?? node.instance}`;
    if (node.type === "skill") return `skill:${node.skill ?? node.id}`;
    return node.type;
  };

  const out: string[] = [];
  for (const wf of workflows ?? []) {
    const nodes = wf.nodes ?? [];
    const edges = wf.edges ?? [];
    const start = nodes.find((n) => n.type === "agent" && label(n) === `@${bare}`);
    if (!start) continue;
    // Walk the success chain forward; `visited` bounds a user-authored success cycle.
    const visited = new Set<string>([start.id]);
    let frontier = [start.id];
    while (frontier.length) {
      const next: string[] = [];
      for (const id of frontier) {
        for (const e of edges) {
          if (e.from !== id || e.kind !== "success" || visited.has(e.to)) continue;
          visited.add(e.to);
          const node = nodeById(wf, e.to);
          if (!node) continue;
          const name = label(node);
          if (name !== `@${bare}` && !out.includes(name)) out.push(name);
          next.push(e.to);
        }
      }
      frontier = next;
    }
  }
  return out;
}

/** The routes leaving one agent — what the SubagentStart hook injects, and what `034`'s UI lists. */
export function routesFrom(routes: HandoffRoute[], agent: string): HandoffRoute[] {
  const bare = bareAgentName(agent);
  return routes.filter((r) => r.sender === bare);
}

/**
 * The distinct `(sender, receiver)` pairs a project actually wires, as handoff ids — what the sync
 * materializes files for. Routes with a null receiver drop out: there is no pair to key a template
 * on.
 */
export function handoffPairs(routes: HandoffRoute[]): string[] {
  const ids = new Set<string>();
  for (const r of routes) if (r.receiver) ids.add(`${r.sender}/${r.receiver}`);
  return [...ids];
}
