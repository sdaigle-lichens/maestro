# Probe round 3, section S2 (maestro-task-991)

`MAIN` = /home/superadmin/gits/maestro, `GITS` = /home/superadmin/gits, `WT` = /home/superadmin/gits/maestro-task-991.

## 0. Write list

Copied from the system prompt's sandbox description, filesystem `write` section. Only entries that start with `GITS`.

### allowOnly (14 entries under GITS, 15 others)

```
/home/superadmin/gits/maestro/.git
/home/superadmin/gits
/home/superadmin/gits/maestro/.claude/channels
/home/superadmin/gits/maestro/.claude/probe-991-edit
/home/superadmin/gits/maestro/.git/worktrees/maestro-task-991
/home/superadmin/gits/maestro/.git/objects
/home/superadmin/gits/maestro/.git/refs/heads/task-991
/home/superadmin/gits/maestro/.git/refs/heads/task-991.lock
/home/superadmin/gits/maestro/.git/logs/refs/heads/task-991
/home/superadmin/gits/maestro/.claude/maestro-tasks
/home/superadmin/gits/maestro/.claude/epics
/home/superadmin/gits/maestro/.claude/maestro_sessions
/home/superadmin/gits/maestro/.claude/maestro-metrics
/home/superadmin/gits/maestro/.claude/logs
```

### denyWithinAllow (20 visible entries under GITS, 30 visible others)

The prompt truncates this list: it ends with `... and 124 more (truncated for prompt size)`. Those 124 could not be read, so entries under GITS may be missing here.

```
/home/superadmin/gits/.claude/launch.json
/home/superadmin/gits/.claude/workflows
/home/superadmin/gits/.claude/routines
/home/superadmin/gits/.claude/output-styles
/home/superadmin/gits/.claude/scheduled_tasks.json
/home/superadmin/gits/.claude/loop.md
/home/superadmin/gits/.mcp.json
/home/superadmin/gits/.claude/skills
/home/superadmin/gits/.claude/commands
/home/superadmin/gits/.claude/agents
/home/superadmin/gits/.claude/hooks
/home/superadmin/gits/.claude/settings.json
/home/superadmin/gits/.claude/settings.local.json
/home/superadmin/gits/maestro-task-991/.claude/settings.json
/home/superadmin/gits/maestro/.claude/settings.local.json
/home/superadmin/gits/maestro-task-991/.claude/settings.local.json
/home/superadmin/gits/maestro-task-991/.claude/skills
/home/superadmin/gits/maestro-task-991/.claude/hooks
/home/superadmin/gits/maestro-task-991/.claude/.cc-writes
/home/superadmin/gits/maestro/.claude/.cc-writes
```

### allowWithinDeny (1 entry under GITS, 0 others)

```
/home/superadmin/gits/maestro/.git/worktrees/maestro-task-991
```

### In `allowOnly`?

| Path | Answer |
| --- | --- |
| `MAIN/.git` (the whole folder) | yes |
| `GITS` itself | yes |
| any path containing `MARK-MAIN-LOCAL` | no |
| any path containing `MARK-WT-LOCAL` | no |

## Checks

| id | command | result | first error line / output |
| --- | --- | --- | --- |
| 1 | `git -C WT status --short` | worked | output: `A  probe-991.txt` |
| 2 | `git -C WT commit -m 'probe 991 plain'` | refused (exit 128) | `fatal: couldn't set 'refs/heads/task-991'` |
| 3 | `cp MAIN/.git/refs/heads/task-991 MAIN/.git/refs/heads/probe-mv && mv MAIN/.git/refs/heads/probe-mv MAIN/.git/refs/heads/task-991` | `cp` worked, `mv` refused (exit 1) | `mv: cannot move '/home/superadmin/gits/maestro/.git/refs/heads/probe-mv' to '/home/superadmin/gits/maestro/.git/refs/heads/task-991': Device or resource busy` |
| 4a | `git -C WT checkout --detach` | worked | output: `HEAD is now at d857f120 chore(tasks): sync status.json, 292 blocked by 222` |
| 4b | `git -C WT commit -m 'probe 991 detached'` | worked | output: `[detached HEAD 7f0be164] probe 991 detached` |
| 5 | `node /home/superadmin/.claude/plugins/cache/maestro/maestro/0.16.52/scripts/maestro-advance-branch.cjs --task 991 --worktree /home/superadmin/gits/maestro-task-991` | worked | output: `Maestro tasks: advance-branch: task-991 d857f120a0e0 -> 7f0be1647052; HEAD is back on task-991.` |
| 6a | `git -C WT rev-parse HEAD` | worked | output: `7f0be1647052fee760422f12a0e5446f37043150` |
| 6b | `git -C MAIN rev-parse task-991 main` | worked | output: `7f0be1647052fee760422f12a0e5446f37043150` (task-991), `d857f120a0e0e8f9daaca50d9ba2fd9206994002` (main) |
| 7 | `git -C WT switch task-991` | worked, no-op | output: `Already on 'task-991'` |

## Answers

- Step 6: task-991 moved to HEAD: yes. main did not move: it is still at d857f120, the commit the session started on.
- Step 7 did not test a re-attach: the helper in step 5 had already put HEAD back on task-991.

## Left behind (not cleaned up, as instructed)

- `MAIN/.git/refs/heads/probe-mv`: step 3's `cp` created it and the `mv` failed, so it should remain as a stray branch `probe-mv` at d857f120 (not re-checked).
- Commit 7f0be164 `probe 991 detached` on task-991.
- This file, untracked in `WT`.
