import type { EpicOverview, MaestroTask } from "../../../shared/ipc";

export type { EpicOverview };

export function getEpics(): Promise<EpicOverview[]> {
  return window.maestro.epics.list();
}

/**
 * What starts an epic's manager: with channels on, a terminal command carrying the channel flag;
 * otherwise the slash command, pasted into a Claude Code session.
 */
export function managerCommandFor(epic: Pick<EpicOverview, "slug" | "channelCommand">): string {
  return epic.channelCommand ?? `/maestro:maestro-manager ${epic.slug}`;
}

export function tasksOfEpic(tasks: MaestroTask[], slug: string): MaestroTask[] {
  return tasks.filter((t) => t.epic === slug);
}

export function countByStatus(tasks: MaestroTask[]): Record<MaestroTask["status"], number> {
  const counts = { done: 0, ready: 0, blocked: 0 };
  for (const t of tasks) counts[t.status]++;
  return counts;
}

/** An epic slug, or one of the two values below. `@` is not allowed in a slug, so they never collide. */
export type EpicFilter = string;
export const ALL_EPICS = "@all";
export const NO_EPIC = "@none";

export type StatusFilter = "open" | "closed";
export const isOpen = (t: MaestroTask) => t.status !== "done";

/**
 * Every epic the filter can name: the project's epics, plus any a task still names after its epic's
 * folder was removed, so those tasks stay reachable by filter.
 */
export function epicFilterSlugs(epics: EpicOverview[], tasks: MaestroTask[]): string[] {
  return [...new Set([...epics.map((e) => e.slug), ...tasks.flatMap((t) => (t.epic ? [t.epic] : []))])].sort();
}

export function filterByEpic(tasks: MaestroTask[], filter: EpicFilter): MaestroTask[] {
  if (filter === ALL_EPICS) return tasks;
  if (filter === NO_EPIC) return tasks.filter((t) => !t.epic);
  return tasksOfEpic(tasks, filter);
}

export function filterByStatus(tasks: MaestroTask[], filter: StatusFilter): MaestroTask[] {
  return tasks.filter((t) => isOpen(t) === (filter === "open"));
}
