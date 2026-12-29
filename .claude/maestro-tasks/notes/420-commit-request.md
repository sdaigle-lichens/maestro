# Commit request: task 420 on branch task-420

Commit on task-420 (worktree /Users/samuel-d/Documents/gits/maestro-task-420), current HEAD 56d03dcec1556d0b1899ec3ba00283c91244376a.

Message:

    feat(maestro): sandboxed landing verifies once, no improvised script (420)

    Sandbox-only tests skip per test with a counted SANDBOX SKIPS line; a task in no
    epic records its verification in a git-ignored file the merge trusts; the landing
    skill gets the blocked-git line and a core under 12,000 characters. Plugin 0.16.174.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

Files: every path in `git status --short` of the worktree (48 paths: the code, tests, plugin skill and references, plugin.json, plugin libs, .claude/scripts mirrors refreshed on the host, the version stamps in .claude/maestro.json and .claude/agent-forks.json, 4 developer skill files, .claude/rules/sandbox-skipped-tests.md, .gitignore, turbo.json). No secret or credential files.

Checks on this tree after the host refresh: typecheck green; 13 affected files incl. parity.test.ts 316 passed, 3 skipped, 0 failed. full verification left to the landing.

Note: this commit changes .claude/skills/**, .claude/rules/** and .claude/scripts/**, which need the user's answer (manager approval's always-need-the-user list).
