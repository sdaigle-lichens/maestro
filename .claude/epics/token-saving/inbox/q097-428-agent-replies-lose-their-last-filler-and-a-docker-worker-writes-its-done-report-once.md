# Question q097: 428-agent-replies-lose-their-last-filler-and-a-docker-worker-writes-its-done-report-once.md

- Task: 428-agent-replies-lose-their-last-filler-and-a-docker-worker-writes-its-done-report-once.md
- Question file: .claude/maestro-tasks/notes/428-agent-replies-lose-their-last-filler-and-a-docker-worker-writes-its-done-report-once.question.md
- Written: 2026-12-28T23:45:49.839Z
- From session: token-saving-428

# 428: host refresh:runtime needed before the commit stop

blocked: landing step 5. Plugin changes are complete (0.16.178, libs rebuilt). The parity test fails only on 3 stale .claude/scripts/lib mirrors, and the container can't refresh them.
need: run on the HOST, exactly:
! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-428 refresh:runtime
then reply that it ran (with its output).
after: I re-run the parity test and the affected tests in the container, then request the commit approval.
otherwise assumed: nothing; I wait.
