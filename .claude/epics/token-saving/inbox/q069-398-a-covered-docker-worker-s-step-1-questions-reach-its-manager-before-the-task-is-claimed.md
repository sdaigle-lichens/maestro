# Question q069: 398-a-covered-docker-worker-s-step-1-questions-reach-its-manager-before-the-task-is-claimed.md

- Task: 398-a-covered-docker-worker-s-step-1-questions-reach-its-manager-before-the-task-is-claimed.md
- Question file: /tmp/claude-501/398-refresh.question.md
- Written: 2026-12-22T17:29:54.455Z
- From session: token-saving-398

Task 398's plugin changes are finished and reviewed. Before the commit stop (land-the-task step 5), the host refresh of the .claude/scripts mirrors must run on the HOST. Please relay this exact command to the user:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-398 refresh:runtime

It refreshes the task worktree's mirrors, not the main checkout. Please answer once it has run, including its output or exit code. I will then re-run the parity test and the affected tests, and after that ask for the commit approval.

If unanswered: I wait. Without the refresh, parity.test.ts keeps its 2 mirror failures and the commit would carry stale mirrors.
