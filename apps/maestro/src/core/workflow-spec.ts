// Applying and reading back a compact WorkflowSpec — the mechanics behind the `create-workflow`
// and `update-workflow` skills, which add or change a workflow in `.claude/maestro.json` from a
// declarative spec instead of hand-authored graph JSON.
//
// PURE — no `fs`, no `node:sqlite`, no node built-in of any kind, matching `seed.ts`'s own header
// discipline. It must run under bare `node` with no `node_modules` once bundled to
// `plugins/maestro/scripts/lib/maestro-workflow-spec.cjs`; agent discovery (what's actually
// installed) stays OUTSIDE this module — `cfg.agents_available` arrives as data, already resolved
// by the caller (the CLI, which does touch fs to read maestro.json).
//
// Layout is DELEGATED, never retyped: `placeConditionLabels` (label-layout.ts) owns condition-label
// placement, `sideTracker` + `BASE_STEP`/`PER_SKILL_STEP` (seed.ts) own which side a condition edge
// exits from and the vertical rhythm of a freshly laid-out column. This module's own job is
// deciding WHICH nodes and edges exist and where a genuinely new one starts out — never how a label
// or a handle is drawn.

import { placeConditionLabels } from "./label-layout.js";
import { BASE_STEP, PER_SKILL_STEP, sideTracker } from "./seed.js";
import { bareAgentName } from "./success-path.js";
import { duplicateAgentTypes } from "./config-validate.js";
import { baseOfGenerated, generatedAgentName } from "./step-names.js";
import type { ApplyWorkflowSpecResult, ConfigIssue, WorkflowSpec, WorkflowSpecRoute } from "./contracts.js";
import type { MaestroConfigV3, MaestroEdgeV3, MaestroInstanceV3, MaestroNodeV3, MaestroWorkflowV3 } from "./types.js";

/** Off-path nodes (a condition endpoint not on the success path) get their own column. */
const SIDE_COLUMN_X = 360;

/** A manager-review node id: `manager_review-<n>` (the canvas numbers each one it adds). */
const MANAGER_REVIEW_ID = /^manager_review-\d+$/;

interface ParsedStep {
  /** The node id this step token resolves to — equal to the token itself except for `skill:<id>`. */
  id: string;
  type: "agent" | "human_review" | "manager_review" | "skill";
  /** agent steps only: the `workflow_instances` name this step refers to (== the token). */
  instance?: string;
  /** skill steps only: the bare skill id. */
  skill?: string;
  /** `351`, named agent steps only (`reviewer as "cold review"`): the base agent and the step text. */
  named?: { base: string; step: string };
  /** `351`: a `<agent> as "<step name>"` token whose step name has no letters or digits (no slug). */
  unusableStep?: string;
}

/** `351`: `<agent> as "<step name>"`, a named step of `<agent>` backed by its own generated agent. */
const NAMED_STEP = /^(\S+)\s+as\s+"(.+)"$/;

/**
 * Parse one `WorkflowSpec.steps`/condition-endpoint token into what kind of node it names.
 *
 * The exact vocabulary `seed.ts`'s `linearWorkflow` already uses (see its lines ~181-189):
 * `"human_review-1"` is the one representable human-review node; `"skill:<id>"` is a skill node run
 * inline by the orchestrator, keyed by the bare id (not the `skill:`-prefixed token); anything else
 * is the literal name of a `workflow_instances` entry. `<agent> as "<step name>"` (`351`) is a named
 * step: its node and instance are `generatedAgentName(agent, step)` (`reviewer--cold-review`); a token
 * whose step has no letters or digits carries `unusableStep` and is refused by `applyWorkflowSpec`.
 */
function parseStep(step: string): ParsedStep {
  const named = NAMED_STEP.exec(step.trim());
  if (named) {
    const name = generatedAgentName(named[1], named[2]);
    if (name) return { id: name, type: "agent", instance: name, named: { base: named[1], step: named[2].trim() } };
    return { id: step, type: "agent", instance: step, unusableStep: named[2] };
  }
  if (step === "human_review-1") return { id: step, type: "human_review" };
  if (MANAGER_REVIEW_ID.test(step)) return { id: step, type: "manager_review" };
  if (step.startsWith("skill:")) {
    const skill = step.slice("skill:".length);
    return { id: skill, type: "skill", skill };
  }
  return { id: step, type: "agent", instance: step };
}

