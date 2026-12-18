# Report r015: 269-the-manager-page-answers-approval-and-permission-menus-with-buttons.md

- Task: 269-the-manager-page-answers-approval-and-permission-menus-with-buttons.md
- Written: 2026-12-18T16:14:07.035Z
- From session: manager-sidebar-269

# 269 done: the manager page answers approval and permission menus with buttons

**Outcome:** done. Commit a49422b506fe27b0595a718614bd27bc0d56de29 on task-269. Every acceptance criterion is met except one: "Approve from the page leads approval-check to report approved, with the record written by the existing hook" is checked by hand at acceptance, as the ticket's Testing depth says.

**Run on it:** the type check and vitest on the 7 affected files (manager-menu-269, manager-page-269, renderer manager-menu-269, manager-page-268, managers, herdr-client, guard-diff-check): 288 passed, 0 failed. ESLint and Prettier are clean on the changed files. Full verification left to the landing (the `tested` run in the merge turn).

**Path:** @backend → @frontend → manager review (m005, on-track) → @test → @reviewer-cold → @reviewer → @scribe.
- @reviewer-cold was a one-off dispatch (q003, the user's choice option 2). It ran two rounds.
- Round 1 failed on C1 (approval digits could be spoofed by screen text) and C2 (a symlinked review file).
- Round 2 failed on C2b (the file was checked, then opened again by name).
- All three are fixed. C2b was confirmed closed by @reviewer, under the two-cold-round cap.

**Findings and leftovers:**
- A real menu whose options appear in a different order from the question is refused (fail closed).
- Review-file copies under userData/review-copies are never pruned.
- The reply box's "answer this in herdr" text is left to 270.
- The test screens were written by hand from the precondition record, not captured from herdr, so herdr's exact glyphs and spacing are unproven until the acceptance check.
- No `plugins/` change, so no version bump and no refresh:runtime.
- The commit touches skills (`managers-rail` 1.2, `guard-design` 2.24, `guarded-files.txt`), so the merge needs the user's host-run-change answer.

**Post-mortem:** p006, p007, p008.
- p006 (high): the default workflow has no cold-review edge.
- p007: the first round missed guard-design rules.
- p008: orchestrator slips with the plan and hand-off labels.

**Suggested ticket changes:**
- Add the Backend workflow's cold-review edge to the default workflow, or route guarded-file diffs to a workflow that has it.
- Possibly a follow-up ticket to prune review-file copies.
