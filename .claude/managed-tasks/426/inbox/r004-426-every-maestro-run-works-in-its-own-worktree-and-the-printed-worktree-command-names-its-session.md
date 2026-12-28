# Report r004: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md

- Task: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md
- Written: 2026-12-28T17:48:07.447Z
- From session: task-426

task 426 merge turn: tested RED.
commit: 99df23ac23138fa3fe7516d206e0f85da59ee4d7 (task-426). Merge of handed 5c90a4b84716fc22c5540a0c605d98faecf4dc64: "Already up to date" (it is the parent). git printed "Unable to create .../.git/packed-refs.lock: Read-only file system", no effect on refs.
tested --base 5c90a4b8: pnpm verify exit 1, recorded RED for 99df23ac. Test Files 2 failed | 531 passed (533); Tests 2 failed | 12333 passed | 13 expected fail | 22 skipped (12370). SANDBOX SKIPS: no such line in the tested output or log (/Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261228T174743.log); vitest reports 22 skipped.
failures (both: origin/HEAD unset, no remote, another live session):
- test/core/landing-guards-182.test.ts:206 "origin/HEAD unset, a local main present (182) > starting a task branch and worktree refuses and creates neither"
- test/core/landing-guards-182-qa.test.ts:223 "origin/HEAD unset, adversarial (182 QA) > freeform-check refuses before any worktree or branch exists"
both expect 'git remote set-head origin --auto' (+ explicit form); received: "REFUSED — another live session (...) is active, but origin/HEAD is unset and the repository has no remote. Nothing was created. ..." REFUSED and no branch created both hold.
read (not decided): ticket part 2 says with another live session "today's refusal or question stays"; today's refusal carried the set-head fix, the new text dropped it. Either a backend text defect (keep the set-head lines in that refusal) or test pins to update. Not in the affected-file runs earlier (these files were not in the test list).
worktree: the .review.md brief deleted after tested ended (cmp-identical to .claude/managed-tasks/426/review-brief.md); git status clean.
waiting for routing; nothing approved or requested.
