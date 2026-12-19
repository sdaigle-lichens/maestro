# Question q036: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md

- Task: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md
- Question file: /tmp/claude-501/q-371-refresh-3.md
- Written: 2026-12-19T17:05:59.841Z
- From session: token-saving-371

371, the user's two fixes are done (uncommitted, on top of 107b5ecb): the stray ".:" is removed from the manager SKILL.md (12647 words / 79533 chars, within caps), and the archive-failure line now names the real slug (test extended in post-mortem-archive-371). Libs rebuilt; the .claude/scripts maestro-epic.cjs mirror is stale (parity 066/087 red only for that). The tested run on 107b5ecb was stopped. Please have the host run once:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-371 refresh:runtime

Then I re-run parity and the affected tests, ask for the commit approval, commit, run tested --base cf28f91e and ask for the merge approval.
