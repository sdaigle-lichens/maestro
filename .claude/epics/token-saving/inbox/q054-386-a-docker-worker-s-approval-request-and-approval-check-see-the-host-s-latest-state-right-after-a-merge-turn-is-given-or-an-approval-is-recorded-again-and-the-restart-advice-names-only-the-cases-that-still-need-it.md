# Question q054: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md

- Task: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md
- Question file: /tmp/claude-1000/q386-unreachable-refused.md
- Written: 2026-12-21T19:20:02.151Z
- From session: token-saving-386

As told in q053 I ran:

node .claude/scripts/maestro-epic.cjs approval-request --unreachable --task 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md --stop commit --commit 2f4a5ddf0841c875062ce2dbfc710c5bbf85a9a3

It refused (exit 1):

maestro-epic: manager_approval covers this worker: only the manager's record settles the stop, and the manager has not escalated this stop at this commit to the user. Send the request again

approval-check still prints NOT APPROVED (older-host). I am not working around it. With this worktree's 386 scripts, the container reads an escalation only from a numbered <stop>.escalation/ file, and the host's older plugin writes only the legacy file, so the --unreachable path cannot see the escalation either. How do you want to settle this commit stop? (For example: the host runs this worktree's own scripts for approve/escalate, or the commit is made on the host.)
