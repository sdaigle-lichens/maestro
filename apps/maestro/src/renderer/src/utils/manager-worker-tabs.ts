// `442`: pure decisions behind the manager page's worker tabs (routes/manager.$key.tsx). No React, no DOM, no IPC.
// The manager's own tab is `MANAGER_TAB` (null); a worker tab is its worker's name, the id main gives
// (`ManagerWorkerTab.name`). A worker tab offers no pick or approval;
// `454`: its reply box and (`459`) its permission prompt card live in `worker-chat.tsx`.

import type { ManagerWorkerState, ManagerWorkerTab } from "../../../shared/ipc";

/** The open tab: `null` is the manager's own tab, else a worker's name. */
export type OpenTab = string | null;

export const MANAGER_TAB: OpenTab = null;

/** A worker's state as the tab says it. "not running" when its pane is gone (`not-running`). */
export function workerStateLabel(state: ManagerWorkerState): string {
  switch (state) {
    case "working":
      return "working";
    case "waiting":
      return "waiting";
    case "blocked":
      return "blocked";
    case "not-running":
      return "not running";
  }
}

/** The tab's task part: `#<number> <title>`, the title alone with no number, the worker's name with neither. */
export function workerTabTitle(tab: Pick<ManagerWorkerTab, "name" | "number" | "title">): string {
  const title = tab.title.trim();
  if (tab.number) return title ? `#${tab.number} ${title}` : `#${tab.number}`;
  return title || tab.name;
}

/** The tab's full text (its hover title and accessible name): task part, then the state. */
export function workerTabLabel(tab: ManagerWorkerTab): string {
  return `${workerTabTitle(tab)} · ${workerStateLabel(tab.state)}`;
}

/** The one line shown on the manager's tab after the open worker's tab went. */
export function workerFinishedNotice(
  tab: Pick<ManagerWorkerTab, "name" | "number" | "title"> | null,
  name: string
): string {
  const what = tab ? workerTabTitle(tab) : name;
  return `The worker for ${what} finished, so its tab closed: back to the manager.`;
}

/**
 * The open tab after a new worker list: a worker tab whose worker is no longer listed (finished) goes back to the
 * manager's tab, with `finished` naming the worker that went so the page can say why. Else unchanged.
 */
export function openTabAfterWorkers(
  open: OpenTab,
  workers: ManagerWorkerTab[]
): { open: OpenTab; finished: string | null } {
  if (open === MANAGER_TAB) return { open, finished: null };
  return workers.some((w) => w.name === open) ? { open, finished: null } : { open: MANAGER_TAB, finished: open };
}

/** Whether a worker activity push names the open worker tab of this page's manager (its conversation is re-read). */
export function activityNamesOpenTab(
  activity: { key: string; worker: string }[],
  managerKey: string,
  open: OpenTab
): boolean {
  return open !== MANAGER_TAB && activity.some((a) => a.key === managerKey && a.worker === open);
}

/** Whether a worker activity push concerns this page's manager at all (its worker list is re-read). */
export function activityNamesManager(activity: { key: string }[], managerKey: string): boolean {
  return activity.some((a) => a.key === managerKey);
}

/** The tab next to `current` for Left/Right/Home/End in the tab list (wraps), or `undefined` for any other key. */
export function tabForKey(tabs: OpenTab[], current: OpenTab, key: string): OpenTab | undefined {
  const i = Math.max(0, tabs.indexOf(current));
  if (tabs.length === 0) return undefined;
  switch (key) {
    case "ArrowRight":
      return tabs[(i + 1) % tabs.length];
    case "ArrowLeft":
      return tabs[(i - 1 + tabs.length) % tabs.length];
    case "Home":
      return tabs[0];
    case "End":
      return tabs[tabs.length - 1];
    default:
      return undefined;
  }
}

/** The label above a line the manager typed into the worker's pane: it is the manager's, never the person's. */
export const MANAGER_MESSAGE_LABEL = "From the manager";

/** `442`: the label of a message a worker read mid-turn whose author is not proven (never shown as the user's). */
export const UNATTRIBUTED_MESSAGE_LABEL = "Message, sender not confirmed";

/** `442` (q006): the label of the prompt the launcher started a worker with (never shown as the user's). */
export const LAUNCH_PROMPT_LABEL = "Launch prompt";
