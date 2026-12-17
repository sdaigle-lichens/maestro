# Report r289: 328-with-no-zsh-installed-the-approval-guard-reads-a-word-whose-braces-make-as-a-recursive-glob-and-leaves-its-script-unread.md

- Task: 328-with-no-zsh-installed-the-approval-guard-reads-a-word-whose-braces-make-as-a-recursive-glob-and-leaves-its-script-unread.md
- Written: 2026-12-17T16:41:42.357Z
- From session: containerized-workers-328

# Task 328: host refresh request

The plugin changes for task 328 are complete: approval-guard.ts, the rebuilt plugins/maestro/scripts/lib/maestro-epic.cjs, and plugin.json 0.16.103. @reviewer has passed them.

Please have the user run this once on the HOST:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-328 refresh:runtime

Until then the parity test fails on the stale .claude/scripts/lib/maestro-epic.cjs mirror; nothing else is red. Once it has run, I will re-run the parity test and the affected tests, then send the commit request.
