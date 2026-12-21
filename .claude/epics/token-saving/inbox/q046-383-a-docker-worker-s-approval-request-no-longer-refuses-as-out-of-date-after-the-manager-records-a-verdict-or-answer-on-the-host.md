# Question q046: 383-a-docker-worker-s-approval-request-no-longer-refuses-as-out-of-date-after-the-manager-records-a-verdict-or-answer-on-the-host.md

- Task: 383-a-docker-worker-s-approval-request-no-longer-refuses-as-out-of-date-after-the-manager-records-a-verdict-or-answer-on-the-host.md
- Question file: /tmp/claude-1000/383-merge-turn-resume.md
- Written: 2026-12-21T01:46:52.331Z
- From session: token-saving-383

# 383 merge turn: worker needs a restart with --resume

The commit approval for d577fb7b is recorded (APPROVED). The handed merge, exactly `git -C /home/superadmin/gits/maestro-task-383 merge 02235a248035dd519eb3e216dc22b92e9879e5d9`, was refused by the Maestro landing gate, nothing run:

"this container shows an old copy of the epic's state, so the merge turn cannot be read here. Do not ask for an approval: tell the manager that this worker must be stopped and started again with --resume now that the turn is given, then run the same command again."

Please have this worker (token-saving-383) stopped and restarted with --resume. After the resume I will re-run the same merge command, then `tested ... --base 02235a24...`, then the merge approval.

Finding (likely a follow-up ticket, same class as 383): the landing gate's merge-turn read is still a strict epic-state read, so a merge turn given on the host is unreadable in a running container until it is resumed. 383 fixed only the maestro-epic CLI paths (approval-request, done's report line); this PreToolUse gate was not in its audit.
