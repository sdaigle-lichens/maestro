# Question q058: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md

- Task: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md
- Question file: /tmp/claude-1000/q386-stale2.md
- Written: 2026-12-21T19:30:39.974Z
- From session: token-saving-386

386: my container does not see afc77b4d as HEAD. git rev-parse HEAD prints b798d3c2 and git status still shows plugin.json and .claude/maestro.json as modified, while for-each-ref refs/heads/task-386 and the reflog do show afc77b4d (stale view of the worktree's HEAD and index files). tested would record the wrong commit, so I am not running it. Please have me resumed with --resume; then I run tested --base 747b2c3f on afc77b4d and send the merge approval request.
