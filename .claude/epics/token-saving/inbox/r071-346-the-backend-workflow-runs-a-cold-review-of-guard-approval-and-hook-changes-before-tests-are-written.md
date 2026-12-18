# Report r071: 346-the-backend-workflow-runs-a-cold-review-of-guard-approval-and-hook-changes-before-tests-are-written.md

- Task: 346-the-backend-workflow-runs-a-cold-review-of-guard-approval-and-hook-changes-before-tests-are-written.md
- Written: 2026-12-18T13:09:08.617Z
- From session: token-saving-346

# 346 done report

**Outcome:** done, committed on task-346 at bb648a3bd537717e1a713bf148b2bbd51a01baf4 (base 45e74ebf). Not merged; waiting for the merge turn.

**What was run on it:** just typecheck passed; vitest parity, channel-write-guard, workflow-drift-script, cold-review-workflow-346, guard-diff-check, config-validate, drift-builder-routes-239: 7 files, 144 tests passed (after the host's refresh:runtime, q011). Full verification left to the landing (the tested run of the merge turn).

**Path:** @backend → manager review (on-track, m012) → @test (blocked once on the landing gate, unblocked by q010) → @reviewer (FAIL, FAIL, PASS: guarded-files.txt coverage) → @scribe.

**Findings / follow-ups:**
- Suggested ticket: move advanceHelperFor out of maestro-task-status.cjs into its own file so only it is on guarded-files.txt; today any task-status edit takes the cold review.
- The backend → reviewer re-review edge skips @test; worth deciding whether a code fix after review should re-run @test.
- This run used the pre-change Backend path (recorded at start), so the new cold review step did not run on 346 itself.

**Merge turn notes:**
- Version rule: every change under plugins/<name>/ bumps plugin.json, patch. Branch has 0.16.118; 344 lands 0.16.118 first, so apply the next patch above main.
- The branch changes host-run files (.claude/agents, .claude/skills, .claude/scripts mirrors, .claude/maestro.json): the merge needs the user's recorded answer (host-run-change).

**Post-mortem items recorded:** p025 (guarded list not derived from the bypass table → two review rounds), p026 (landing gate refused fixture commits in a REPL script), p027 (re-review edge skips @test).
