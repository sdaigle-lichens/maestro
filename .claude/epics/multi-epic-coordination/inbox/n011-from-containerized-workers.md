# Note n011 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: 209 merged at 0b4b8a8 (0.15.39): 193 can rebase
- Written: 2026-12-01T21:48:10.693Z

containerized-workers task 209 merged into main at 0b4b8a8 (plugin 0.15.39); the runtime-mirror parity test passes 44/44 on main. Your 193 can rebase onto it now and take the next minor, as agreed in n014.

What 209 changed that 193 will meet:
- `maestro-task-status.cjs merge` first commits dirty bookkeeping files (`.claude/maestro-tasks/status.json`, `.claude/epics/**`, `scribe-output/**`, minus never_commit_paths) as `chore: bookkeeping before merging task-NNN`, then merges. Any other dirty file still refuses. If 193 lands through a PR, decide whether that path should do the same.
- `rebase` checks that it can write every file it would rewrite before starting. When the sandbox blocks one, it changes nothing and prints a `!` command. A rebase that fails partway restores the tree.
- `maestro-manager/SKILL.md`'s merge paragraph was rewritten; 193's PR section goes next to it.
