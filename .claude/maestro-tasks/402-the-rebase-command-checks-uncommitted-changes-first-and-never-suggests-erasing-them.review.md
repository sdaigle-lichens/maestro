# 402 — manager review, round 1 (direction brief)

## Goal
`rebase` is safe in a checkout with uncommitted changes: an up-to-date branch changes nothing and exits 0; any uncommitted tracked change other than a never-commit path is refused before git runs or anything steps aside; a failure never suggests `reset --hard` / `switch --force` when the checkout had tracked changes before.

## Deviations
- None from the ticket's order (1 up-to-date, 2 refusal, 3 writability check, 4 never-commit set-aside, 5 restore report).
- A clean checkout keeps the raw `! git -C <checkout> rebase <onto>` as its sandbox `!` line; the task-status `rebase` command is printed only when a never-commit file must step aside (as the ticket asks).

## Decisions
- The tracker and the task's own file are not set aside (decided with the user, per the ticket): they fall under the refusal.
- The refusal's next step: commit the named files on the task branch once the user approves, then run the task-status `rebase` again. Never stash or discard.
- The "before" snapshot now records tracked-file status, so the failure report lists only what differs from before; whether to print a restore command is decided from that pre-set-aside state.

## Touches
- apps/maestro/src/core/rebase-guard.ts (new: rebaseAlreadyContains, uncommittedTrackedPaths, uncommittedRefusal, rawRebaseCommand, restoreCommand; checkRebaseWritable takes the `!` command)
- apps/maestro/src/core/plugin-entries/maestro-session.ts (exports grow only)
- plugins/maestro/scripts/maestro-task-status.cjs (rebaseTask order and restore text)
- plugins/maestro/scripts/lib/maestro-session.cjs (rebuilt), plugin.json 0.16.155 → 0.16.156
- apps/maestro/test/core/rebase-uncommitted-402.test.ts (new)
- Still to come: docs (workers-and-landing, task-queue landing, land-the-task §3) by @scribe; the host's `pnpm refresh:runtime` for the .claude/scripts mirrors.

## Sibling impact
Touches the same plugin version and libs as the parallel hand-back task of this batch: per the ticket, that one merges first, then this branch rebases, rebuilds the libs and takes the next version.

## Questions
None.
