# Question q057: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md

- Task: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md
- Question file: /tmp/claude-1000/q386-bump.md
- Written: 2026-12-21T19:28:56.607Z
- From session: token-saving-386

386: re-bump done in the worktree. The only change against b798d3c2 is plugins/maestro/.claude-plugin/plugin.json 0.16.144 -> 0.16.145 (git diff --stat b798d3c2: 1 file, 1 line). I rebuilt the plugin libs (just plugin-libs) and they are byte-identical to the merged ones, so the merge's libs need no fix. On the merged tree: typecheck passes; parity plus the affected tests give 148/148 across 7 files.

Next on the host: the user runs  ! pnpm --dir /home/superadmin/gits/maestro-task-386 refresh:runtime  (it should now change only runtimeVersion in .claude/maestro.json to 0.16.145), then commits plugin.json and .claude/maestro.json. Tell me the new commit SHA and I will run tested --base 747b2c3fdd965a3a5d3c959ccbb808e1e499f55a on it. Note: this container's view of git refs and the index is stale (git log here still shows 2f4a5ddf), so tested may need a --resume first; I will check before running it.
