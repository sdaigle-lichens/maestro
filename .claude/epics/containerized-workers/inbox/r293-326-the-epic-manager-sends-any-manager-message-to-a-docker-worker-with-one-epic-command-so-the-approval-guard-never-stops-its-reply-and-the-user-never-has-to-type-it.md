# Report r293: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

- Task: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md
- Written: 2026-12-17T16:44:50.947Z
- From session: containerized-workers-326

Approval request: commit stop for 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

**Stop:** commit. HEAD before the commit is 0e28f7ea476bdc91e5fbd6d41e801fb8078ecc1e (base 0e28f7ea, task branch task-326, uncommitted work in /Users/samueldaigle/Documents/gits/maestro-task-326).
**Review file:** /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.review.md (the round-1 manager brief, on-track as m076).

## Workflow
@backend (round 2 added `send` to MANAGER_WORD after @test found the REPL route unrefused) → manager review on-track (m076) → @test (49 new tests in 4 files) → @reviewer SUCCESS → @scribe (task-queue, workers-and-landing and maestro-architecture skills).

## Verified, on the uncommitted tree at HEAD 0e28f7ea, after the host refresh
- parity.test.ts: 44/44 passed
- the 4 new 326 test files plus worker-delivery-221, merge-turn-297, manager-blocked-report-304, worker-close-280 and manager-approval-177: 9 files, 208/208 passed
- just typecheck: passed
- Known, not caused by 326: guard-once-321 fails 4/11 in this container on the clean base too (q060); follow-up task 329 (q062).
- Full verification left to the landing (the merge turn's `tested` run, after 329 merges).

## Files to stage (by path, 24)
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/maestro-epic.cjs
- .claude/skills/maestro-architecture/SKILL.md
- .claude/skills/maestro-architecture/sub-concepts/hooks.md
- .claude/skills/task-queue/sub-concepts/epics.md
- .claude/skills/workers-and-landing/SKILL.md
- apps/maestro/src/core/approval-guard.ts
- apps/maestro/src/core/epics.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- apps/maestro/src/core/worker-delivery.ts
- apps/maestro/test/core/manager-blocked-report-304.test.ts
- apps/maestro/test/core/merge-turn-297.test.ts
- apps/maestro/test/core/worker-delivery-221.test.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/maestro-epic.cjs
- plugins/maestro/skills/maestro-manager/SKILL.md
- scribe-output/maestro-architecture.ast.json
- scribe-output/workers-and-landing.ast.json
- apps/maestro/test/core/approval-guard-326.test.ts
- apps/maestro/test/core/manager-send-326.test.ts
- apps/maestro/test/core/manager-send-wording-326.test.ts
- apps/maestro/test/core/send-cli-326.test.ts

Host-run paths among them (the merge needs the user's recorded answer, host-run-change): .claude/maestro.json, .claude/scripts/maestro-epic.cjs, .claude/scripts/lib/maestro-epic.cjs, and .claude/skills/**.

## Proposed commit message
```
feat(epic): manager sends any message to a Docker worker with maestro-epic.cjs send (task 326)

Add a manager-only `maestro-epic.cjs send --task <task> --file <message file>`.
It types one folded `[manager message]` line into the task's recorded Docker
worker pane through the shared worker-delivery code, so the approval guard no
longer refuses a manager's reply.

- Refuses inside a container, on the manager's own pane and on a pane recorded
  for another worker. Every outcome other than delivered prints a reason and
  exits non-zero.
- Approval guard: `send` is added to the manager-only subcommand check only
  (MANAGER_SUBCOMMAND and MANAGER_WORD).
- merge-turn delivers its own line to a Docker worker. The NOT-delivered
  fallback is a one-line `!` hand-off for the user. The maestro-manager skill
  teaches `send`; the launch and resume steps are unchanged.
- Developer skills updated; libs rebuilt and mirrors refreshed; plugin 0.16.102.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Post-mortem
p065 and p066 are recorded in the epic.
