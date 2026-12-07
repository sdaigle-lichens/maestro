# Question q007: 263-the-maestro-page-has-a-real-prune-button-beside-the-dry-run-that-also-clears-docker-s-build-cache-and-shows-the-space-freed-and-the-space-left.md

- Task: 263-the-maestro-page-has-a-real-prune-button-beside-the-dry-run-that-also-clears-docker-s-build-cache-and-shows-the-space-freed-and-the-space-left.md
- Question file: /tmp/claude-501/q263-refresh.md
- Written: 2026-12-07T21:45:43.840Z
- From session: containerized-workers-263

# Host action needed for task 263: refresh:runtime

The plugin changes for 263 are complete (launcher prune --build-cache/--json, regenerated lib, plugin.json 0.16.36 -> 0.16.37). The tracked mirrors under .claude/scripts are stale, so parity.test.ts fails on exactly 2 assertions (maestro-worker-runtime.cjs and its lib). Nothing else is red (6192 of 6200 passed, lint/check/typecheck clean).

Please have the user run on the HOST:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-263 refresh:runtime

Tell me when it has run. I will then re-run the parity test and full verification, and only then send the commit approval request with the green result.
