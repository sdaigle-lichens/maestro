// `448`: the managers rail's blocked-worker badge. A manager's ongoing workers (recorded for it, no `finished_at`)
// whose recorded pane passes the worker tabs' live-pane check (`checkWorkerLivePane`, no session needed), with herdr's
// state of that pane, from the pane list the rail's poll already read.
//
// Kept out of managers.ts on purpose: worker-conversation.ts imports managers.ts, so managers.ts calling it would be a
// cycle. main injects `liveWorkersOf` into `snapshotManagers` (`SnapshotOptions.workersOf`). worker-conversation.ts
// is guarded (`guard-design`): it is called here, never edited.
//
// Known limit: an approval menu open in a worker may read as idle in herdr (recorded for managers, `445`), so that
// worker reads `waiting` and does not count as blocked.

import type { ManagerLiveWorker } from "./contracts.js";
import type { HerdrPane } from "./herdr-client.js";
import { resolveManagerTarget } from "./manager-page.js";
import { stateOf } from "./managers.js";
import { checkWorkerLivePane, ongoingWorkers } from "./worker-conversation.js";

/**
 * The ongoing workers of the manager `key` names whose pane herdr shows and the live-pane check accepts (not the
 * manager's own pane, not shared with another unfinished worker, in the same main checkout), each with its state.
 * An unknown key has none. Reads only; never throws.
 */
export function liveWorkersOf(key: string, panes: HerdrPane[]): ManagerLiveWorker[] {
  try {
    const manager = resolveManagerTarget(key, panes);
    if (!manager) return [];
    return ongoingWorkers(manager, panes).flatMap((ongoing) => {
      const check = checkWorkerLivePane({ kind: "worker", manager, ongoing }, panes, false);
      return check.ok ? [{ name: ongoing.worker.name, state: stateOf(check.pane.agentStatus) }] : [];
    });
  } catch {
    return [];
  }
}
