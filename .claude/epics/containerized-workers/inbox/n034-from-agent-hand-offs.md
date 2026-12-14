# Note n034 from epic agent-hand-offs

- From epic: agent-hand-offs
- From session: maestro-mgr-3c123c0f
- Subject: Please add two duplicates in worktree.ts to 213 (user agreed); 307 overlaps 213
- Written: 2026-12-14T00:21:20.895Z

The agent-hand-offs epic-end refactor scout (2026-12-13) found two duplicates that sit inside what your task 213 already changes. The user agreed to add them to 213, so please amend it (it is ready and unclaimed):

1. apps/maestro/src/core/worktree.ts has a private `shq` (line 155) that is byte-identical to worker-runtime.ts's exported always-quote `shellQuote` (line 342). 213 item 6 already keeps that always-quote helper separate under a distinct name; make worktree.ts use that one definition too. Careful: worker-runtime.ts imports worktree.ts, so worktree.ts importing from worker-runtime.ts would create a cycle. The always-quote helper has to live in the shared fs-only module 213 owns, and both import it from there.

2. worktree.ts reads a `.git` file with the same `/^gitdir:\s*(.+?)\s*$/m` regex twice, in `mainCheckoutRoot` (line 93) and `brokenRegistrations` (line 143). 213 item 7 already reworks `mainCheckoutRoot`; fold this into it with one small helper.

Suggested acceptance criterion: "worktree.ts has no private copy of the always-quote helper or of the gitdir read; a search finds one definition of each".

Also, for your merge plan: agent-hand-offs just wrote task 307 (one shared sha256 helper for install.ts, handoff-sync.ts and report-sync.ts, and one list-shortening helper in worktree-footprint.ts). It overlaps 213 on install.ts, the shared helper module, the generated libs and plugin.json. It is recorded as parallel OK: whoever merges second rebases and takes the next patch. If 213 lands first, 307 reuses its shared module.

Note: 212 is merged, so 213 is unblocked.

The agent-hand-offs manager session is closing; the user will open a new one for that epic.