const succ = (from: string, to: string): MaestroEdgeV3 => ({
  from,
  to,
  kind: "success",
  sourceHandle: "bottom",
  targetHandle: "top",
});

/** The step token that names one of `wf`'s nodes (the inverse of `parseStep`); an unknown id is its own token. */
function tokenFor(wf: MaestroWorkflowV3, nodeId: string): string {
  const node = wf.nodes.find((n) => n.id === nodeId);
  if (!node) return nodeId;
  if (node.type === "human_review" || node.type === "manager_review") return node.id;
  if (node.type === "skill") return `skill:${node.skill ?? node.id}`;
  return node.instance ?? node.id;
}

/** The success chain from `main-session`: its edges in order, stopping before a node it already reached. */
function successChain(wf: MaestroWorkflowV3): MaestroEdgeV3[] {
  const chain: MaestroEdgeV3[] = [];
  const seen = new Set<string>(["main-session"]);
  let cur = "main-session";
  for (;;) {
    const next = wf.edges.find((e) => e.from === cur && e.kind === "success");
    if (!next || seen.has(next.to)) return chain;
    chain.push(next);
    seen.add(next.to);
    cur = next.to;
  }
}

/**
 * The node id a step token gets in an update of `wf`. A skill step already in `wf` keeps its stored id,
 * which can differ from the skill id (the canvas stores `skill-1`): a new id would lose its position and
 * rename its routes.
 */
function stepId(token: string, wf: MaestroWorkflowV3 | undefined): string {
  const parsed = parseStep(token);
  if (parsed.type !== "skill") return parsed.id;
  return wf?.nodes.find((n) => n.type === "skill" && (n.skill ?? n.id) === parsed.skill)?.id ?? parsed.id;
}

/** A stored edge's endpoints as the node ids an update of `wf` gives them. */
function appliedEnds(wf: MaestroWorkflowV3, e: MaestroEdgeV3): { from: string; to: string } {
  return { from: stepId(tokenFor(wf, e.from), wf), to: stepId(tokenFor(wf, e.to), wf) };
}

/**
 * What is wrong with `spec.conditions` as routes, before any node is built: an unknown `kind`, a
 * condition route with no label, or a second success route from one step (`417`).
 */
function routeErrors(spec: WorkflowSpec): string[] {
  const errors: string[] = [];
  const chain = ["main-session", ...spec.steps.map((s) => parseStep(s).id)];
  const nextOf = new Map<string, string>();
  for (let i = 0; i < chain.length - 1; i++) nextOf.set(chain[i], chain[i + 1]);

  for (const c of spec.conditions ?? []) {
    const route = `Route "${c.from}" to "${c.to}"`;
    // The spec comes from a JSON file, so `kind` can hold anything.
    const kind: unknown = c.kind;
    if (kind !== undefined && kind !== "success") {
      errors.push(
        `${route} has an unknown kind ${JSON.stringify(kind)}: use "success" for a pass route, or leave kind out for a condition route.`
      );
      continue;
    }
    if (c.kind !== "success") {
      if (!c.label?.trim()) {
        errors.push(`${route} is a condition route and needs a label (only a route of kind "success" can omit it).`);
      }
      continue;
    }
    const from = parseStep(c.from).id;
    const next = nextOf.get(from);
    if (next !== undefined) {
      errors.push(
        `${route} is a second success route: "${c.from}" already goes to "${next}" on success, and a step has one next step on success.`
      );
      continue;
    }
    nextOf.set(from, parseStep(c.to).id);
  }
  return errors;
}

