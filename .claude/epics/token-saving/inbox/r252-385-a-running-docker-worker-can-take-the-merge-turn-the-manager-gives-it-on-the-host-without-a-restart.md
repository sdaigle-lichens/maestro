# Report r252: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md

- Task: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md
- Written: 2026-12-21T14:56:10.722Z
- From session: token-saving-385

# 385: merge turn refused as STALE_VIEW: restart needed

Commit approval for 9bfe8a82 is recorded and confirmed APPROVED. The handed command
`git -C /home/superadmin/gits/maestro-task-385 merge 1975395984c5d2bebbb573dcbcb81030a3a1f843`
was refused by the landing gate before running: "this container shows an old copy of the epic's state, so the merge turn cannot be read here ... this worker must be stopped and started again with --resume now that the turn is given".

Nothing ran; task-385 is still at 9bfe8a82, worktree clean.

Expected: this container runs the pre-385 gate (plugin 0.16.142), which is exactly the defect 385 fixes; the fix takes effect only once 385 is merged and installed. Please stop this worker and start it again with --resume; I will then rerun the same merge command, then tested --base 1975395984c5d2bebbb573dcbcb81030a3a1f843, then ask for the merge approval.
