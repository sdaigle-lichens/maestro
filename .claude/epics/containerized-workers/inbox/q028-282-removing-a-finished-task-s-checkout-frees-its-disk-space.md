# Question q028: 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md

- Task: 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md
- Question file: .claude/maestro-tasks/notes/282-q-refresh-runtime.md
- Written: 2026-12-10T20:45:15.397Z
- From session: containerized-workers-282

# Question: host refresh:runtime for task 282

The plugin changes for 282 are complete (docs by @scribe come later and touch no mirrored file). Three tests are red only because the .claude/scripts mirrors are stale, and @test must verify a full green suite.

Please have the user run on the host, exactly:

`! pnpm --dir /home/superadmin/gits/maestro-task-282 refresh:runtime`

I will wait until it is said to have run, then re-run parity.test.ts and the full suite, and only then continue to @test.

Note: the plugin version is bumped to 0.16.50 on this branch; the manager's evidence for point 4 (third .git/config.lock, 15:30:56) is kept for the done report.