/**
 * Build (or update) one workflow in `cfg` from a `WorkflowSpec`. Pure: returns a new config and
 * workflow, writes nothing anywhere. See `ApplyWorkflowSpecResult`'s own doc for the result shape.
 *
 * `mode: "create"` errors if `spec.name` already names a workflow in `cfg.workflows`; `"update"`
 * errors if it does not. Past that check, every step and condition endpoint is resolved to a node:
 * an existing `workflow_instances` name is reused as-is; a name that doesn't exist yet is created
 * fresh (`{ name: step, agent: step, loaded_skills: [], referenced_skills: [] }`) ONLY when that
 * name (compared as a bare agent name) is offered in `cfg.agents_available` — otherwise the step is
 * rejected with a message listing what IS available, and nothing is invented. Two steps resolving to
 * the same bare agent name is rejected the same way, before anything is built further — that
 * collision breaks route dedup, skill injection and channel lanes at runtime (see
 * `config-validate.ts`'s `duplicateAgentTypes`, which this function also runs — but only to REPORT,
 * post-write, never to gate it).
 *
 * On `"update"`, a node id already present in the target workflow's CURRENT `nodes[]` keeps its
 * stored `position` — only a genuinely new node gets a fresh one, laid out on the main column
 * (`x: 0`, success-path order) or a side column (`x: 360`, everything else) using the same
 * `BASE_STEP`/`PER_SKILL_STEP` vertical rhythm `seed.ts` seeds with. Condition-label offsets are
 * always recomputed via `placeConditionLabels`, in every mode.
 *
 * A `conditions` entry of `kind: "success"` becomes a success edge outside the chain (`417`). Leaving out
 * one the workflow has removes it, and `issues` names it (`removedPassRoutes`).
 */
