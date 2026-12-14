# Report r033: 315-a-host-worker-brings-in-the-default-branch-through-a-merge-turn-as-a-docker-worker-does-instead-of-a-host-rebase.md

- Task: 315-a-host-worker-brings-in-the-default-branch-through-a-merge-turn-as-a-docker-worker-does-instead-of-a-host-rebase.md
- Written: 2026-12-14T21:13:06.634Z
- From session: host-workers-315

# 315: live check HELD; blocked on two user steps before the build

Precondition result: under the real Linux sandbox, the 218 helper advanced task-315 from 038b254a to e0559d4b, a two-parent merge commit (parents 038b254a and empty side commit 77f2df49) made on a detached HEAD. Helper output: "advance-branch: task-315 038b254aaa31 -> e0559d4b4597; HEAD is back on task-315." Evidence: .claude/maestro-tasks/notes/315-live-check.md.

Blocked agent: @backend. It needs two user steps before Part 2.

1. Restore the branch. The sandbox refused the reset (`git update-ref refs/heads/task-315 038b254a e0559d4b`: "couldn't set refs/heads/task-315", exit 128); the helper only fast-forwards. task-315 still holds the throwaway merge; the worktree is detached at 038b254a, clean. Host command:
   `git -C /home/superadmin/gits/maestro-task-315 update-ref refs/heads/task-315 038b254aaa312364ee9985deeb67380b7cf95601 e0559d4b4597e59eae63d1b280bfbf848a6c598a && git -C /home/superadmin/gits/maestro-task-315 switch task-315`

2. The throwaway approvals WOULD cover the real commit (reported as asked). From reading manager-approval.ts (findApproval, checkApproval, stopCommitFor) and maestro-approval-guard.js (landingVerdict): a record is keyed only by task, stop and commit, with no expiry and no single use. The commit stop compares with the worktree HEAD, so any commit made from 038b254a passes silently, the real implementation commit included. The merge record matches again once the tip is back at 038b254a. approveStop refuses a second answer at the same commit, so the user cannot just answer again. The two records for task 315 at 038b254a (commit, merge) under the user's approvals folder must be removed or rejected by the user before the real commit (agents cannot write there), or the user decides another way.

Follow-up worth a ticket: approval records have no purpose or single-use scope, so a record for an experiment silently approves later work from the same commit, and the sandbox cannot undo a helper advance.
