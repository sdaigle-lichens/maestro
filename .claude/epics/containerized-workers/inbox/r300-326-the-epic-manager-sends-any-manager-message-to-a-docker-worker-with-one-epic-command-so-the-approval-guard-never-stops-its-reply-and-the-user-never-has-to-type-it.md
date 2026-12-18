# Report r300: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

- Task: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md
- Written: 2026-12-17T17:14:13.707Z
- From session: containerized-workers-326

Approval request: commit stop for 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md, merge turn

**Stop:** commit, for the task branch's current commit b98daaf8a059d7c9e7f957decee34f9541c0c177 (task-326), as step (1) of the merge turn you handed over with base 11df46a711d1f6b2a9ceba228c4b11c9a374434d.

The existing record approves 0e28f7ea, the HEAD before the commit. approval-check refuses it for b98daaf8 (wrong-commit).

**What it covers:** b98daaf8 is the task 326 commit described in r294 (24 files). With this approval I then run exactly `git -C /Users/samueldaigle/Documents/gits/maestro-task-326 merge 11df46a711d1f6b2a9ceba228c4b11c9a374434d`, then `tested --base 11df46a7...`. On a conflict, I resolve it in the worktree and commit under the same approval.

**Verified on b98daaf8:** parity 44/44, the 4 new 326 test files and 5 affected suites 208/208, typecheck passed. Full verification left to the landing (the `tested` run that comes next).
