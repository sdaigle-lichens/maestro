# Report r330: 403-epic-show-and-ready-print-one-count-line-for-merged-tasks-instead-of-a-row-for-each.md

- Task: 403-epic-show-and-ready-print-one-count-line-for-merged-tasks-instead-of-a-row-for-each.md
- Written: 2026-12-26T03:36:42.807Z
- From session: token-saving-403

# 403 done report

**Outcome:** done. By default, `show` and `ready` fold settled tasks into one count line that names `--all`. Every acceptance criterion is met.

**Commit:** 2be865feba64a9fda085064d317ec66aa6bf4ccf on task-403 (base 6ea94f4f).

**Run on it:** after the host refresh, `parity.test.ts` passed 44/44, and the affected tests passed 251/251 across 18 files: epic-fold-403 (13 tests), the epics and epic tests, and both maestro-manager size-cap tests (launch-failed-355, containerized-merge-wording-189). The final review ran `just typecheck`, `just lint` and `just check` on the same tree; all passed. Full verification left to the landing (the `tested` run in my merge turn).

**Byte sizes** (fixture: 60 merged tasks, 20 finished workers, one task of each kind that keeps its row; "before" is `--all`, which prints exactly what the commands printed before):
- show: 5,694 -> 887 bytes
- ready: 4,433 -> 1,018 bytes

**Path:** @backend -> manager review (m053, on-track) -> @reviewer--cold-review (the guard diff check flagged epics.ts and maestro-epic.cjs; SUCCESS) -> @test (added 4 tests for gaps the cold review found) -> @reviewer (SUCCESS) -> @scribe.

**Findings / warnings (not blocking):**
- The final review found that the maestro-manager skill's step 2 left "not flagged unmerged" out of what makes a task settled. The scribe fixed it, and the file got shorter.
- formatReady folds a `merged` landing whatever the task's current status. A task reopened after a merged landing would be folded. This is unlikely; a follow-up ticket could check status as well.
- epics.ts is about 3,970 lines and was not split. The added code belongs with the formatters it extends; the obvious split (post-mortems) is outside this task.
- The packed-refs.lock error at commit time is harmless: the branch ref was updated.

**Version:** plugin.json is at 0.16.159 in this commit. As the manager directed, I take 0.16.160 when I bring in main in my merge turn; that needs one more host refresh.

**Post-mortem:** clean session, nothing recorded.

**Suggested ticket changes:** none.
