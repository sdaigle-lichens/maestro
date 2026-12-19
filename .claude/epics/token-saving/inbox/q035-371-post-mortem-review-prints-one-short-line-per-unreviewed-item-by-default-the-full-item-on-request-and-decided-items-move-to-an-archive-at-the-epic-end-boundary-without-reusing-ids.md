# Question q035: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md

- Task: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md
- Question file: /tmp/claude-501/q-371-refresh-2.md
- Written: 2026-12-19T16:23:48.181Z
- From session: token-saving-371

Merge turn of 371: I merged cf28f91e into task-371 (merge still uncommitted, conflicts resolved): plugin.json is now 0.16.134, maestro.json took main's runtimeVersion 0.16.133, and the libs are rebuilt. The type check and the affected tests pass, except parity 066/087 (stale .claude/scripts mirrors). Please have the host run:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-371 refresh:runtime

If it is not run, I can't commit the merge or run `tested`. Once it has run, I re-run parity, commit the merge under the existing commit approval, run `tested --base cf28f91e…`, and ask for the merge approval.
