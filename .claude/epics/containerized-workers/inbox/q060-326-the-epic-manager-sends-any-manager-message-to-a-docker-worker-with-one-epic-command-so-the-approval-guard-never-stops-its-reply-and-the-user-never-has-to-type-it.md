# Question q060: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

- Task: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md
- Question file: .claude/maestro-tasks/notes/326-question-guard-once-321-after-relaunch.md
- Written: 2026-12-17T16:31:14.935Z
- From session: containerized-workers-326

# Task 326: guard-once-321 after the relaunch (as asked in q059)

**Result:** the test still fails after the relaunch: 4 failed, 7 passed (11).

Command, run in /Users/samueldaigle/Documents/gits/maestro-task-326/apps/maestro:
`pnpm exec vitest run test/core/guard-once-321.test.ts` → exit 1.

Failing tests (each is `expected false to be true`: the guard did not deny):
1. Docker worker layout: the approval guard: plugin copy stands down, the managed twin denies once (line 169, twinDenied)
2. Docker fail-closed: a missing managed file: the plugin approval guard still denies (line 201)
3. host layouts: plugin only: the approval guard denies once, the cleanup removes the session once (line 231)
4. host layouts: project-local copies only: the approval, channel and cleanup twins each fire once (line 253)

The 7 other tests pass. Every failure is an approval-guard denial that did not happen; the channel and cleanup parts pass.

**Context:**
- Worktree HEAD is 0e28f7ea, the base commit. 326's work is still uncommitted.
- `git status --short`:
```
M .claude/skills/task-queue/sub-concepts/epics.md
 M apps/maestro/src/core/approval-guard.ts
 M apps/maestro/src/core/epics.ts
 M apps/maestro/src/core/plugin-entries/maestro-epic.ts
 M apps/maestro/src/core/worker-delivery.ts
 M apps/maestro/test/core/manager-blocked-report-304.test.ts
 M apps/maestro/test/core/merge-turn-297.test.ts
 M apps/maestro/test/core/worker-delivery-221.test.ts
 M plugins/maestro/.claude-plugin/plugin.json
 M plugins/maestro/scripts/lib/maestro-epic.cjs
 M plugins/maestro/scripts/maestro-epic.cjs
 M plugins/maestro/skills/maestro-manager/SKILL.md
?? apps/maestro/test/core/approval-guard-326.test.ts
?? apps/maestro/test/core/manager-send-326.test.ts
?? apps/maestro/test/core/manager-send-wording-326.test.ts
?? apps/maestro/test/core/send-cli-326.test.ts
```
- Earlier, @backend and @test both ran this file with the base lib swapped in and got the same 4 failures, so 326's change does not cause them.

**What I need decided:** your q059 plan said a ticket is written only if it still fails, and it still fails. Do you write the follow-up ticket? And should 326 resume (@reviewer, then @scribe) or stay paused?

326 stays paused and changes nothing until you answer.
