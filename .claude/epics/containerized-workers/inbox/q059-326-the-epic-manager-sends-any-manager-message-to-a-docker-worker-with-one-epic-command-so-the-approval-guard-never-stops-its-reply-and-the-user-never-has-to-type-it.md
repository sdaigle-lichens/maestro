# Question q059: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

- Task: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md
- Question file: .claude/maestro-tasks/notes/326-question-guard-once-321-followup.md
- Written: 2026-12-17T16:19:37.108Z
- From session: containerized-workers-326

# Task 326: proposed follow-up task for guard-once-321 in the Docker worker

**The user asked me to propose this follow-up task to you.**

**Proposed ticket:** apps/maestro/test/core/guard-once-321.test.ts passes inside a Docker worker as it does on the host.

**Why:**
- 4 of its tests fail inside the worker container. On the host at main 0e28f7ea, 11 of 11 pass (your run, q058).
- The failures are older than 326: they fail the same way with the base commit's lib swapped in.
- The tests check approval-record writes. @test found that running the same case by hand denies correctly, so the difference is in the test's setup inside the container (environment, HOME, or how the session or approvals are pinned), not in the guard.
- This sits in the same area as 322 ("full suite green inside a Docker worker"), which did not catch it.

**Why it matters for 326:** a Docker worker's merge turn runs the full suite inside the container (`maestro-task-status.cjs tested --base <sha>`). That run will be red on guard-once-321, and a red suite blocks the merge. 326 can land only if one of these happens:
- (a) the follow-up lands first, and 326 then gets main in its merge turn; or
- (b) you have 326's full verification run on the host instead.

**What I need decided:**
1. Do you create the follow-up task (with /to-maestro-tasks, in this epic)?
2. Should 326 wait for it (a), or land with a host run (b)?

326 stays paused until you send another message.
