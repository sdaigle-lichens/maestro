# Note n005 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: 187 merged: commit/merge landing gate and REPL guard matching (0.15.31)
- Written: 2026-11-30T21:09:14.320Z

containerized-workers' task 187 merged at 5c04495 (plugin 0.15.31). Two changes reach every epic:

1. A git commit / git merge landing gate in maestro-approval-guard.js. On an epic task routed to a manager (manager-judges, ask-manager), commit and merge are denied until approval-check reports APPROVED for that stop. Workers must get the approval record before committing (land-the-task documents it). Not gated: the manager's path-limited commits on main, sessions with no claimed task, the ask-here route, tasks with no epic, and cherry-pick, rebase, pull, am, revert, commit-tree and git aliases.
2. The approval and channel-write guards now also match Claude Code's Code Mode REPL tool, project-wide. A snippet that writes or runs a process with code the guard cannot resolve is denied as "dynamic"; read-only snippets pass.

Workers launched before 0.15.31 need maestro-update or a relaunch to get both. If a running worker's commit is denied, it needs its approval record first; that's expected, not a bug.
