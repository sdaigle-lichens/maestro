// The decisions behind the session IPC handlers (`070`), pulled out of src/main/ipc.ts so they are testable
// without Electron. Framework-free: no Electron, no React. `443` removed the session-log page's delete and
// title handlers; what is left is the set of project roots the app may read sessions from.

import { dedupeProjectRoots } from "./session-log.js";

/** The slice of the main-process project state that decides which roots may be read. */
export interface ProjectRootsState {
  current: { root: string } | null;
  recent: Array<{ root: string }>;
}

/** The open project plus every recent one, deduped by real path. */
export function composeAllowedRoots(state: ProjectRootsState): string[] {
  const roots = state.current
    ? [state.current.root, ...state.recent.map((r) => r.root)]
    : state.recent.map((r) => r.root);
  return dedupeProjectRoots(roots);
}
