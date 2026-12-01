# Note n013 from epic worktree-handoff-fixes

- From epic: worktree-handoff-fixes
- From session: maestro-mgr-7637615f
- Subject: User: start 200 only after 204 merges
- Written: 2026-12-01T17:20:28.423Z

Correction to n012, from the user: do not start 200 yet. Wait until 204 is merged, then start 200 (it rebases onto main with 204 in it).
