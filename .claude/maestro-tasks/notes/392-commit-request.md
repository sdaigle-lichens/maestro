# 392 commit approval request

Commit: 17fef735caf85fdc639e802a6e36c36a6ce5cf6b on task-392 (the pushed WIP commit; worktree clean).

## Proposed commit
No new commit. Approve 17fef735 as the task's commit, as it stands. The tests turned up nothing to fix, so the content does not change.
The message still reads "wip(392): ..." Rewording it would rewrite a pushed commit, so that is not proposed. Say if you want it reworded anyway.

## Changed (22 files, +1375/-43)
- plugins/maestro/scripts: maestro-check-runtime.cjs, maestro-step0.js, maestro-sandbox-allow.cjs (no-op in a container), maestro-agent-forks.cjs, maestro-approval-guard.js, maestro-human-review-gate.js, maestro-team-meeting.cjs. Inside a container they no longer say to run maestro-sandbox-allow or /maestro-update. A host-only step is printed as a `!` line that names the host path.
- .claude/scripts mirrors of the above (refreshed)
- .claude/skills: guard-design (SKILL.md and guarded-files.txt), installing-maestro, workers-and-landing, and the test-maestro reference, plus scribe-output ast.json
- Tests: apps/maestro/test/core/container-advice-392.test.ts, container-hooks-392.test.ts
- Not in this commit: the plugin.json patch bump, left to the merge as the ticket says.

## Verified
On 17fef735: `pnpm exec vitest run` over 60 affected test files: 60 passed (1975 tests passed, 13 expected fail, 2 skipped). That includes parity.test.ts and both 392 tests. `pnpm --filter maestro typecheck`: clean.
Full verification is left to the landing.

## Open decision for the user (not the manager's alone)
The scribe added two lines to .claude/skills/guard-design/guarded-files.txt: maestro-approval-guard.js and maestro-human-review-gate.js. This widens which future runs get the cold review (p119). Keep or drop these lines? They are still in the commit for now.
