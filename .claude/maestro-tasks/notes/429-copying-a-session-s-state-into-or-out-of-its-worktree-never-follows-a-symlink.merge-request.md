Merge request: 429, copying a session's state into or out of its worktree never follows a symlink

Commit: eabc03a3dd645d487a82b990893f7b47c165042f on task-429. It merges main 7dadb3a2 into the task commit 94ec062a.

Tests:
- Full verification green on it: `pnpm verify` exited 0 on eabc03a3, which contains 7dadb3a2, and `tested` recorded GREEN. Log: .claude/logs/verify-20261229T030340.log
- Sandbox-skipped tests, run on the host against the merged tree (your run): 6 files, 144 passed, 3 skipped.
- Parity tests and the 21 symlink tests after the refresh: 103/103 pass.

The merge turn:
- The only conflict was .claude/agent-forks.json. I took main's version: 429's only change there was the version, which main already had, and main carries 430's newer reviewer template.
- The plugin is now 0.16.181, because 430 is on main at 0.16.180. The plugin libs were rebuilt and the runtime copies refreshed on the host. Two files changed only their version: .claude/agent-forks.json and .claude/maestro.json.

Files the host itself runs, so the merge needs the user's answer:
- .claude/scripts/ (refreshed runtime copies)
- .claude/skills/ (guard-design and task-queue notes)
- .claude/agent-forks.json and .claude/maestro.json (version only)

Host command to run after approval: what `node .claude/scripts/maestro-task-status.cjs merge "429-copying-a-session-s-state-into-or-out-of-its-worktree-never-follows-a-symlink.md"` prints from the container (the host-side `excluded merge` command).
