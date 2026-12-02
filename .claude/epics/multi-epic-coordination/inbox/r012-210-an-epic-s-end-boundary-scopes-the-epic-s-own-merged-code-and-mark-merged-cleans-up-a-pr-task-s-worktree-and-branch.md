# Report r012: 210-an-epic-s-end-boundary-scopes-the-epic-s-own-merged-code-and-mark-merged-cleans-up-a-pr-task-s-worktree-and-branch.md

- Task: 210-an-epic-s-end-boundary-scopes-the-epic-s-own-merged-code-and-mark-merged-cleans-up-a-pr-task-s-worktree-and-branch.md
- Written: 2026-12-02T00:15:09.684Z
- From session: multi-epic-coordination-210

Done report, task 210.

Outcome: implemented, committed on task-210 as b6700fda499483fb28493d0eb25d317edaf9d43b (includes the host-refreshed libs, mirrors, maestro.json runtimeVersion 0.16.3, plugin 0.16.3).

Verified: your host just verify on the worktree at 515f7a4 was green (255 files, 4952 passed, 14 expected fail, 5 skipped; parity 44 of 44). The commit b6700fd is that same tree plus the commit itself, nothing else changed after your run. The new commit has not had its own run in this container (it cannot run vitest).

Rebase: NOT done here. The container's main is stale, so a rebase would report up to date. 211 landed with plugin 0.16.2; this branch already holds 0.16.3. Please send the host main SHA and I rebase onto it, or the host merge integrates it; expect a possible conflict on plugins/maestro/.claude-plugin/plugin.json (keep 0.16.3) and the regenerated libs/mirrors (rebuild with pnpm refresh:runtime). If the rebase touches a plugin-entries source, the libs need rebuilding on the host.

Findings: the epic base is recorded on a task's first claim (not at epic open, which broke existing start-moment tests); pr-record-193 was updated to the new mark-merged cleanup behaviour.
Post-mortem notes: a test agent's REPL write was refused by the approval guard for a run-time-built path (retry with literal paths worked); the report/approval-request ordering needed a commit before the report would be accepted.
Merge: asking next, the Merge request follows once the merge approval check settles.
