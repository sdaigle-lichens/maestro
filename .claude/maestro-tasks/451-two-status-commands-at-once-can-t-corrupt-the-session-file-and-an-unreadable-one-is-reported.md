# Two status commands at once can't corrupt the session file and an unreadable one is reported

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Code, tests, rebuilt plugin libs and a plugin version bump (patch).

Why: in task 443 the orchestrator ran two task-status commands in parallel. Every writer of a session's state file writes the same fixed temporary name and then renames it, so the two writes mixed: one command failed on the rename and the file was left with trailing bytes. The next command could not parse it, silently read it as an empty session, and printed 'no active task' and 'manager_approval not recorded'. It was recorded. The worker believed it and asked the user in its own pane for something that should have gone to the epic manager.

(1) One shared, safe way to change the session state file. Today the same write exists in several copies (the core session helper, the task-status script including its worktree-block and copied-state writes, the set-session-workflow script, the session-end rewrite, the meeting and owner-run writes), used by the CLIs and by the hooks. Make it one core helper used by all of them: a temporary name unique to the write, and a read-change-write done under a short lock next to the file, re-reading the file inside the lock. Inside the lock a writer applies only its own change to the fresh state, reusing mergeSettledWrite where the state was computed earlier; handoff-issues removes only the issues it printed, never one a hook added since. The lock is held only for the read-change-write, never across git, a log scan or a prompt. A lock left by a dead process is broken after a short time; the wait is bounded and well below the hooks' timeouts. The epic state already has a lock of this kind (withLock in epics.ts): reuse its logic where that is cheap. The helper never recreates a deleted session folder (a late write after the app's sweep must still fail there; meeting-mode's writeAtomic creates it today). It keeps the no-follow (never follow a link) reads and writes of session-end's dropRunId and task-status's recordWorktreeBlock. The lock is excluded when the session folder is copied into a worktree and the original cleared (bindSessionToWorktree), and a write racing that move is safe.

(2) An unreadable file is never taken for an empty session. A missing file stays what it is today: a blank session. A file that is there but does not parse is different. Every command that reads the session file, done and maestro-set-session-workflow.cjs included, stops with a non-zero exit, names the file, says it is unreadable and that nothing recorded in it (active task, plan, launch settings) can be trusted until it is repaired, and writes nothing; done marks nothing, and its unfinished-steps and pending-interim checks are not treated as passed. A hook keeps failing open (it never blocks a tool call or a prompt for this) but never writes over the file (the human-review gate already answers 'cannot tell': keep that). No automatic repair.

## Acceptance criteria

- [ ] A test starts several real task-status commands that write the same session at once, many times: every command succeeds, the file always parses, and no change made by any of them is lost
- [ ] A test runs a hook write and a command write at the same time on one session: both changes are kept; and a test where a hook adds a handoff issue between the read and the clear of handoff-issues keeps that issue
- [ ] No writer of the session state file uses a fixed temporary name or its own copy of the write; a test or a search quoted in the done report shows it
- [ ] A lock left by a dead process does not block a later write for longer than the documented bound; a write into a deleted session folder fails without bringing the folder back; a write racing the move of the session folder into a worktree is not lost and the lock is not copied; the no-follow behaviour of the two writers is kept; each has a test
- [ ] With a session file that does not parse, every command that reads the session (stop, next, plan, plan-show, plan-step, handoff-issues, done, set-session-workflow) exits non-zero with a message naming the file, never prints 'no active task', 'not recorded' or 'none recorded', and leaves the file byte-identical; done marks nothing; a missing file behaves as today
- [ ] With a session file that does not parse, each hook that writes it exits as it does today, blocks nothing and leaves the file byte-identical
- [ ] The full verification passes at the landing (parity needs one host refresh first)

## Touched surfaces

- apps/maestro/src/core/session-runtime.ts, session-name.ts, session-end.ts, meeting-mode.ts, next-action.ts (mergeSettledWrite); epics.ts only if its lock moves to a shared module
- new shared helper: the session-state update, owned by this task
- plugins/maestro/scripts/maestro-task-status.cjs (session reads and writes; guarded: cold review), maestro-set-session-workflow.cjs, maestro-team-meeting.cjs, maestro-subagent-log.js, maestro-inject-agent-context.js, maestro-next-action.js, maestro-handback-gate.js, maestro-resume-target.cjs
- .claude/skills/maestro-architecture (session state)
- generated: plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with 447 (shared: epics.ts only if the lock moves, generated libs): whichever lands second merges the first and rebuilds the generated files

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q008 (2026-12-30T22:56:52.102Z)

Question:

> # 451: host refresh needed before the commit stop
>
> Blocked: land-the-task step 5. Plugin changes are complete and reviewed. The .claude/scripts mirrors in the worktree are stale, so parity.test.ts 066/087 fail. A containerized worker must never run pnpm refresh:runtime.
>
> Ask: please have the user run this on the HOST, then reply that it ran:
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-451 refresh:runtime
>
> (Not plain `pnpm refresh:runtime`: that would refresh the main checkout.)
>
> After it: I rerun parity.test.ts and just affected-tests in the worktree, then request the commit approval for branch task-451.
> If unanswered: I wait; no commit request until parity is green.

Answer:

> Done: the user ran `pnpm --dir <your worktree> refresh:runtime` on the host. I compared every .claude/scripts/maestro-* mirror with its plugin source: no difference.
> - It also changed .claude/maestro.json (runtimeVersion) and .claude/agent-forks.json (pluginVersion, twice), only 0.16.188 -> 0.16.189. Include both in the commit and name them in the commit request.
> - The host ran `pnpm install --frozen-lockfile` in your worktree first: node_modules there is git-ignored, never commit it.
> - Now rerun parity.test.ts and just affected-tests, then request the commit approval.
> - 450 holds the merge turn: wait for yours after the commit.
