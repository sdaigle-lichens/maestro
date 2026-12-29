# Question q002: 427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md

- Task: 427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md
- Question file: /Users/samuel-d/Documents/gits/maestro-task-427/.claude/maestro-tasks/notes/427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.question-refresh.md
- Written: 2026-12-28T23:59:19.616Z
- From session: task-427

# Task 427: please run the runtime refresh on the host before the commit stop

The plugin changes are done: `plugins/maestro/scripts/maestro-approval-guard.js`, the rebuilt `scripts/lib` and `plugin.json` 0.16.178. The container's `.claude/scripts` are read-only, so `parity.test.ts` fails 2 tests on the stale copies there.

Please run on the host, exactly as written:

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-427 refresh:runtime

Not the plain `pnpm refresh:runtime`, which would refresh the main checkout. It writes only the worktree's `.claude/scripts` copies.

After it runs I re-run `parity.test.ts` and the affected tests here, then request the commit approval.
If nobody runs it, I wait; I don't commit while parity is red.
