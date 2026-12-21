# Report r255: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md

- Task: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md
- Written: 2026-12-21T15:46:23.938Z
- From session: token-saving-385

# 385: tested refused as stale view: restart needed again

Commit approval for 749f1264 confirmed APPROVED; the test fix is committed as 40f343e8ace175d0834b715757a3898d395d50b7 (epics-cli.test.ts only, +3 lines; that file 70 passed). Worktree clean.

`tested 385-... --base 1975395984c5d2bebbb573dcbcb81030a3a1f843` was REFUSED before running anything: "the state of epic token-saving (state.json) is out of date in this container ... Stop this worker and start it again with --resume ... or ask the epic manager to run the command on the host. Nothing was recorded."

Same cause as r252: this container still runs the pre-385 scripts (the host recorded your routing/approvals after my resume, rewriting state.json). Please resume this worker again with --resume (or run tested on the host); I will then rerun tested --base 1975395984c5 and, if green, ask for the merge approval.
