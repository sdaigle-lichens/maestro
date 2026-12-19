# Report r159: 365-a-merge-request-or-merge-approval-request-is-refused-while-the-task-worktree-still-has-uncommitted-task-files-such-as-the-review-brief.md

- Task: 365-a-merge-request-or-merge-approval-request-is-refused-while-the-task-worktree-still-has-uncommitted-task-files-such-as-the-review-brief.md
- Written: 2026-12-19T14:49:06.067Z
- From session: token-saving-365

Outcome: task 365 done on task-365, commit 568f42df (base 640912b4). A "Merge request:" report and approval-request --stop merge are refused while the task worktree has uncommitted changes (naming files, commit with user approval first); commit stop unchecked; fail closed. docker-merge's tolerance is now one shared isToleratedWorktreeStatusLine (landing-guards.ts) used by docker-merge/merge/merge-plan and the new check; .claude/maestro-tasks/ files are not tolerated.

Commit: 568f42df. Run on it: typecheck, lint, Prettier clean; after the host's refresh:runtime, parity.test.ts + worktree-merge.test.ts + merge-request-worktree-365.test.ts 76/76 passed; affected landing/merge/report files 871 passed earlier. Full verification left to the landing (merge turn's tested run).

Findings: approval-request handler lives in plugins/maestro/scripts/maestro-epic.cjs, not epics.ts. guarded-files.txt needs no new line (landing-guards.ts, maestro-epic.cjs, maestro-task-status.cjs already listed). A no-epic task with a dirty worktree is now refused at approval-request --stop merge instead of FALLBACK. Ignored-mode worktrees (only "?? .claude/") stay tolerated, equal to docker-merge.

Version rule: every change under plugins/maestro bumps plugin.json patch; branch has 0.16.128, main is at 0.16.128 after 364, so the merge turn re-bumps to 0.16.129 and reruns refresh:runtime (mirrors + maestro.json runtimeVersion).

Post-mortem: clean session, nothing recorded.
Suggested ticket changes: none.