export function applyWorkflowSpec(
  cfg: MaestroConfigV3,
  spec: WorkflowSpec,
  mode: "create" | "update"
): ApplyWorkflowSpecResult {
  const existingWorkflow = cfg.workflows.find((w) => w.name === spec.name);
  const errors: string[] = [];

  if (mode === "create" && existingWorkflow) {
    errors.push(`A workflow named "${spec.name}" already exists. Use update mode, or choose a different name.`);
  }
  if (mode === "update" && !existingWorkflow) {
    errors.push(`No workflow named "${spec.name}" exists to update. Use create mode, or check the name.`);
  }
  errors.push(...routeErrors(spec));
  if (errors.length > 0) {
    return {
      config: cfg,
      workflow: existingWorkflow ?? { name: spec.name, nodes: [], edges: [] },
      createdInstances: [],
      issues: [],
      errors,
    };
  }

  const idOf = (token: string): string => stepId(token, existingWorkflow);

  // Every node id already present in the workflow being updated keeps its stored position.
  const existingPositions = new Map<string, { x: number; y: number }>();
  if (existingWorkflow) {
    for (const n of existingWorkflow.nodes) if (n.position) existingPositions.set(n.id, n.position);
  }

  const instancesByName = new Map(cfg.workflow_instances.map((i) => [i.name, i]));
  const createdInstances: string[] = [];
  const newInstances: MaestroInstanceV3[] = [];

  // `351`: the step text each named step's generated name was first reached with, per name. Checked in
  // `buildNode` BEFORE a node already built for that name is reused, so two different step texts with
  // one slug ("cold review", "Cold  Review", "cold-review") are refused instead of merged.
  const namedStepText = new Map<string, string>();

  /** A named step's instance; `"refused"` when an error was already pushed, null when the base is not offered. */
  function resolveNamedStep(
    token: string,
    name: string,
    base: string,
    step: string
  ): MaestroInstanceV3 | "refused" | null {
    namedStepText.set(name, step);
    const found = instancesByName.get(name);
    if (found) return found;
    if (baseOfGenerated(bareAgentName(base))) {
      errors.push(`Step "${token}": "${base}" is itself a named step's agent; name a step of its base agent instead.`);
      return "refused";
    }
    const bareBase = bareAgentName(base);
    if (!cfg.agents_available.some((a) => bareAgentName(a) === bareBase)) return null;
    const inst: MaestroInstanceV3 = { name, agent: name, step, loaded_skills: [], referenced_skills: [] };
    instancesByName.set(name, inst);
    newInstances.push(inst);
    createdInstances.push(name);
    return inst;
  }

  function resolveAgentInstance(name: string): MaestroInstanceV3 | null {
    const found = instancesByName.get(name);
    if (found) return found;
    const bare = bareAgentName(name);
    const offered = cfg.agents_available.some((a) => bareAgentName(a) === bare);
    if (!offered) return null;
    const inst: MaestroInstanceV3 = { name, agent: name, loaded_skills: [], referenced_skills: [] };
    instancesByName.set(name, inst);
    newInstances.push(inst);
    createdInstances.push(name);
    return inst;
  }

  const skillCount = (instanceName: string): number => {
    const inst = instancesByName.get(instanceName);
    return inst ? inst.loaded_skills.length + inst.referenced_skills.length : 0;
  };

  const nodes: MaestroNodeV3[] = [];
  const nodeById = new Map<string, MaestroNodeV3>();
  // Every bare agent name already placed in THIS workflow, keyed to the instance name that placed
  // it first — so a second step resolving to the same bare agent is caught before anything else is
  // built, matching `duplicateAgentTypes`'s own definition of the collision (two PLACED instances
  // in one workflow sharing a bare agent).
  const placedBareAgents = new Map<string, string>();

  function buildNode(token: string, x: number, y: number): MaestroNodeV3 | null {
    const parsed = { ...parseStep(token), id: idOf(token) };
    if (parsed.unusableStep !== undefined) {
      errors.push(
        `Step "${token}": the step name "${parsed.unusableStep}" has no letters or digits, so it cannot name an agent.`
      );
      return null;
    }
    if (parsed.named) {
      const prior = namedStepText.get(parsed.id);
      if (prior !== undefined && prior !== parsed.named.step) {
        errors.push(
          `The steps "${prior}" and "${parsed.named.step}" of "${parsed.named.base}" both make agent "${parsed.id}" ` +
            `(step "${token}"): name the second step differently.`
        );
        return null;
      }
    }
    const already = nodeById.get(parsed.id);
    if (already) return already;

    if (parsed.type === "human_review" || parsed.type === "manager_review" || parsed.type === "skill") {
      const node: MaestroNodeV3 =
        parsed.type === "human_review" || parsed.type === "manager_review"
          ? { id: parsed.id, type: parsed.type, position: existingPositions.get(parsed.id) ?? { x, y } }
          : {
              id: parsed.id,
              type: "skill",
              skill: parsed.skill,
              position: existingPositions.get(parsed.id) ?? { x, y },
            };
      nodeById.set(node.id, node);
      nodes.push(node);
      return node;
    }

    const resolved = parsed.named
      ? resolveNamedStep(token, parsed.instance as string, parsed.named.base, parsed.named.step)
      : resolveAgentInstance(parsed.instance as string);
    if (resolved === "refused") return null;
    const inst = resolved;
    if (!inst) {
      const available = cfg.agents_available.length > 0 ? cfg.agents_available.join(", ") : "(none)";
      errors.push(
        `Step "${token}" names no existing workflow instance and no such agent is available. Available agents: ${available}.`
      );
      return null;
    }
    const bare = bareAgentName(inst.agent);
    const placedAs = placedBareAgents.get(bare);
    if (placedAs && placedAs !== inst.name) {
      errors.push(
        `Steps "${placedAs}" and "${inst.name}" both resolve to agent "${bare}" — two instances of the same ` +
          `agent cannot be placed in one workflow.`
      );
      return null;
    }
    placedBareAgents.set(bare, inst.name);
    const node: MaestroNodeV3 = {
      id: parsed.id,
      type: "agent",
      instance: inst.name,
      position: existingPositions.get(parsed.id) ?? { x, y },
    };
    nodeById.set(node.id, node);
    nodes.push(node);
    return node;
  }

  // Main column: the success chain, in order, x: 0.
  let mainY = BASE_STEP;
  for (const step of spec.steps) {
    const node = buildNode(step, 0, mainY);
    if (node) mainY += BASE_STEP + (node.type === "agent" ? skillCount(node.instance as string) : 0) * PER_SKILL_STEP;
  }

  // Side column: every condition endpoint not already on the success path, x: 360, in the order it
  // is first introduced by `spec.conditions` — the same order the seeded `refactor`/impl-agent side
  // nodes are built in (`buildWorkflow`/`buildTestsWorkflow`), which is what keeps a round-tripped
  // spec's node order matching the original.
  let sideY = BASE_STEP;
  for (const c of spec.conditions ?? []) {
    for (const token of [c.from, c.to]) {
      const id = idOf(token);
      if (nodeById.has(id)) continue;
      const node = buildNode(token, SIDE_COLUMN_X, sideY);
      if (node) sideY += BASE_STEP + (node.type === "agent" ? skillCount(node.instance as string) : 0) * PER_SKILL_STEP;
    }
  }

  if (errors.length > 0) {
    return {
      config: cfg,
      workflow: existingWorkflow ?? { name: spec.name, nodes: [], edges: [] },
      createdInstances: [],
      issues: [],
      errors,
    };
  }

  const seq = ["main-session", ...spec.steps.map(idOf)];
  const edges: MaestroEdgeV3[] = [];
  for (let i = 0; i < seq.length - 1; i++) edges.push(succ(seq[i], seq[i + 1]));

  // Which side a condition edge exits from is otherwise decided by `sideTracker`'s left/right
  // alternation per source column — but that alternation is stateful, and the seeded builders
  // (`buildWorkflow` et al.) call it in a construction order that is NOT the final edges[] order
  // (their `reviewerCode`/`refactorCode` arrays are built, and so call `side()`, before the
  // `edges.push(...)` statement that determines storage order). Replaying `side()` in
  // `spec.conditions` order alone would therefore reassign a different side to an unchanged route.
  // So an already-existing condition edge (matched by from/to/label, same as `workflowToSpec`
  // reads it back) KEEPS its stored `sourceHandle` — the same "don't relay out what didn't move"
  // rule this function applies to node positions — and only a genuinely new route takes whatever
  // `sideTracker` computes. `side()` is still called for every route, existing or new, purely to
  // keep its alternation counter advancing the way it would if every route had been placed fresh,
  // so a route added alongside several existing ones on the same source still alternates sensibly.
  // A pass route keeps both its handles, matched by its endpoints alone: a step has one, so its label
  // identifies nothing. It never calls `side()`, so it does not move the condition routes' sides.
  const existingConditionSide = new Map<string, string>();
  const existingSuccess = new Map<string, MaestroEdgeV3>();
  if (existingWorkflow) {
    for (const e of existingWorkflow.edges) {
      if (e.kind === "success") {
        const ends = appliedEnds(existingWorkflow, e);
        existingSuccess.set(`${ends.from}|${ends.to}`, e);
      } else if (e.sourceHandle) {
        existingConditionSide.set(`${e.from}|${e.to}|${e.label ?? ""}`, e.sourceHandle);
      }
    }
  }
  const side = sideTracker(nodes);
  for (const c of spec.conditions ?? []) {
    const from = idOf(c.from);
    const to = idOf(c.to);
    if (c.kind === "success") {
      const edge = succ(from, to);
      const stored = existingSuccess.get(`${from}|${to}`);
      if (stored?.sourceHandle) edge.sourceHandle = stored.sourceHandle;
      if (stored?.targetHandle) edge.targetHandle = stored.targetHandle;
      if (c.label) edge.label = c.label;
      edges.push(edge);
      continue;
    }
    const computedSide = side(from, to);
    const sourceHandle = existingConditionSide.get(`${from}|${to}|${c.label}`) ?? computedSide;
    edges.push({ from, to, kind: "condition", label: c.label, sourceHandle, targetHandle: "top" });
  }

  const workflow = placeConditionLabels({ name: spec.name, nodes, edges }, skillCount);

  const workflows =
    mode === "create" ? [...cfg.workflows, workflow] : cfg.workflows.map((w) => (w.name === spec.name ? workflow : w));
  const config: MaestroConfigV3 = {
    ...cfg,
    workflow_instances: [...cfg.workflow_instances, ...newInstances],
    workflows,
  };

  // Reported alongside the result, never used to repair or refuse the write — see this file's own
  // header and `config-validate.ts`'s.
  const issues = duplicateAgentTypes(config);
  if (existingWorkflow) issues.push(...removedPassRoutes(existingWorkflow, workflow));

  return { config, workflow, createdInstances, issues, errors: [] };
}

