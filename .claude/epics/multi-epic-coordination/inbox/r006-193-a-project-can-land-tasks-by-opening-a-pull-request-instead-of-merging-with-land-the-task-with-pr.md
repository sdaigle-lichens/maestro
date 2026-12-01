# Report r006: 193-a-project-can-land-tasks-by-opening-a-pull-request-instead-of-merging-with-land-the-task-with-pr.md

- Task: 193-a-project-can-land-tasks-by-opening-a-pull-request-instead-of-merging-with-land-the-task-with-pr.md
- Written: 2026-12-01T22:06:30.537Z
- From session: multi-epic-coordination-193

Outcome: task 193 done and committed on task-193 as 165133f, rebased onto main 36c90db (209 merged). plugin 0.16.0 (next minor above 0.15.39). Not merged; awaiting the user's merge approval.

Verified: commit 165133f, `just verify` (pnpm verify) green on it: 252 test files, 4919 tests passed, 14 expected fail, 5 skipped. `pnpm refresh:runtime` run after the rebase left the tree clean.

Built: land-the-task-with-pr skill and pr_skill setting (default git:create-pr); pr-plan (PR-READY / PR-STOPPED missing-base|missing-skill, nothing pushed); land-result pr-opened --commit-record (tracker-only local chore commit on the default branch, so the user's pull needs no status.json handling); both landing skills excluded from the end list; manager skill "A pull request was merged" section (user pulls in the main checkout, then the manager runs mark-merged, --merged-as for squash/rebase); maestro-skill-availability.cjs added to both install manifests.

Findings:
- Installed git plugin 0.5.4 create-pr has the base: argument, but its frontmatter does not say it is invocable by another skill; unverified. The skill checks the PR base with gh pr view when gh is available.
- Storybook browser launch fails in the sandbox (environmental, not part of just test), unverified outside it.
- mark-merged does not remove the worktree/branch (out of scope per m007).
- scribe-output graph for installing-maestro, updating-maestro, maestro-architecture is stale after the rebase (took main's copy); the next unattended docs update refreshes it.

Post-mortem notes: one manager redirect (m007): the first design told the user to git checkout status.json; fixed with --commit-record and a real-git test (pr-record-193.test.ts). The rebase hit sandbox blocks and conflicts only in version stamps and generated scribe-output.

Suggested ticket changes: none.
