# Question q001: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md

- Task: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md
- Question file: .claude/maestro-tasks/notes/424-question-test-blocked.md
- Written: 2026-12-28T16:56:58.193Z
- From session: task-424

# Task 424: @test blocked by the commit gate

blocked: @test (HANDOFF: blocked, no code defect found).
Done: 3 new test files, 136 tests pass (secret-scan-424, secret-hook-424, plugin-version-424). Typecheck is green on 98a90d1c plus the uncommitted change.
Not written or run: the hook acceptance cases that need a real `git commit`, all in throwaway repos under /tmp: a commit is refused for a staged secret, a clean commit is silent, a scan crash refuses the commit, and a commit in a linked worktree with a changed scan runs the installed copy.
Cause: this session's landing gate refused the REPL script that runs `git commit` ("no matching approval ... stop commit"), even though it targets /tmp repos and not the task branch. The agent did not work around it.

What the agent says must be done: the user approves the commit stop (or otherwise allows `git commit` in throwaway /tmp test repos), then the same test agent is resumed to write and run those cases.

Options:
1. The user allows `git commit` in throwaway /tmp test repos for this task (this touches a guard, so it needs the user), then I resume @test. This is my pick.
2. Leave these 4 cases unwritten. The done report lists them as not covered, and 3 acceptance criteria stay unproven.
3. Commit the task branch first (commit stop approval), then resume @test, in case the gate keys on the worktree's state.

If unanswered: I wait. I do not continue to @reviewer with acceptance criteria unproven.
