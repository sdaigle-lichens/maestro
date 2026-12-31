// `351`: the names and choices of a named workflow step, pure (no `fs`), so `config-validate.ts`
// (in the `maestro-session` bundle) and `workflow-spec.ts` share them with `generated-agents.ts`
// without pulling that module's file and plugin lookups in.

import { STEP_PAYLOADS } from "./contracts.js";
import type { StepPayload } from "./contracts.js";
import type { MaestroInstanceV3 } from "./types.js";

export type { StepPayload };

/** What separates a base agent's name from its step's slug. `forkAgent` refuses it in a hand-made name. */
export const GENERATED_SEPARATOR = "--";

/** The builder-notes choices for a named step (defined in `contracts.ts`, which the renderer reads). */
export { STEP_PAYLOADS };

/**
 * Bases whose own lane is channel-only (the channel write guard confines them): a named step of one
 * defaults to "paths only", so a second review does not silently get the builder's full notes.
 */
export const CHANNEL_ONLY_BASES: readonly string[] = ["reviewer", "refactor"];

/** The slim overlay a "paths only" step gets from each sender (`346`'s cold-review pair). */
export const PATHS_ONLY_PAYLOAD = [
  "```json",
  "{",
  '  "task_file": "<path of the active task file, .claude/maestro-tasks/NNN-*.md>",',
  '  "direction_brief": "<path of the manager review\'s direction brief, the round\'s review file>",',
  '  "plan_review_notes": "<path of the task\'s plan-review notes, or null when it has none>",',
  '  "diff_range": "<base>..HEAD, the range the cold review reads (uncommitted work included when it ends at HEAD)",',
  '  "broken_tests": "<path of .claude/maestro-tasks/<active_task without .md>.broken-tests.md, which the orchestrator writes with only your brokenTests list and your test run (command, result, tree); null when you listed no broken test>"',
  "}",
  "```",
  "",
  "Only these paths. No summary of the change, no design notes, no areas of concern: the step reads the diff without the builder's account of it.",
  "",
].join("\n");

/**
 * `453`: the "paths only" overlay bodies earlier versions wrote (before `broken_tests`), still this
 * module's own: a sync replaces one with `PATHS_ONLY_PAYLOAD` and an orphan sweep removes it.
 */
export const PREVIOUS_PATHS_ONLY_PAYLOADS: readonly string[] = [
  PATHS_ONLY_PAYLOAD.replace(/,\n {2}"broken_tests": [^\n]*/, "").replace(
    "Only these paths.",
    "Only these four paths."
  ),
];

function bare(name: string): string {
  return name.slice(name.lastIndexOf(":") + 1);
}

/** A step's text as a name part: lower case, ASCII letters and digits, runs of anything else as one `-`. */
export function stepSlug(step: string): string {
  if (typeof step !== "string") return "";
  return step
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

/** `<base>--<stepSlug(step)>`, the agent (and instance) name of a named step. Empty when either part is. */
export function generatedAgentName(base: string, step: string): string {
  const b = bare(typeof base === "string" ? base.trim() : "");
  const slug = stepSlug(step);
  if (!b || !slug) return "";
  return `${b}${GENERATED_SEPARATOR}${slug}`;
}

/** The base part of a generated name (before the first `--`), or null when the name has none. */
export function baseOfGenerated(name: string): string | null {
  if (typeof name !== "string") return null;
  const at = name.indexOf(GENERATED_SEPARATOR);
  return at > 0 ? name.slice(0, at) : null;
}

/** The payload a named step of `base` gets when the instance stores none. */
export function defaultStepPayload(base: string): StepPayload {
  return CHANNEL_ONLY_BASES.includes(bare(base)) ? "paths only" : "full";
}

/** The stored payload when it is one of the three choices, else the base's default. */
export function stepPayloadOf(inst: Pick<MaestroInstanceV3, "agent" | "payload">): StepPayload {
  if (inst.payload && STEP_PAYLOADS.includes(inst.payload)) return inst.payload;
  return defaultStepPayload(baseOfGenerated(bare(inst.agent)) ?? inst.agent);
}

/** Does this fork record describe a generated step agent? */
export function isGeneratedRecord(record: unknown): boolean {
  return !!record && typeof record === "object" && !!(record as { generated?: unknown }).generated;
}

/** An instance that names a step (a non-empty `step` string). */
export function isStepInstance(
  inst: MaestroInstanceV3 | null | undefined
): inst is MaestroInstanceV3 & { step: string } {
  return !!inst && typeof inst.step === "string" && inst.step.trim() !== "";
}
