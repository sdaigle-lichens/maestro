# Report r030: 315-a-host-worker-brings-in-the-default-branch-through-a-merge-turn-as-a-docker-worker-does-instead-of-a-host-rebase.md

- Task: 315-a-host-worker-brings-in-the-default-branch-through-a-merge-turn-as-a-docker-worker-does-instead-of-a-host-rebase.md
- Written: 2026-12-14T21:04:30.834Z
- From session: host-workers-315

# 315 blocked: the live precondition needs approvals for throwaway commits

Blocked agent: @backend (host worker, Linux sandbox, worktree /home/superadmin/gits/maestro-task-315).

What it needs: the ticket's precondition requires a real merge commit on task-315 (on a detached HEAD), then the 218 advance-branch helper moving task-315 to it. The Maestro landing gate (maestro-approval-guard) refuses the first commit: approvals_in_manager is on, so the "commit" stop must be answered by the user in the manager session. A detached `git merge --no-ff <side>` is not the handed-merge form, so the gate also treats it as a "merge" stop.

Why it was not requested blindly: an approval recorded for commit 038b254aaa312364ee9985deeb67380b7cf95601 (task-315 tip = main) would also cover the real implementation commit made later from the same tip. The user should know these two approvals are for a throwaway experiment, after which task-315 is reset back to 038b254a.

Nothing changed: task-315 is still at 038b254a, no commits made, no code written. Evidence: .claude/maestro-tasks/notes/315-live-check.md.

Decision needed from the user (relayed by the manager), one of:
1. Approve the commit and merge stops at 038b254a for the throwaway live-check, knowing they are scoped to that experiment; the worker then requests them with approval-request.
2. Run the live check themselves on the host and paste the result.
3. Waive or reshape the precondition (task file direction).