/**
 * One issue per pass route outside `before`'s success chain that `after` no longer has (`417`). Silent
 * when one of its steps left the workflow, or when the same route is now part of the chain.
 */
function removedPassRoutes(before: MaestroWorkflowV3, after: MaestroWorkflowV3): ConfigIssue[] {
  const chain = new Set(successChain(before));
  const issues: ConfigIssue[] = [];
  for (const e of before.edges) {
    if (e.kind !== "success" || chain.has(e)) continue;
    const { from, to } = appliedEnds(before, e);
    if (!after.nodes.some((n) => n.id === from) || !after.nodes.some((n) => n.id === to)) continue;
    if (after.edges.some((a) => a.kind === "success" && a.from === from && a.to === to)) continue;
    issues.push({
      kind: "removed-pass-route",
      workflow: after.name,
      detail:
        `The update removed the pass route from "${tokenFor(before, e.from)}" to "${tokenFor(before, e.to)}" ` +
        `of workflow "${after.name}": the spec left it out. To keep it, add ` +
        `${JSON.stringify({ from: tokenFor(before, e.from), to: tokenFor(before, e.to), kind: "success", label: e.label || undefined })} to its conditions.`,
    });
  }
  return issues;
}

/**
 * The inverse of `applyWorkflowSpec`: the `WorkflowSpec` that would round-trip a workflow already
 * on disk. `steps` walks the success path from `main-session` (node IDS in step-token vocabulary,
 * not the display labels `successPathSteps` in `success-path.ts` produces — those read `"@backend"`,
 * which isn't a step token). `conditions` is every labeled condition edge; an unlabeled one is
 * dropped, matching the HANDOFF contract's own rule that an unlabeled condition edge isn't routable.
 * It also holds every success edge outside that path, as `kind: "success"` (`417`), in edge order.
 */
