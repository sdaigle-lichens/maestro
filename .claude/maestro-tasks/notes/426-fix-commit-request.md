task 426, fix commit request after r004 (worker-broke, one attempt).
HEAD before commit: 99df23ac23138fa3fe7516d206e0f85da59ee4d7. Files: plugins/maestro/scripts/maestro-task-status.cjs and its .claude/scripts/maestro-task-status.cjs mirror (host refresh). git status: only those two.
change: with another live session (or a container or epic task) and origin/HEAD unset with no remote, worktree and freeform-check refuse again naming both git remote set-head commands (ticket part 2). No test expectation changed. Version stays 0.16.177.
review verdicts: @reviewer SUCCESS (202/202 on 4 landing-guards-182 files + 4 worktree files, lint, check); @reviewer--cold-review round 3 SUCCESS (231/231 on 8 files, lint, check).
after refresh: parity.test.ts, worktree-merge.test.ts (mirror check), landing-guards-182 + qa, worktree-isolation, worktree-deps: 204/204. Earlier @backend run: 100 files, 2899 pass, 12 skipped, only the mirror check failing before the refresh. just lint, just typecheck ok.
host sandbox-skipped six files on this code (manager answer q002): 144 passed, 3 skipped.
full verification left to the landing (tested --base 5c90a4b8 after this commit).
commit message: "fix(maestro): keep the set-head fix in the live-session refusal when origin/HEAD is unset (task 426)".