// Adopting a task's existing worktree (`188`) — the pure, `fs`/`path`-only half.
//
// A containerized worker that was stopped and started again as a NEW session (it cannot resume its old
// conversation) finds the task's worktree and branch already there: `worktree` used to refuse, because
// the pointer that binds a session to a worktree is keyed on the old session id. It may take the
// worktree over when it is a registered git worktree of the task's branch and no live session holds it.
// "Holds" means: a live session whose worktree pointer names the path, or a live session that claims
// the task. A held worktree is never adopted. Creating nothing and running no git here: the caller
// reads `git worktree list` and passes the answer in.

import fs from "node:fs";
import path from "node:path";

import { claimPathFor } from "./claims.js";
import { SESSION_WORKTREE_NAME } from "./session-paths.js";

export interface WorktreeHolder {
  sessionId: string;
  /** Why this session counts as holding the worktree. */
  via: "pointer" | "claim";
  live: boolean;
}

export type AdoptionVerdict =
  | { adopt: true; replaces: string[] }
  | { adopt: false; reason: "not-registered" }
  | { adopt: false; reason: "held"; heldBy: string[] };

/**
 * The sessions other than `ownSessionId` that point at `wtPath` (a `worktree.json` in the main checkout's
 * session directories) or claim `filename` (a claim file). `isLive` is the one liveness rule
 * (`isSessionLive`); this only lists, so a dead holder is reported with `live: false`.
 */
export function worktreeHolders(
  claudeDir: string,
  wtPath: string,
  filename: string,
  ownSessionId: string,
  isLive: (sessionId: string) => boolean
): WorktreeHolder[] {
  const holders = new Map<string, WorktreeHolder>();
  const want = path.resolve(wtPath);
  const sessionsRoot = path.join(claudeDir, "maestro_sessions");
  let ids: string[] = [];
  try {
    ids = fs.readdirSync(sessionsRoot);
  } catch {
    // no sessions yet
  }
  for (const id of ids) {
    if (id === ownSessionId) continue;
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(path.join(sessionsRoot, id, SESSION_WORKTREE_NAME), "utf8"));
      const p = (raw as { path?: unknown } | null)?.path;
      if (typeof p === "string" && path.resolve(p) === want)
        holders.set(id, { sessionId: id, via: "pointer", live: isLive(id) });
    } catch {
      // no pointer in this session's directory
    }
  }
  try {
    const claim: unknown = JSON.parse(
      fs.readFileSync(claimPathFor(path.join(claudeDir, "maestro-tasks"), filename), "utf8")
    );
    const id = (claim as { session_id?: unknown } | null)?.session_id;
    if (typeof id === "string" && id !== ownSessionId && !holders.has(id))
      holders.set(id, { sessionId: id, via: "claim", live: isLive(id) });
  } catch {
    // no claim on this task
  }
  return [...holders.values()];
}

/**
 * May the new session take the existing worktree? Only a registered worktree of the task's branch
 * (`registered`: git lists `wtPath` on that branch), and only when no holder is live.
 */
export function adoptionVerdict(input: { registered: boolean; holders: readonly WorktreeHolder[] }): AdoptionVerdict {
  if (!input.registered) return { adopt: false, reason: "not-registered" };
  const live = input.holders.filter((h) => h.live);
  if (live.length) return { adopt: false, reason: "held", heldBy: live.map((h) => h.sessionId) };
  return { adopt: true, replaces: input.holders.map((h) => h.sessionId) };
}
