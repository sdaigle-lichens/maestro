# Report r004: 226-the-stale-reference-check-says-it-cannot-confirm-a-plugin-when-the-user-settings-file-is-unreadable-instead-of-reporting-it-as-not-enabled.md

- Task: 226-the-stale-reference-check-says-it-cannot-confirm-a-plugin-when-the-user-settings-file-is-unreadable-instead-of-reporting-it-as-not-enabled.md
- Written: 2026-12-04T01:48:58.378Z
- From session: install-update-hygiene-226

Approval request: commit stop for task 226, commit base 9b11fe4dbc86f22c84fb8e1d9b30651605fc41f0 (HEAD before committing; the work is uncommitted in the worktree on branch task-226). Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/226-the-stale-reference-check-says-it-cannot-confirm-a-plugin-when-the-user-settings-file-is-unreadable-instead-of-reporting-it-as-not-enabled.review.md

Proposed commit message: fix(stale-refs): report an unreadable settings file as "cannot confirm", not dangling (task 226)

Verified in the worktree (uncommitted tree): just lint, check, typecheck and test all exit 0 (262 files), parity test 44 passed; the new test file has 31 tests passing. The reviewer passed it. One thing the manager should know: the test agent was blocked by the approval guard, so the orchestrator wrote the layer-precedence tests at the user's direction.

Extensions named per m003: the cannot-confirm case also covers the project settings.json and settings.local.json, and whyUnavailable returns null for an unconfirmed plugin (the seeder uses a strict check). Not covered: planPrLanding with an unreadable settings file has no test, and the app's dangling-skill view does not show the unconfirmed note.
