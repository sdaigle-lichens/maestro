# Report r009: 251-the-manager-starts-ready-tasks-on-its-own-up-to-a-configurable-number-of-parallel-workers.md

- Task: 251-the-manager-starts-ready-tasks-on-its-own-up-to-a-configurable-number-of-parallel-workers.md
- Written: 2026-12-06T14:13:36.405Z
- From session: manager-worker-messaging-251

Approval request: commit stop for 251-the-manager-starts-ready-tasks-on-its-own-up-to-a-configurable-number-of-parallel-workers.md

Commit: bd134574ccdf6588ea652030b747f2f2f1cf872b (HEAD of task-251 before the commit; the work is uncommitted on top of it, in /Users/samueldaigle/Documents/gits/maestro-task-251).
Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/251-the-manager-starts-ready-tasks-on-its-own-up-to-a-configurable-number-of-parallel-workers.review.md (direction brief, m004 on-track).

Verified: @test ran `just verify` green on this tree (300 files, 5949 passed, 14 expected fail, 6 skipped) and the parity test 44/44; @reviewer passed all four acceptance criteria.

Proposed commit message:
feat(manager): auto_spawn_workers and max_parallel_workers settings, ready cap from config (task 251)

Staging by path: the task's source, tests, generated libs and mirrors, concept-skill edits and scribe-output. NOT staged: plugins/maestro/skills/to-maestro-tasks/SKILL.md (a one-line wording change none of this task's agents made; not part of 251).

Version: plugin.json is 0.16.22 now; 248 lands first and also takes 0.16.22, so I will rebase and take 0.16.23 at the rebase step. In a container I skip the rebase; tell me if you want the bump to 0.16.23 now, or leave it to the host merge.
