# Question q031: 368-the-pure-worker-image-and-compose-services-code-moves-out-of-worker-runtime-ts-into-named-modules-and-a-note-ranks-other-large-files-worth-splitting-and-proposes-a-file-size-rule.md

- Task: 368-the-pure-worker-image-and-compose-services-code-moves-out-of-worker-runtime-ts-into-named-modules-and-a-note-ranks-other-large-files-worth-splitting-and-proposes-a-file-size-rule.md
- Question file: .claude/maestro-tasks/notes/368-refresh-request.md
- Written: 2026-12-19T15:18:22.669Z
- From session: token-saving-368

# Task 368: host refresh request

The plugin changes for task 368 are complete: the libs are rebuilt and plugin.json is bumped. The container cannot write `.claude/scripts`, so please run this on the host, or relay it to the user:

    pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-368 refresh:runtime

Until it runs, the parity test fails on the stale mirrors `.claude/scripts/lib/maestro-epic.cjs` and `.claude/scripts/lib/maestro-worker-runtime.cjs`. Once it has run, I'll re-run the parity test and the affected tests, then send the commit request.

If this isn't answered, I'll wait: the commit stop needs it first.
