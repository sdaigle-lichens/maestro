# Report r037: 315-a-host-worker-brings-in-the-default-branch-through-a-merge-turn-as-a-docker-worker-does-instead-of-a-host-rebase.md

- Task: 315-a-host-worker-brings-in-the-default-branch-through-a-merge-turn-as-a-docker-worker-does-instead-of-a-host-rebase.md
- Written: 2026-12-14T22:13:25.959Z
- From session: host-workers-315

# 315 done report

Outcome: built and reviewed, not yet committed. A recorded, unfinished host worker whose branch conflicts with the default branch now gets the merge turn (six steps: commit approval, git switch --detach, the exact handed merge, the advance-branch helper, tested --base, merge approval) instead of host rebase steps. A plain session's task with no recorded worker keeps the host rebase. A host worker's approvals stay the user's (approvalRoute unchanged; the guard passes userOnly for anything but a container).

Live check (acceptance criterion 1): HELD. Under the real Linux sandbox the 218 helper fast-forwarded task-315 from 038b254a to e0559d4b, a two-parent merge made on a detached HEAD. The sandbox refused the reset back; the user restored task-315 to 038b254a and deleted the two throwaway approval records. Evidence: .claude/maestro-tasks/notes/315-live-check.md.

Commit: none yet. The work is uncommitted in /home/superadmin/gits/maestro-task-315 on top of 038b254a; the commit needs a fresh user approval.
Run on the working tree: just typecheck green; vitest on merge-turn-297, advance-branch-218, landing-212, landing-212-qa, merge-trust-288, merge-host-refusal-238, landing-gate-187, approval-guard-231, host-worker-main-channels-294 and parity: 10 files, 275 passed, 3 skipped; lint-file green on the changed files. Full verification left to the landing.

Plugin 0.16.81 (314 landed 0.16.80); main (451b6e78) must be merged in at the landing: 314 touched landing-plan.ts and maestro-task-status.cjs; rebuild libs and refresh after.

Findings / suggested follow-ups:
- BLOCKER for the rest of this task: once refresh:runtime copied this task's own maestro-epic.cjs into the worktree, the approval guard refuses every maestro-epic.cjs call from this session (worktree copy and the main checkout's copy both "not byte-identical to the shipped"), so approval-check, approval-request, report and post-mortem-add cannot run here; these are being run by the user with !. The landing's commit and merge approvals hit the same wall.
- Reviewer: land-the-task does not say which commit a host worker passes to tested --base when its branch merges cleanly (no turn was handed).
- Reviewer: headCommit and branchTip are read in two git calls (not exploitable).
- Test: no negative control demonstrated for the new gate cases; no manager-judge record is driven through the guard for a host worker.
- Manager already recorded p025 (approval records have no single-use scope) and p026 (the sandbox cannot undo a helper advance).

Post-mortem items for this task: see the post-mortem-add entries recorded with this report (config.lock placeholder, live-check precondition vs commit gate, stale notes file, plan bookkeeping, the epic-CLI guard blocker).
