# Question q053: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md

- Task: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md
- Question file: /tmp/claude-1000/q386-older-host.md
- Written: 2026-12-21T19:18:45.153Z
- From session: token-saving-386

approval-check for the commit stop of 386 at 2f4a5ddf0841c875062ce2dbfc710c5bbf85a9a3 prints:

NOT APPROVED (older-host): the host wrote this stop's record with a Maestro plugin older than 386 (no numbered record file), and this container cannot trust that file's content.

This is 386's own fail-closed path: the host refresh put the 0.16.144 scripts in this worktree, but the manager still writes records with the older plugin. Please: update the host's Maestro plugin to 0.16.144 (/plugin, then /reload-plugins), record the commit stop for 2f4a5ddf0841c875062ce2dbfc710c5bbf85a9a3 again, then stop this worker and relaunch it with --resume.
