// The one reader of the configurable start / end skill lists in `maestro.json`.
//
// Shared by the desktop app (via core) and the runtime scripts (bundled into
// plugins/maestro/scripts/lib/maestro-skill-lists.cjs), so the two cannot disagree. It takes
// `unknown` and never throws: the scripts feed it whatever JSON.parse returned, and an injected
// command that fails aborts the whole skill invocation.

import type { MaestroSkillListsSlice } from "./types.js";

/** The built-in landing skill: the fresh-seed default, and the id `192` moves out of the end list. */
export const DEFAULT_LANDING_SKILL = "maestro:land-the-task";

/** `193`: the landing skill that opens a pull request instead of merging. Selectable in its place. */
export const PR_LANDING_SKILL = "maestro:land-the-task-with-pr";

/** Both built-in landing skills: neither belongs in the end list, the landing setting names one. */
export const BUILT_IN_LANDING_SKILLS: readonly string[] = [DEFAULT_LANDING_SKILL, PR_LANDING_SKILL];

/** `193`: the skill `land-the-task-with-pr` hands the push and the PR to when `pr_skill` is not set. */
export const DEFAULT_PR_SKILL = "git:create-pr";

export interface ResolvedSkillLists {
  maestroStart: string[];
  toMaestroTasksStart: string[];
  /** `end_skills.maestro` without the landing skill, which runs once, after these. */
  maestroEnd: string[];
  /** `192`: the one skill that lands a finished task, or null for none. See `landingSkillOf`. */
  landingSkill: string | null;
  /** `193`: the skill `land-the-task-with-pr` opens its pull request with; `git:create-pr` when unset. */
  prSkill: string;
  /** `start_skills.maestro_manager`: run once by a maestro-manager at the start of an epic. */
  managerStart: string[];
  /** `end_skills.maestro_manager`: run once by a maestro-manager when an epic is finished. */
  managerEnd: string[];
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Non-empty strings only, trimmed, de-duplicated in first-seen order. Anything else is dropped,
 * including an id with internal whitespace (never a valid skill id, and it would break the
 * scripts' one-line output).
 */
function ids(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (id && !/\s/.test(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * `landing_skill` when it is authored: `null` (no landing skill) or a skill id. Absent or unusable,
 * the config predates the setting: its landing skill is the built-in one when `end_skills.maestro`
 * lists it, else none. An existing project that never listed it gets no landing skill.
 */
function landingSkillOf(value: unknown, end: string[]): string | null {
  if (value === null) return null;
  const [id] = ids([value]);
  return id ?? (end.includes(DEFAULT_LANDING_SKILL) ? DEFAULT_LANDING_SKILL : null);
}

/** `pr_skill` when it is a usable skill id; anything else is the default. */
function prSkillOf(value: unknown): string {
  const [id] = ids([value]);
  return id ?? DEFAULT_PR_SKILL;
}

/**
 * Resolve the skill lists.
 *
 *  - `start_skills` a plain object: authoritative, a missing key is an empty list.
 *  - `end_skills` is read the same way; absent is empty.
 *  - `landing_skill` (see `landingSkillOf`) never appears in `maestroEnd`, and neither does the
 *    built-in landing skill, so one run lands once whether or not the config is migrated.
 *  - Every degenerate input (absent, corrupt, `version !== 3`, wrong types, no `start_skills`)
 *    gives empty lists.
 */
export function resolveSkillLists(cfg: unknown): ResolvedSkillLists {
  if (!isPlainObject(cfg) || cfg.version !== 3) {
    return {
      maestroStart: [],
      toMaestroTasksStart: [],
      maestroEnd: [],
      landingSkill: null,
      prSkill: DEFAULT_PR_SKILL,
      managerStart: [],
      managerEnd: [],
    };
  }
  const start = isPlainObject(cfg.start_skills) ? cfg.start_skills : {};
  const end = isPlainObject(cfg.end_skills) ? cfg.end_skills : {};
  const listed = ids(end.maestro);
  const landingSkill = landingSkillOf(cfg.landing_skill, listed);
  return {
    maestroStart: ids(start.maestro),
    toMaestroTasksStart: ids(start.to_maestro_tasks),
    maestroEnd: listed.filter((id) => id !== landingSkill && !BUILT_IN_LANDING_SKILLS.includes(id)),
    landingSkill,
    prSkill: prSkillOf(cfg.pr_skill),
    managerStart: ids(start.maestro_manager),
    managerEnd: ids(end.maestro_manager),
  };
}

/** The resolved lists in the shape `maestro.json` stores and the app reads and writes. */
export function skillListsSlice(cfg: unknown): Required<MaestroSkillListsSlice> {
  const r = resolveSkillLists(cfg);
  return {
    start_skills: {
      maestro: r.maestroStart,
      to_maestro_tasks: r.toMaestroTasksStart,
      maestro_manager: r.managerStart,
    },
    end_skills: { maestro: r.maestroEnd, maestro_manager: r.managerEnd },
    landing_skill: r.landingSkill,
    pr_skill: r.prSkill,
  };
}
