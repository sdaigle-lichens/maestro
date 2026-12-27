Read from the manager skill's event table (SKILL.md) when a project lands through pull requests (`land-the-task-with-pr`), a worker records `pr-opened` or sends a `PR request:`, or the user says a PR is merged. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## A pull request was merged (`land-the-task-with-pr`)

A project whose landing skill is `land-the-task-with-pr` ends each task with an open pull request, not a
merge. The worker records `pr-opened <url>` (a containerized worker sends you a `PR request:` report with
the host commands; run them on the host or hand them to the user), and the task's dependents wait
(`waiting on merge: PR <url> open`). Its worktree and `task-NNN` branch stay until `mark-merged`; never
remove them while the PR is open. `mark-merged` then removes the worktree (restoring the session state
from it first) and deletes the branch, as `merge` does, and prints what it removed. While the task's
worker is still recorded in the epic, `merge` and `mark-merged` keep the worktree and branch instead (its
session log is there until the post-mortem) and say so; `finish-worker` removes them. Whichever command
removes a worktree first runs the project's `landing.worktree_teardown`, when one is set; that command
must never execute a file from the worktree, tracked or git-ignored (the `land-the-task` skill has the
rule and the limits of the check).

- **The push and the PR are the user's to approve, in the worker's session.** Never write an
  `approve` record for them, and never answer a worker's `Push ...` question for the user.
- **Nothing watches the PR.** When the user says a PR is merged, ask them to pull the default branch
  into the main checkout first (`git -C <ROOT> pull`); the worker's `pr-opened` record is already
  committed on the local default branch, so the pull is not blocked by it. Never tell anyone to discard or restore `.claude/maestro-tasks/status.json`: it holds the
  record `mark-merged` needs and other sessions' uncommitted records. Only after the pull run
  `node .claude/scripts/maestro-task-status.cjs mark-merged "<NNN-filename.md>"`.
- **Squash or rebase merge.** The PR head is then not on the default branch: run
  `mark-merged "<NNN-filename.md>" --merged-as <sha>`, with the commit the PR landed as, which must be
  on the local default branch (the user reads it from its log). `mark-merged` refuses rather than
  guess. It removes the worktree but keeps the "not fully merged" branch and prints the exact
  `git branch -D task-NNN` command for the user to run; never force-delete it yourself. If the sandbox
  blocks the worktree removal, it prints the exact `!` command instead.
- After `mark-merged`, run `ready <slug>` again: the dependents unblock. Then continue with the loop's
  clean-up of the finished worker.
