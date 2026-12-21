# 387 — manager review brief (round 1)

## Goal
Host writes, creates, mkdirs and unlinks under an epic or task-scope folder that a Docker worker can write refuse a planted symbolic link or hard link instead of following it (post-mortem p076).

## Deviations
- `plugins/maestro/scripts/lib/maestro-tasks.cjs` (hand-written, not generated): writeStamped and stampExisting now call the shared code in maestro-session.cjs instead of keeping a private copy. If that lib is missing they throw rather than fall back to a write by path.
- Nothing moved out of epics.ts (over 1,500 lines): the lock, inbox, verdict and answer helpers depend on epics.ts types, so moving them out would create an import cycle. The split came out of worktree-footprint.ts instead, into no-follow-fs.ts.
- A project whose `.claude/maestro-tasks` folder, or an epic folder itself, is a symlink is now refused (a behaviour change).

## Decisions
- One shared module, `no-follow-fs.ts`, holds the task-310 descriptor-based acts. It adds exclusive create, rename, unlink and list. worktree-footprint.ts imports and re-exports them; the 310 tests are unchanged.
- Files replaced by a rename (state.json, status.json) replace a planted link rather than refuse it. Nothing is ever written through the link, following task 310's rule.
- A lock folder planted as a symlink counts as held until it goes stale. It is then removed, never followed.
- Each refusal message names the path and says to remove it and run the command again.

## Touches
no-follow-fs.ts (new), worktree-footprint.ts, shared-stamp.ts, merge-turn-files.ts, epics.ts, plugins/maestro/scripts/lib/maestro-tasks.cjs, rebuilt plugin libs, plugin.json 0.16.145 to 0.16.146.

## Inventory (sandboxed or excluded)
Excluded, fixed first: approve and approval-escalate (.verdicts, then state under the lock), finish-worker (state and a .merge-turns tombstone), docker-merge bookkeeping (merge-turn claim and release, the tracker's status.json and stamp). Sandboxed: review-verdict, answer, the inbox writers, ack and every state write (the lock, its owner file and the stamped state.json), and createEpic and openTaskScope folders. The container's own writeTestedFile is out of scope.

## Still not covered
Inbox file reads, state.json reads, stampExisting's read of the file, and the inbox listing that picks the next id still go by path. On macOS (no /proc) the race is narrowed, not closed.

## Sibling impact
The tracker's status.json and stamp writes (merge) go through the guarded helper. The .claude/scripts mirrors are stale until `pnpm refresh:runtime` runs on the host (2 parity tests red until then, expected).

## Questions
None.