export function workflowToSpec(wf: MaestroWorkflowV3, _instances: MaestroInstanceV3[]): WorkflowSpec {
  // `_instances` is part of the signature for symmetry with `applyWorkflowSpec`'s inputs and
  // because a future step-token vocabulary addition may need it; today a node's own `instance`
  // field already carries the name a step token resolves to, so nothing here reads the array.
  const chain = successChain(wf);
  const onChain = new Set(chain);
  const steps = chain.map((e) => tokenFor(wf, e.to));

  const conditions: WorkflowSpecRoute[] = [];
  for (const e of wf.edges) {
    const ends = { from: tokenFor(wf, e.from), to: tokenFor(wf, e.to) };
    if (e.kind === "success") {
      if (!onChain.has(e)) conditions.push({ ...ends, kind: "success", ...(e.label ? { label: e.label } : {}) });
    } else if (e.label) {
      conditions.push({ ...ends, label: e.label });
    }
  }

  return { name: wf.name, steps, conditions: conditions.length > 0 ? conditions : undefined };
}

export interface DeleteWorkflowResult {
  config: MaestroConfigV3;
  /** The workflow's instances that no remaining workflow places any more (kept, never deleted). */
  unplacedInstances: string[];
  errors: string[];
}

/**
 * Remove one workflow from the config. Its `workflow_instances` entries are KEPT — the same rule
 * `update-workflow` follows when a step is removed: an unplaced instance costs nothing and stays
 * reusable. Refuses to remove the last workflow, since every reader of `maestro.json` (the
 * orchestrator render, `resolveWorkflowName`'s default) assumes at least one exists. Pure.
 */
export function deleteWorkflow(cfg: MaestroConfigV3, name: string): DeleteWorkflowResult {
  const target = cfg.workflows.find((w) => w.name === name);
  if (!target) {
    const available = cfg.workflows.map((w) => w.name);
    return {
      config: cfg,
      unplacedInstances: [],
      errors: [`No workflow named "${name}". Available: ${available.length > 0 ? available.join(", ") : "(none)"}.`],
    };
  }
  if (cfg.workflows.length === 1) {
    return {
      config: cfg,
      unplacedInstances: [],
      errors: [`"${name}" is the only workflow; a project needs at least one.`],
    };
  }
  const workflows = cfg.workflows.filter((w) => w.name !== name);
  const stillPlaced = new Set(workflows.flatMap((w) => w.nodes.map((n) => n.instance).filter(Boolean) as string[]));
  const unplacedInstances = [
    ...new Set(target.nodes.map((n) => n.instance).filter((i): i is string => !!i && !stillPlaced.has(i))),
  ];
  return { config: { ...cfg, workflows }, unplacedInstances, errors: [] };
}
