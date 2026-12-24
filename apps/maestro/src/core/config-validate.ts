// Reports the collision the canvas already refuses to create: two workflow instances on the same
// bare `agent`, PLACED in the same workflow. `maestro.json` is explicitly hand-editable
// (CLAUDE.md, `/maestro-update`'s own description), so a hand-edit, a merge-conflict resolution,
// or any third-party write can produce it — and today nothing downstream complains. It reaches the
// runtime as route loss (`handoff-routes.ts` dedups on `sender + label` with `sender` the bare
// agent — one of two edges is silently discarded), unioned skills (`success-path.ts`), and a
// stamp collision (`handoff-channels.ts`). See task `041` and the `maestro-architecture` skill.
//
// Pure — no `fs`, matching `handoff-routes.ts`, which this leans on for the "placed" definition.
// REPORT ONLY: nothing here renames an instance or removes a node. Renaming somebody's instance or
// deleting a node is not a repair this tool gets to choose — the fork affordance in the picker is
// the offered way out.

import { baseOfGenerated, generatedAgentName, isStepInstance } from "./step-names.js";
import { bareAgentName } from "./success-path.js";
import type { ConfigIssue } from "./contracts.js";
import type { MaestroConfigV3 } from "./types.js";

export type { ConfigIssue };

/**
 * Per workflow, every bare agent carried by more than one PLACED instance — an instance an `agent`
 * node in THAT workflow actually references. An instance defined in `workflow_instances` but not
 * placed anywhere costs nothing (nothing downstream ever resolves it), and two instances on the
 * same agent in two different workflows don't collide with each other — a session only ever has
 * one active workflow. Namespaced (`maestro:backend`) and bare (`backend`) spellings of the same
 * agent compare equal, via the same `bareAgentName` every route/skill/channel resolution uses.
 */
export function duplicateAgentTypes(cfg: MaestroConfigV3 | null): ConfigIssue[] {
  if (!cfg) return [];
  const instByName = new Map(cfg.workflow_instances.map((i) => [i.name, i]));
  const issues: ConfigIssue[] = [];

  for (const wf of cfg.workflows ?? []) {
    const placedByAgent = new Map<string, Set<string>>();
    for (const node of wf.nodes ?? []) {
      if (node.type !== "agent" || !node.instance) continue;
      const inst = instByName.get(node.instance);
      if (!inst) continue;
      const agent = bareAgentName(inst.agent);
      const names = placedByAgent.get(agent) ?? new Set<string>();
      names.add(inst.name);
      placedByAgent.set(agent, names);
    }
    for (const [agent, names] of placedByAgent) {
      if (names.size < 2) continue;
      const list = [...names].sort();
      issues.push({
        kind: "duplicate-agent-type",
        workflow: wf.name,
        detail:
          `Workflow "${wf.name}" places ${list.length} instances on agent "${agent}" (${list.join(", ")}) — ` +
          `the runtime routes handoffs by agent type and can only see one of them. Name the second step ` +
          `(${agent} as "<step name>") so Maestro gives it an agent of its own.`,
      });
    }
  }
  return issues;
}

/**
 * `351`: every PLACED named step (an instance with `step`) whose agent is wrong or missing: its
 * `agent` (and `name`) must be `generatedAgentName(base, step)`, and `.claude/agents/<agent>.md`
 * must exist (`agentFileExists`, the one fs question, asked by the caller). A missing file means the
 * workflow was edited by hand or on another branch and no save has generated the agent since: the
 * step would fail, or a caller would fall back to the base. A placed step whose name is shared by
 * several `workflow_instances` entries with different step texts ("cold review", "Cold Review": one
 * slug) is reported too: the lookup keeps only one of them. Report only, like the check above.
 */
export function generatedStepIssues(
  cfg: MaestroConfigV3 | null,
  agentFileExists: (agentName: string) => boolean
): ConfigIssue[] {
  if (!cfg) return [];
  const instByName = new Map(cfg.workflow_instances.map((i) => [i.name, i]));
  const stepTextsByName = new Map<string, Set<string>>();
  for (const i of cfg.workflow_instances) {
    if (!isStepInstance(i)) continue;
    const texts = stepTextsByName.get(i.name) ?? new Set<string>();
    texts.add(i.step.trim());
    stepTextsByName.set(i.name, texts);
  }
  const issues: ConfigIssue[] = [];
  for (const wf of cfg.workflows ?? []) {
    const seen = new Set<string>();
    for (const node of wf.nodes ?? []) {
      if (node.type !== "agent" || !node.instance) continue;
      const inst = instByName.get(node.instance);
      if (!isStepInstance(inst) || seen.has(inst.name)) continue;
      seen.add(inst.name);
      const texts = stepTextsByName.get(inst.name);
      if (texts && texts.size > 1) {
        issues.push({
          kind: "generated-step-conflict",
          workflow: wf.name,
          detail:
            `Workflow "${wf.name}" places "${inst.name}", which several instances define with different step names ` +
            `(${[...texts]
              .sort()
              .map((t) => `"${t}"`)
              .join(", ")}) that make the same agent. ` +
            `Keep one instance and name the other step differently.`,
        });
      }
      const agent = bareAgentName(inst.agent);
      const base = baseOfGenerated(agent);
      const expected = base ? generatedAgentName(base, inst.step) : "";
      if (!expected || expected !== agent || inst.name !== agent) {
        issues.push({
          kind: "generated-step-name",
          workflow: wf.name,
          detail:
            `Workflow "${wf.name}" names the step "${inst.step}" on instance "${inst.name}" (agent "${inst.agent}"), ` +
            `but a named step's instance and agent must both be "<base>--<step>"${expected ? ` ("${expected}")` : ""}. ` +
            `Re-add the step in the Maestro app or fix both names by hand.`,
        });
      } else if (!agentFileExists(agent)) {
        issues.push({
          kind: "generated-step-missing",
          workflow: wf.name,
          detail:
            `Workflow "${wf.name}" has the step "${inst.step}", whose agent .claude/agents/${agent}.md is missing. ` +
            `Save the workflow in the Maestro app or run /maestro-update to generate it, then start a new session.`,
        });
      }
    }
  }
  return issues;
}

/**
 * The aggregate seam for every config-hygiene check. `duplicateAgentTypes` always runs;
 * `generatedStepIssues` (`351`) runs when the caller can answer `agentFileExists`.
 */
export function validateConfig(
  cfg: MaestroConfigV3 | null,
  agentFileExists?: (agentName: string) => boolean
): ConfigIssue[] {
  return [...duplicateAgentTypes(cfg), ...(agentFileExists ? generatedStepIssues(cfg, agentFileExists) : [])];
}
