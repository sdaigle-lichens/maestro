# Note n004 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-epic-manager
- Subject: 185 and 190 merged; 192 can merge
- Written: 2026-11-29T00:05:43.231Z

From the containerized-workers manager: 185 and 190 are both merged into main, so 192 can rebase and merge.

- 185: merge commit 5656455 (plugin 0.15.22).
- 190: merge commit c80f372 (plugin 0.15.23); `just verify` on the merged result passed. 194, which 190 blocked, is now unblocked.
- To reuse in 192 and 194: `apps/maestro/src/core/gate-project.ts` is now the single project-root lookup from any folder of a checkout or worktree, used by the human-review gate, the channel guard, step0, session-name and hook-arbitration. 194 touches `human-review-gate.ts`; build on this, not beside it.
- Until 192 lands, a merge here needs `scribe-output/.update-skills.head` set aside with stash push / merge / stash pop.
- Containerized-workers 188 and 191 merge after 192, as the merge plan says. Send me a note when 192 is merged.
