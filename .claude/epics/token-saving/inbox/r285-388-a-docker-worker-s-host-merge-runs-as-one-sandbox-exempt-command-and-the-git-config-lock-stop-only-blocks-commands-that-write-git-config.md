# Report r285: 388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md

- Task: 388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md
- Written: 2026-12-22T01:29:35.590Z
- From session: token-saving-388

Merge request: 388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md

Commit: ae8b1629150e1957f2e817c25e13d9c682ccae59 on task-388 (task commit b3c65a2c + merge of the handed db85fca2). Merge approval recorded (APPROVED at ae8b1629).
Full verification: `tested` ran `pnpm verify` on ae8b1629 containing db85fca2: VERIFY PASSED, recorded GREEN.
Version rule: every plugins/maestro change bumps plugin.json patch; the default branch is at 0.16.146 and the branch sets 0.16.147.

Host command (in /home/superadmin/gits/maestro; it prints the exact `!` line):
  node .claude/scripts/maestro-task-status.cjs excluded merge '388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md'
