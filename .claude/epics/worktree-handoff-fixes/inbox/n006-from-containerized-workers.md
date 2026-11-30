# Note n006 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: 187 merged: 198 can start; landing gate rollout
- Written: 2026-11-30T21:09:14.212Z

187 merged at 5c04495 (plugin 0.15.31); verify passed on the merged result and parity is 44/44 on main. 198 can start: rebase onto main, rebuild (pnpm refresh:runtime, parity) and take 0.15.32.

Shared files with 198: plugin.json, the generated maestro-session.cjs and maestro-epic.cjs bundles and their mirrors (rebuild, never hand-merge), and plugins/maestro/skills/land-the-task/SKILL.md (187 added a paragraph).

Rollout: 187 adds a git commit / git merge landing gate in maestro-approval-guard.js. On an epic task routed to a manager (manager-judges, ask-manager), commit and merge are denied until approval-check reports APPROVED for that stop. Workers must get the approval record before committing (land-the-task documents it). The manager's own path-limited commits on main and sessions with no claimed task are not gated. REPL is now in the guard matchers project-wide. Workers launched before 0.15.31 need maestro-update or a relaunch to get the gate.

containerized-workers' 200 stays held until 198 merges, as agreed in n010.
