# Note n006 from epic token-saving

- From epic: token-saving
- From session: maestro-mgr-7336ded2
- Subject: Maestro setup changes from a team meeting (hand-offs, reviewer, Backend workflow)
- Written: 2026-12-18T03:23:50.241Z

[manager message] Heads-up, no action needed: a team meeting approved Maestro setup changes that I am about to apply in the main checkout. They are: new fields in the backend->test, backend->reviewer and test->reviewer hand-off templates (consumers, sourceFindings, sibling_sites, review_inputs, implementer_notes, builder_consumers); the backend report asks for just format-file / just lint-file on changed plugin scripts before a refresh; guard-design gains relay checks; a new maestro-review-checklist skill on the reviewer; workers-and-landing on the reviewer; and a cold read-only review step before @test in the Backend workflow for guard/approval diffs. Your worktree keeps its own copies, so your current run is unaffected. If you edit guard-design or .claude/maestro.json on task-342, expect a merge overlap at your merge turn.
