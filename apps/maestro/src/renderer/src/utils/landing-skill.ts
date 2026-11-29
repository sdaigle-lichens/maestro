// What the `/maestro` skill pickers may offer, so the project can never hold two landing skills
// (`192`): the landing skill is one value of its own, and the Maestro end list never offers it.

import type { MaestroSkillListsSlice } from "../../../shared/ipc";

// A copy of `DEFAULT_LANDING_SKILL` in `src/core/skill-lists.ts`, which the renderer may not import
// (see the `src/core` boundary in `test/isolation.test.ts`). Keep the two equal.
export const DEFAULT_LANDING_SKILL = "maestro:land-the-task";

/** `plugin:skill` and `skill` name the same skill for a list's purposes: compare on what follows the last colon. */
export function bareSkillName(id: string): string {
  return id.slice(id.lastIndexOf(":") + 1);
}

/** The catalog without the landing skills (the built-in one and the selected one), for the end list. */
export function endSkillChoices(available: string[], landingSkill: string | null): string[] {
  const landing = new Set([DEFAULT_LANDING_SKILL, landingSkill ?? DEFAULT_LANDING_SKILL].map(bareSkillName));
  return available.filter((id) => !landing.has(bareSkillName(id)));
}

/**
 * The dropdown's skills: the installed catalog, plus the built-in landing skill and the stored value,
 * so the former can always be chosen and the latter is shown even when nothing installed matches it.
 */
export function landingSkillChoices(available: string[], current: string | null): string[] {
  const extra = [DEFAULT_LANDING_SKILL, ...(current ? [current] : [])].filter((id) => !available.includes(id));
  return [...new Set([...extra, ...available])];
}

/** The lists with `landing` as the landing skill, taken out of the end list so it runs only once. */
export function withLandingSkill(lists: MaestroSkillListsSlice, landing: string | null): MaestroSkillListsSlice {
  const maestro = landing
    ? lists.end_skills.maestro.filter((id) => bareSkillName(id) !== bareSkillName(landing))
    : lists.end_skills.maestro;
  return { ...lists, end_skills: { ...lists.end_skills, maestro }, landing_skill: landing };
}
