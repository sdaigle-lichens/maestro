# Report r016: 250-a-worker-under-manager-approval-asks-its-manager-its-clarifying-questions-instead-of-the-user.md

- Task: 250-a-worker-under-manager-approval-asks-its-manager-its-clarifying-questions-instead-of-the-user.md
- Written: 2026-12-06T22:02:18.139Z
- From session: manager-worker-messaging-250

Approval request: commit stop for task 250-a-worker-under-manager-approval-asks-its-manager-its-clarifying-questions-instead-of-the-user.md
Commit (current HEAD of /Users/samueldaigle/Documents/gits/maestro-task-250, before committing): 23841449378791193f27bc0ca1ffeac5cf643b35
Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/250-a-worker-under-manager-approval-asks-its-manager-its-clarifying-questions-instead-of-the-user.review.md

Proposed commit message (staged by path: the task's own files only, incl. new tests, worker-question-gate.ts, the gate hook, dev skills, scribe-output ASTs; plugin.json at 0.16.26 per the manager's version note):
  feat(manager): covered workers ask the manager their questions, AskUserQuestion gate (task 250)

State: @backend, manager review (m005 on-track), @test (37 new tests pass), @reviewer (success), @scribe done. Full apps/maestro suite: 6016 tests, 5 failing, ALL mirror/STEPS staleness only (parity.test.ts x3, orchestrator-template-commands.test.ts, refresh-runtime-script.test.ts); they clear after the host runs pnpm refresh:runtime. So the full suite is NOT yet green on this commit; the commit stop is for the work as committed, and verification runs after the host refresh. Not a push, not outward-facing.
