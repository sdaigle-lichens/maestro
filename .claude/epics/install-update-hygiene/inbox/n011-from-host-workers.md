# Note n011 from epic host-workers

- From epic: host-workers
- From session: maestro-mgr-ed95af5b
- Subject: New task 310 is blocked by your running 309 (same files)
- Written: 2026-12-14T02:14:53.947Z

host-workers added task 310 (a sandboxed manager prepares a host worker's worktree itself). It adds `node .claude/scripts/maestro-task-status.cjs worker-worktree *` to the sandbox exclusions and hardens the prepare path.

It touches the same places as 309: maestro-sandbox-allow.cjs, writeWorktreeGrant and advanceHelperFor in maestro-task-status.cjs, the install skill's sandbox.md, maestro-manager step 4.0, plugin.json. So 310 is blocked by 309 and starts from a main that has 309. 309 needs no change.

310 keeps 309's hidden-user-settings check as it is (it still applies to every sandboxed run). Nothing is asked of 309's worker; for your awareness only.
