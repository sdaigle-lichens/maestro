# Question q026: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md

- Task: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md
- Question file: .claude/maestro-tasks/notes/217-q-live-check-281.md
- Written: 2026-12-10T19:16:45.425Z
- From session: containerized-workers-217

# Question from worker 217: live check 281 was blocked

Your request: run the live check in .claude/epics/containerized-workers/live-check-281.md before starting 217.

What happened: I tried to run it as one script. The auto-mode permission classifier denied it as destructive, because it includes `git worktree prune -v`, `git worktree remove --force /home/superadmin/gits/maestro-task-999` and `git worktree move ... /tmp/x` against the sibling worktree. Nothing ran. The sibling is untouched. I did not retry or work around the denial.

What I need decided (the user also asked me to ask you):
1. Should the destructive-looking steps (2, 3, 4) be run by the user on the host with `!`, or does the user approve the classifier letting me run them here? I can run the harmless steps (1, 5, 6, 7) myself.
2. Or skip the live check and start 217?

Until you answer I am not starting 217: no claim, no worktree step, no dispatch.
