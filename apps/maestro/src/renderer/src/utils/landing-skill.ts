// What the `/maestro` skill pickers may offer, so the project can never hold two landing skills
// (`192`): the landing skill is one value of its own, and the Maestro end list never offers it.

import { DEFAULT_LANDING_SKILL, DEFAULT_PR_SKILL, PR_LANDING_SKILL, stripNamespace } from "../../../core/text.js";
import type { MaestroSkillListsSlice } from "../../../shared/ipc";

// One definition each, in `src/core/text.ts` (the renderer may not import `src/core/skill-lists.ts`;
// see the `src/core` boundary in `test/isolation.test.ts`). Re-exported for the pickers.
export { DEFAULT_LANDING_SKILL, PR_LANDING_SKILL, DEFAULT_PR_SKILL };
const BUILT_IN_LANDING_SKILLS = [DEFAULT_LANDING_SKILL, PR_LANDING_SKILL];

/** `plugin:skill` and `skill` name the same skill for a list's purposes: compare on what follows the last colon. */
export const bareSkillName = stripNamespace;

/** The catalog without the landing skills (the built-in one and the selected one), for the end list. */
export function endSkillChoices(available: string[], landingSkill: string | null): string[] {
  const landing = new Set([...BUILT_IN_LANDING_SKILLS, ...(landingSkill ? [landingSkill] : [])].map(bareSkillName));
  return available.filter((id) => !landing.has(bareSkillName(id)));
}

/**
 * The dropdown's skills: the installed catalog, plus the built-in landing skill and the stored value,
 * so the built-in ones can always be chosen and the latter is shown even when nothing installed matches it.
 */
export function landingSkillChoices(available: string[], current: string | null): string[] {
  const extra = [...BUILT_IN_LANDING_SKILLS, ...(current ? [current] : [])].filter((id) => !available.includes(id));
  return [...new Set([...extra, ...available])];
}

/** The lists with `landing` as the landing skill, taken out of the end list so it runs only once. */
export function withLandingSkill(lists: MaestroSkillListsSlice, landing: string | null): MaestroSkillListsSlice {
  const maestro = landing
    ? lists.end_skills.maestro.filter((id) => bareSkillName(id) !== bareSkillName(landing))
    : lists.end_skills.maestro;
  return { ...lists, end_skills: { ...lists.end_skills, maestro }, landing_skill: landing };
}

/** The pull-request skill dropdown's skills: the installed catalog plus the default and the stored value. */
export function prSkillChoices(available: string[], current: string): string[] {
  const extra = [DEFAULT_PR_SKILL, current].filter((id) => !available.includes(id));
  return [...new Set([...extra, ...available])];
}

/** The lists with `pr` as the pull-request skill (`193`); blank falls back to the default. */
export function withPrSkill(lists: MaestroSkillListsSlice, pr: string): MaestroSkillListsSlice {
  return { ...lists, pr_skill: pr.trim() || DEFAULT_PR_SKILL };
}
