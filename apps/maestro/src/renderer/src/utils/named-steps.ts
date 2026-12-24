// `351`: what the renderer needs to know about named steps — an agent placed a second time in a
// workflow under a step name, backed by a generated agent `<base>--<step-slug>` that a save writes.
//
// The name scheme itself is core's (`src/core/step-names.ts`), which the renderer may not import
// (`test/isolation.test.ts`): names come from the instance (`name` and `agent` both the generated
// name, `step` the user's text) or from `data:generated-agents`, and a new one from `config:named-step`.

import type { GeneratedAgentInfo, MaestroInstanceV3 } from "../../../shared/ipc";

/** An instance that names a step (a non-empty `step`). */
export function isStepInstance(
  inst: MaestroInstanceV3 | null | undefined
): inst is MaestroInstanceV3 & { step: string } {
  return !!inst && typeof inst.step === "string" && inst.step.trim() !== "";
}

/**
 * The base agent a step instance runs. `data:generated-agents` names it for a saved step; a step
 * placed since the last save is read off its generated name, whose base is everything before the
 * first `--` (the separator `step-names.ts` reserves for generated names).
 */
export function baseOfStep(inst: MaestroInstanceV3, generated: GeneratedAgentInfo[] = []): string {
  const info = generated.find((g) => g.name === inst.agent);
  if (info) return info.base;
  const at = inst.agent.indexOf("--");
  return at > 0 ? inst.agent.slice(0, at) : inst.agent;
}

/** `<base> · <step>`, the label a step's node and lists show in place of the generated name. */
export function stepLabel(inst: MaestroInstanceV3, generated: GeneratedAgentInfo[] = []): string {
  return isStepInstance(inst) ? `${baseOfStep(inst, generated)} · ${inst.step}` : inst.name;
}

/**
 * Every generated agent's name: the saved ones `data:generated-agents` lists, plus each step
 * instance in the config being edited. Agent lists and checklists leave these out, so a generated
 * agent is never placed, edited or forked directly (its file is rewritten on every save).
 */
export function generatedAgentNames(instances: MaestroInstanceV3[], generated: GeneratedAgentInfo[] = []): Set<string> {
  const names = new Set(generated.map((g) => g.name));
  for (const inst of instances) if (isStepInstance(inst)) names.add(inst.agent);
  return names;
}

/** The generated agent → its base, for resolving avatar, type and tag through the base. */
export function generatedBases(
  instances: MaestroInstanceV3[],
  generated: GeneratedAgentInfo[] = []
): Map<string, string> {
  const out = new Map(generated.map((g) => [g.name, g.base] as const));
  for (const inst of instances) if (isStepInstance(inst) && !out.has(inst.agent)) out.set(inst.agent, baseOfStep(inst));
  return out;
}

/** Base agent → the step names placed on it (`"cold review"`), for "also at: …" on the base. */
export function stepsByBase(
  instances: MaestroInstanceV3[],
  generated: GeneratedAgentInfo[] = []
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (base: string, step: string) => {
    const list = out.get(base) ?? [];
    if (!list.includes(step)) list.push(step);
    out.set(base, list);
  };
  for (const g of generated) add(g.base, g.step);
  for (const inst of instances) if (isStepInstance(inst)) add(baseOfStep(inst, generated), inst.step.trim());
  return out;
}

/** A per-agent attribute (avatar, type, tag) for `name`, read through its base when it is generated. */
export function throughBase<T>(name: string, values: Record<string, T>, bases: Map<string, string>): T | undefined {
  const base = bases.get(name);
  return base !== undefined ? (values[base] ?? values[name]) : values[name];
}
