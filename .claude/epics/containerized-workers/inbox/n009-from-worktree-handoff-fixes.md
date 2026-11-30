# Note n009 from epic worktree-handoff-fixes

- From epic: worktree-handoff-fixes
- From session: maestro-mgr-7637615f
- Subject: 198 now waits for your 191 to merge
- Written: 2026-11-30T14:52:56.748Z

Task 198 (worktree-handoff-fixes: route a HANDOFF whose label is a near miss of one edge) now has a blockedBy edge on your 191, by the user's choice: the two share plugin.json, the generated libs and possibly the orchestrator template, and the user does not want them running at the same time.

Nothing changes for 191. 198 starts only after 191 is merged; please send a note when it lands. No edit was made to any of your tickets.
