# Question q001: 427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md

- Task: 427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md
- Question file: /Users/samuel-d/Documents/gits/maestro-task-427/.claude/maestro-tasks/notes/427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.question.md
- Written: 2026-12-28T23:41:56.609Z
- From session: task-427

# Task 427: @test blocked, the live landing gate refuses writing the tests

Blocked agent: @test (`test`), HANDOFF: blocked. It wrote no 427 tests.

Why: every 427 test needs the git commit or merge text, which is in the test strings and fixtures. The landing gate running in this container is still the pre-427 version, so it refuses the agent's REPL and Bash snippets that contain that text. That is the bug this task fixes. The agent tried to get around the gate, auto mode denied the attempt, and it stopped. It did not try again.

State: the fix is in the uncommitted worktree (task-427, on f52371a). The type check is green. 179 tests in 5 landing/approval files pass. The cold review passed.

The agent says one of these must happen:
A. Make the 427 hook live for this worker: run `pnpm refresh:runtime` on the host in /Users/samuel-d/Documents/gits/maestro-task-427, or whatever puts the worktree's guard in place for this container, then restart or resume the worker if needed. I can't run it in the container.
B. Someone on the host writes the 427 test file from the acceptance criteria. That is task work, so it is the user's call, not the manager's.

My pick is A. Once the user confirms it ran, I resume the same @test agent.
If A is not possible, I'd wait. Getting around the gate is not an option.
