/** The slice of a discovered skill the start/end skill pickers need. */
export interface ListSkill {
  id: string;
  source: string;
}

/** The orchestrator these lists run inside; offering it would loop. */
const ORCHESTRATOR = "maestro";

/**
 * The ids the pickers offer. Discovery already returns the id a list stores: plugin skills
 * plugin-qualified (`code-graph:refactor-scout`), Maestro's own, project and user skills bare. So the
 * offered id is exactly `id`, never prefixed again.
 */
export function offeredSkillIds(skills: ListSkill[]): string[] {
  return skills.map((s) => s.id).filter((id) => id !== ORCHESTRATOR);
}

/**
 * Ids an existing list entry may use without being flagged missing: every offered id, the bare name
 * of a plugin-qualified skill, and the `<source>:<id>` form of a bare Maestro skill.
 */
export function knownSkillIds(skills: ListSkill[]): Set<string> {
  const known = new Set(offeredSkillIds(skills));
  for (const s of skills) {
    known.add(s.id);
    const colon = s.id.indexOf(":");
    if (colon >= 0) known.add(s.id.slice(colon + 1));
    else if (s.source !== "project" && s.source !== "user") known.add(`${s.source}:${s.id}`);
  }
  return known;
}
