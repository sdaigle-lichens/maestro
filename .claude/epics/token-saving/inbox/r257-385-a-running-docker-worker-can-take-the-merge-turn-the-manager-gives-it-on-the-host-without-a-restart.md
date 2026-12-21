# Report r257: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md

- Task: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md
- Written: 2026-12-21T15:59:41.484Z
- From session: token-saving-385

Merge request: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md

Branch task-385 at 40f343e8ace175d0834b715757a3898d395d50b7, merge approval recorded for that commit.
Full verification green on it: tested recorded GREEN, `pnpm verify` exit 0 on 40f343e8ace1 containing the handed 1975395984c5 (log /home/superadmin/gits/maestro/.claude/logs/verify-20261221T155733.log).
Version rule applied: plugins/maestro/.claude-plugin/plugin.json 0.16.143.

Commits: 9df37e49 (385 change), 9bfe8a82 (plugin bump), 749f1264 (merge of 1975395984c5; scribe-output/task-queue.ast.json regenerated), 40f343e8 (epics-cli listing fix, red suite 1 worker-broke).

Host steps after the merge: pnpm refresh:runtime, then parity (pnpm --filter maestro exec vitest run test/core/parity.test.ts), plugin update, then the live check in r250; the restart wording stays until it passes.
