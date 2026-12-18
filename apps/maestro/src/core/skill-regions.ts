// Managed-region helpers for the project's Maestro orchestrator skill
// (.claude/skills/maestro/SKILL.md).
//
// PORTED FROM plugins/maestro/scripts/lib/maestro-skill-regions.cjs — see
// ./success-path.ts for why this direction (core is source, plugin lib is a generated bundle).
//
// Two kinds of region live in that file:
//   - PLUGIN-OWNED regions (MANAGED_REGIONS) — their body comes from templates/maestro/SKILL.md
//     and is re-synced on every install/update, so template improvements reach already-installed
//     projects.
//   - RENDERED regions (RENDERED_REGIONS) — their body is generated from .claude/maestro.json by
//     renderOrchestrator(). They are nested inside a plugin-owned region, so a sync must carry the
//     installed content across (the renderer would otherwise have to run to restore it).
//
// Everything outside the plugin-owned regions is the user's and is never touched.

/** Plugin-owned regions, synced from the template. */
export const MANAGED_REGIONS = ["STEPS", "PRINCIPLES"] as const;

/** Generated regions whose installed content survives a template sync. */
export const RENDERED_REGIONS = ["HANDOFFS"] as const;

export function startMarker(name: string): string {
  return `<!-- Maestro:${name}:START -->`;
}

export function endMarker(name: string): string {
  return `<!-- Maestro:${name}:END -->`;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function regionRe(name: string): RegExp {
  return new RegExp(`${escapeRe(startMarker(name))}([\\s\\S]*?)${escapeRe(endMarker(name))}`);
}

/**
 * Body of a named region, trimmed of the newlines hugging the markers, or null if the region
 * is absent.
 */
export function extractRegion(text: string, name: string): string | null {
  const m = text.match(regionRe(name));
  return m ? m[1].replace(/^\n/, "").replace(/\n$/, "") : null;
}

/** Replace a named region's body. Returns the text unchanged if the region is absent. */
export function replaceRegion(text: string, name: string, replacement: string): string {
  const re = regionRe(name);
  if (!re.test(text)) return text;
  return text.replace(re, `${startMarker(name)}\n${replacement}\n${endMarker(name)}`);
}

export interface SyncResult {
  text: string;
  synced: string[];
  /**
   * Managed regions absent from the installed file (a pre-managed-regions install). When
   * non-empty the caller should treat the file as un-syncable and migrate it instead.
   */
  missing: string[];
}

/**
 * Every frontmatter `description` the orchestrator template has shipped before the current one,
 * as the raw YAML value (quotes included), newest-superseded first.
 *
 * The frontmatter sits outside every managed region, so `syncManagedRegions` never carries a new
 * description to an installed project. `syncOrchestratorDescription` closes that gap with the
 * prior-text rule `handoff-seeds.ts`'s `PRIOR_SEEDS` uses: a description that still equals one of
 * these verbatim was never touched by a human and is moved to the template's; anything else is
 * current or hand-edited and is left alone. Comparing against known-old text (no "migrated" flag)
 * is what makes it safe to run on every install and to run twice.
 *
 * CHANGING THE TEMPLATE'S DESCRIPTION IS NOT ENOUGH ON ITS OWN — add the shipped one here, or the
 * change reaches new installs only.
 */
export const PRIOR_ORCHESTRATOR_DESCRIPTIONS: readonly string[] = [
  `"Orchestrates Maestro workflows: classifies the user's request, runs the project's configured start skills, matches it to a workflow's success path, and manages the task graph. Invoke manually to drive a multi-agent workflow."`,
  `"Orchestrates Maestro workflows: classifies the user's request, runs the project's configured Step 1 gates, matches it to a workflow's success path, and manages the task graph. Invoke manually to drive a multi-agent workflow."`,
  `"Orchestrates Maestro workflows: classifies the user's request, runs confidence and design gates, matches it to a workflow's success path, and manages the task graph. Invoke manually to drive a multi-agent workflow."`,
];

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const DESCRIPTION_LINE_RE = /^description:[ \t]*(.*?)[ \t]*$/m;

/**
 * The raw YAML value of the leading frontmatter's single-line `description:` key (quotes kept),
 * or null when there is no frontmatter or no such key.
 */
export function frontmatterDescription(text: string): string | null {
  const fm = text.match(FRONTMATTER_RE);
  if (!fm) return null;
  const line = fm[1].match(DESCRIPTION_LINE_RE);
  return line ? line[1] : null;
}

export interface DescriptionSyncResult {
  text: string;
  /** True when the installed description was a known earlier one and now equals the template's. */
  replaced: boolean;
}

/**
 * Move the installed orchestrator's frontmatter description to the template's when it still equals
 * a known earlier template description (`PRIOR_ORCHESTRATOR_DESCRIPTIONS`). A hand-edited,
 * already-current or missing description is left exactly as it is, as is everything else in the
 * file.
 */
export function syncOrchestratorDescription(installed: string, template: string): DescriptionSyncResult {
  const next = frontmatterDescription(template);
  const current = frontmatterDescription(installed);
  if (next === null || current === null || current === next) return { text: installed, replaced: false };
  if (!PRIOR_ORCHESTRATOR_DESCRIPTIONS.includes(current)) return { text: installed, replaced: false };
  const fm = installed.match(FRONTMATTER_RE)!;
  const block = fm[0].replace(DESCRIPTION_LINE_RE, () => `description: ${next}`);
  return { text: block + installed.slice(fm[0].length), replaced: true };
}

/**
 * Sync every plugin-owned region of `installed` from `template`, preserving the installed body
 * of each rendered (generated) region and everything outside the managed regions.
 */
export function syncManagedRegions(installed: string, template: string): SyncResult {
  const missing = MANAGED_REGIONS.filter((name) => extractRegion(installed, name) === null);
  if (missing.length > 0) return { text: installed, synced: [], missing: [...missing] };

  const preserved = new Map<string, string>();
  for (const name of RENDERED_REGIONS) {
    const body = extractRegion(installed, name);
    if (body !== null) preserved.set(name, body);
  }

  let text = installed;
  const synced: string[] = [];
  for (const name of MANAGED_REGIONS) {
    const body = extractRegion(template, name);
    if (body === null) continue; // template dropped the region — leave the install alone
    const next = replaceRegion(text, name, body);
    if (next !== text) synced.push(name);
    text = next;
  }
  for (const [name, body] of preserved) {
    text = replaceRegion(text, name, body);
  }
  return { text, synced, missing: [] };
}
