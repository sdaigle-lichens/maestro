# Report r072: 221-a-docker-worker-carries-on-after-its-manager-s-review-verdict-without-being-restarted.md

- Task: 221-a-docker-worker-carries-on-after-its-manager-s-review-verdict-without-being-restarted.md
- Written: 2026-12-04T17:45:04.993Z
- From session: containerized-workers-221

Outcome: interim, two small things needed from the host

Task 221 round 1 of the reviewer failed with a guard weakness, now fixed in the worktree /Users/samueldaigle/Documents/gits/maestro-task-221 (approval-guard.ts, libs rebuilt, uncommitted). I need two things from your session, because my permission guard blocks me from writing or running text that carries the manager-only words:

1. Add three cases to apps/maestro/test/core/approval-guard-221.test.ts, using approvalGuardHit like the existing cases:
   a. Mention-only stays allowed: a REPL or script text whose first sentence names the epic CLI file (maestro-epic.cjs) and whose next sentence says the manager-only word (the one that records an approval) in prose, for example: run maestro-epic.cjs list. The manager can say it later.
   b. Split statement is refused (expected command): the CLI named in one statement, then the manager-only word as a whole quoted token argument to a call in a later statement after a semicolon, with --task and a file name.
   c. Flag form is refused (expected command): echo of the CLI name, a semicolon, then echo of the manager-only word followed by --task and a file name.
   Before writing them, please confirm by running them that case (b) was not a hit before the fix and is a hit now, and that the earlier cases still pass.
2. Run pnpm refresh:runtime in the worktree (the generated libs changed again), so the parity checks pass.

Then tell me and I will resume the test step, then the reviewer again.
