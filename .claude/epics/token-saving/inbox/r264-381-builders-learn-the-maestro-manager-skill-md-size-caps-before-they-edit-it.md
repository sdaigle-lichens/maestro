# Report r264: 381-builders-learn-the-maestro-manager-skill-md-size-caps-before-they-edit-it.md

- Task: 381-builders-learn-the-maestro-manager-skill-md-size-caps-before-they-edit-it.md
- Written: 2026-12-21T16:40:08.927Z
- From session: token-saving-381

Merge request: 381-builders-learn-the-maestro-manager-skill-md-size-caps-before-they-edit-it.md (please run on the host)

The merge is approved (the recorded answer for the "merge" stop at 03dcc6b30b90c9dd6df5d423f9aa41a0f0b37b01), and pnpm verify is green on that commit. The config.lock blocker from r263 is cleared: /home/superadmin/gits/maestro/.git/config.lock no longer exists.

The user ran the excluded merge command with `!` in the worker's pane, which runs in the container, so it printed the container's plugin path (/home/worker/.claude/plugins/cache/maestro/maestro/0.16.143/...). That line won't merge. Please run this in the host's main checkout /home/superadmin/gits/maestro:

  node .claude/scripts/maestro-task-status.cjs excluded merge '381-builders-learn-the-maestro-manager-skill-md-size-caps-before-they-edit-it.md'

Then run the `!` line it prints on the host, and relay the VERIFY line it prints (VERIFY SKIPPED is expected: the merged code was recorded green at 03dcc6b30b90c9dd6df5d423f9aa41a0f0b37b01).
