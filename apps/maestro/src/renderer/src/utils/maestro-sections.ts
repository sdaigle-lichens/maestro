// The `/maestro` page's sidebar sections: which exist, which show, and which one is open. Pure, so the
// route only draws the result. The open section lives in the route's search (`?section=workers`).

import type { InstallStatus } from "../../../shared/ipc";

export const MAESTRO_SECTIONS = [
  { id: "runtime", label: "Runtime" },
  { id: "project-tags", label: "Project tags" },
  { id: "skills", label: "Skills" },
  { id: "managers", label: "Managers" },
  { id: "workers", label: "Workers" },
  { id: "remove", label: "Remove" },
] as const;

type SectionEntry = (typeof MAESTRO_SECTIONS)[number];
export type MaestroSection = SectionEntry["id"];

/** What every section module takes. `status` is null until it is read; no setting shows before that. */
export interface MaestroSectionProps {
  status: InstallStatus | null;
  viewedRoot: string | null;
}

/** What the page is running now. One at a time: installing and removing disable each other's buttons. */
export type MaestroPhase = "idle" | "installing" | "uninstalling" | "purging";

/** The route's search: an unknown or absent section is left out, which opens the default one. */
export function parseMaestroSearch(search: Record<string, unknown>): { section?: MaestroSection } {
  const found = MAESTRO_SECTIONS.find((s) => s.id === search.section);
  return found ? { section: found.id } : {};
}

/** Before Maestro is installed there is nothing to set, so only Runtime and Remove show. */
export function visibleSections(installed: boolean): readonly SectionEntry[] {
  return installed ? MAESTRO_SECTIONS : MAESTRO_SECTIONS.filter((s) => s.id === "runtime" || s.id === "remove");
}

/** The section to show: the asked one when it is visible, else Runtime. The route's search is never rewritten. */
export function openSection(asked: MaestroSection | undefined, installed: boolean): MaestroSection {
  return visibleSections(installed).find((s) => s.id === asked)?.id ?? "runtime";
}
