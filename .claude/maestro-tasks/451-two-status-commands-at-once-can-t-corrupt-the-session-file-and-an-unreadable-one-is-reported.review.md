# 451 manager review, round 1 (direction brief)

## Goal
One safe, shared way to change session.json (unique temp file, short lock with a re-read inside it, dead-lock break, bounded wait). An unreadable file is never taken for an empty session: commands exit 1 and write nothing; hooks fail open and never overwrite it.

## Deviations
- epics.ts withLock moved to a new shared `dir-lock.ts`, so the epic "busy" message text changed.
- `release` and `tested` with no argument also stop on an unreadable file, beyond the 8 commands listed.
- `recordActiveTask` still creates the session folder, as before.
- maestro-task-status.cjs (~5,500 lines) is not split: it is guarded and a move would hide the concurrency change. epics.ts is still ~3,900 lines.

## Decisions
- New `apps/maestro/src/core/session-state.ts` (update helper) and `dir-lock.ts` (lock). All 14 listed writers use it.
- When a hook meets an unreadable file or a busy lock, `ensureSessionRunId` returns a run id it does not save (fail open).
- bindSessionToWorktree holds the lock for the whole folder copy. A copy slower than the 3 s break time could have its lock broken.
- Fixed temp names remain only in files that don't write session state (maestro.json writers, six core files that use pid-only temp names). Out of scope.
- Plugin 0.16.189; libs rebuilt; architecture skill and guarded-files list updated.

## Touches
core: session-state.ts (new), dir-lock.ts (new), session-runtime.ts, session-name.ts, session-end.ts, meeting-mode.ts, next-action.ts, epics.ts. plugin: maestro-task-status.cjs, set-session-workflow, team-meeting, subagent-log, inject-agent-context, next-action, handback-gate, resume-target; generated libs; plugin.json.

## Sibling impact
447: likely conflict in epics.ts (lock moved) and the generated libs. Whichever lands second merges and rebuilds.

## Questions
1. Is moving the lock out of epics.ts, and the epic "busy" text change, OK given 447?
2. Is the 3 s dead-lock break OK while bindSessionToWorktree holds the lock across a folder copy, or should the copy run outside the lock?
3. Are fixed temp names in non-session writers OK as follow-up tasks?

Status: 2 existing tests still expect a corrupt file to be overwritten (to be updated in the test step). `pnpm refresh:runtime` must be run on the host.
