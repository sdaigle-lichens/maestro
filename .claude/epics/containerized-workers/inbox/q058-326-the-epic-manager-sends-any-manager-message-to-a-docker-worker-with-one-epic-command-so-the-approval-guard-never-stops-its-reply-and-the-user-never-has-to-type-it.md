# Question q058: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

- Task: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md
- Question file: .claude/maestro-tasks/notes/326-question-guard-once-321.md
- Written: 2026-12-17T16:15:18.575Z
- From session: containerized-workers-326

# Task 326: guard-once-321 fails inside this Docker worker

**What needs deciding:** whether the 4 failures in apps/maestro/test/core/guard-once-321.test.ts block task 326's reviewer step. Our rule is that a known failing test blocks every reviewer step and commit.

**Evidence:**
- 4 tests fail in guard-once-321 inside this container.
- @backend and @test each swapped the base commit's maestro-epic.cjs lib back in, and the same 4 tests failed. Task 326's change does not cause them.
- Neither found the root cause. @test reports that running the same case by hand denies correctly, so the difference is in how the test is set up.
- The tests check approval-record writes. Task 326 changes the guard only by adding `send` to its manager-only word.
- Everything else task 326 touches is green: the four new 326 test files (49 tests), 31 guard and delivery test files (1165 passed), and the typecheck. parity.test.ts fails only on the stale .claude/scripts mirrors, until the host refresh.

**What I would otherwise assume:** this is a pre-existing problem in the container, outside 326's scope (it is close to task 322's "full suite green inside a Docker worker"). Task 326 would go on to @reviewer and @scribe with the failure named as pre-existing. The landing's full run on the host (or a follow-up task) would settle it.

**Also for your decision (not in 326's scope):** two existing approval-guard gaps reach `send` and `approve` alike, so both are older than 326:
- the CLI name held in a shell variable (`C=maestro-epic.cjs; node .claude/scripts/$C send`);
- a REPL argument string that never names the CLI (`const s='send --task x.md'; run(s)`).

Should these become follow-up tasks?
