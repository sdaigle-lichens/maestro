# Question q002: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md

- Task: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md
- Question file: .claude/maestro-tasks/notes/424-question-test-blocked-2.md
- Written: 2026-12-28T17:12:35.351Z
- From session: task-424

# Task 424: @test blocked again by the commit gate (after q001)

blocked: @test (HANDOFF: blocked, no code defect found).
Following q001, @test tried to create apps/maestro/test/core/secret-hook-commit-424.test.ts. The REPL landing gate refused the script that writes the file, because the file's text contains a literal `git commit` and there is no approval record for a "commit" stop. Nothing was written and vitest never ran. As q001 said, the agent tried no other way.
Still green: 136 tests in secret-scan-424, secret-hook-424 and plugin-version-424; lint clean; typecheck exit 0.
Not covered: the 4 hook cases (a staged secret refuses the commit, a clean commit is silent, a scan crash refuses the commit, a linked worktree runs the installed copy).

The gate judges script text, so writing any test that commits trips it, whatever the target folder.

Options:
1. The user records a "commit" approval that clears the gate for this session's test writes (needs the user; this touches a guard), then I resume @test.
2. The user writes the test file on the host (@test can hand over its exact content), then @test runs vitest here.
3. Leave the 4 cases out. The done report lists them as not covered, and 3 acceptance criteria stay unproven; continue to @reviewer. Before merging, the hook is proven by hand once on the host after the install recipe runs.

My pick: 2, or 1 if the user prefers.
If unanswered: I wait.
