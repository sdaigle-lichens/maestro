# Question q055: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md

- Task: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md
- Question file: /tmp/claude-501/q327-refresh.md
- Written: 2026-12-17T15:17:32.975Z
- From session: containerized-workers-327

# Task 327: host refresh:runtime needed (once)

The plugin change is complete and reviewed: the launch-record allowRead entry, the uninstall removal, the refusal message, the rebuilt plugins/maestro/scripts/lib/maestro-epic.cjs, plugin.json 0.16.100, and the developer skills.

This container cannot write the .claude/scripts mirrors. Please have the user run this exactly once, on the host:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-327 refresh:runtime

What I need: a reply once it has run, with its output if it failed. I will then re-run the parity test (2 tests fail now, only on the stale .claude/scripts/lib/maestro-epic.cjs mirror) and the affected tests, and then send the commit request.
