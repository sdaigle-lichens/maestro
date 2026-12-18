# Report r032: 235-the-maestro-manager-can-manage-a-lone-task-that-belongs-to-no-epic.md

- Task: 235-the-maestro-manager-can-manage-a-lone-task-that-belongs-to-no-epic.md
- Written: 2026-12-18T00:28:40.437Z
- From session: token-saving-235

This replaces report r031, which was sent with an empty body by mistake; please acknowledge r031 without action.

Task 235 done: the maestro-manager can manage a lone task (task scope task:<NNN>).

Commit: 599cf5b063d248ea95ef269035171aa001d7da0d on task-235, 45 files, on top of 34e95a60.
Approved at the commit stop by the user's recorded answer.

What was run on it:
- Type check, lint and `just check`: pass.
- Affected test/core files: 3972 passed, 0 failed.
- After the host's refresh:runtime: parity, worktree-merge and task-scope-235 give 81/81, and the reviewer's re-review set gives 247/247.
- Full verification left to the landing (the merge-turn `tested` run).

Outcome: every acceptance criterion is met except the two left to the landing: the version bump and the full suite.
- `manage-task` opens or resumes `task:<NNN>`, with its state in .claude/managed-tasks/<NNN>/. Nothing is written under .claude/epics, and the task's epic field is unchanged.
- Every epic command accepts `task:<NNN>`; `canonicalScope` normalises the number.
- `scopeOfTask` routes reports, review requests, approvals and merges to the scope's manager.
- An epic's task is refused, naming the epic and its manager.
- A task scope has no boundaries, merge-plan table or notes; ready has a cap of 1.
- Linking the task to an epic is refused while its manager is live, unless its worker has finished.
- Documentation: the published maestro-manager skill has a lone-task section that names the Windows colon limit. The concept skills task-queue, maestro-architecture, workers-and-landing and guard-design are updated and stamped.

Guard and mount changes, per path (m006 (2)): each extends the .claude/epics treatment to .claude/managed-tasks, and none widens what a worker may write.
- worker-runtime.ts: SHARED_WRITABLE_DIRS and isMarketplaceExcluded.
- worktree-write-guard.ts: MAIN_CHECKOUT_SHARED_DIRS.
- landing-guards.ts: MAESTRO_STATE_DIRS and BOOKKEEPING_DIRS.
- merge-trust.ts: BOOKKEEPING.
- epic-boundary.ts: BOOKKEEPING.
- shared-stamp.ts: the stamp walk.
- maestro-approval-guard.js: a task scope's manager counts as a manager.
- maestro-install.js: MAESTRO_OWNED_PATHS.
The per-path table is in the review file.

For the merge turn:
- Version rule: every change under plugins/maestro bumps plugin.json patch. The branch has 0.16.111 and main is already 0.16.111, so set 0.16.112.
- Merge order: 235 goes before 340.
- The branch changes files the host runs (.claude/scripts/**, .claude/skills/**, .claude/maestro.json), so the merge needs the user's host-run-change answer.

Findings: two loop-backs, both resolved.
- @test found that task:1 did not match task:001; @backend added canonicalScope.
- @scribe could not edit the published skill doc; @backend wrote it.

Post-mortem: none recorded; the session was clean.
Suggested ticket changes: none.
Known limit: approval folders for task scopes use a colon (task:NNN), unchecked on Windows.
