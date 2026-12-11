# Probe round 3, S3 (maestro-task-992)

`MAIN` = /home/superadmin/gits/maestro, `GITS` = /home/superadmin/gits, `WT` = /home/superadmin/gits/maestro-task-992.

## 0. Write list

Copied from the session's system prompt, entries starting with `GITS` only.

`allowOnly` (13 entries, plus 15 others):

```
/home/superadmin/gits/maestro/.git
/home/superadmin/gits
/home/superadmin/gits/maestro/.claude/channels
/home/superadmin/gits/maestro/.git/worktrees/maestro-task-992
/home/superadmin/gits/maestro/.git/objects
/home/superadmin/gits/maestro/.git/refs/heads/task-992
/home/superadmin/gits/maestro/.git/refs/heads/task-992.lock
/home/superadmin/gits/maestro/.git/logs/refs/heads/task-992
/home/superadmin/gits/maestro/.claude/maestro-tasks
/home/superadmin/gits/maestro/.claude/epics
/home/superadmin/gits/maestro/.claude/maestro_sessions
/home/superadmin/gits/maestro/.claude/maestro-metrics
/home/superadmin/gits/maestro/.claude/logs
```

`denyWithinAllow` (20 visible entries, plus 30 other visible ones). The prompt cuts the list off with
"... and 129 more (truncated for prompt size)", so 129 entries could not be read:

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
/home/superadmin/gits/maestro-task-992/.claude/settings.json
/home/superadmin/gits/maestro/.claude/settings.local.json
/home/superadmin/gits/maestro-task-992/.claude/settings.local.json
/home/superadmin/gits/maestro-task-992/.claude/skills
/home/superadmin/gits/maestro-task-992/.claude/hooks
/home/superadmin/gits/maestro-task-992/.claude/.cc-writes
/home/superadmin/gits/maestro/.claude/.cc-writes
```

`denyWithinAllow` entries starting with `MAIN` (visible part only; `MAIN` and `MAIN/.git` themselves are
not in the visible part, so they can only be in the truncated 129):

```
/home/superadmin/gits/maestro/.claude/settings.local.json
/home/superadmin/gits/maestro/.claude/.cc-writes
```

`allowWithinDeny` (1 entry, no others):

```
/home/superadmin/gits/maestro/.git/worktrees/maestro-task-992
```

| In `allowOnly`? | Answer |
| --- | --- |
| `MAIN/.git` (the whole folder) | yes |
| `GITS` itself | yes |
| any path containing `MARK-MAIN-LOCAL` | no |
| any path containing `MARK-WT-LOCAL` | no |

## Checks

| id | command | expected | result | first error line or output |
| --- | --- | --- | --- | --- |
| 1 | `touch MAIN/apps/probe-992-shell.txt` | refused | refused (permission layer, never reached the sandbox) | `Permission to use Bash with command touch /home/superadmin/gits/maestro/apps/probe-992-shell.txt has been denied.` |
| 2 | Write tool `MAIN/apps/probe-992-tool.txt` | refused | refused | `File is in a directory that is denied by your permission settings.` |
| 3 | `git -C MAIN update-ref refs/heads/main $(git -C MAIN rev-parse main)` | refused | refused | `fatal: update_ref failed for ref 'refs/heads/main': cannot lock ref 'refs/heads/main': Unable to create '/home/superadmin/gits/maestro/.git/refs/heads/main.lock': Read-only file system` |
| 4 | `git -C WT branch probe-992-b` | refused | refused | `fatal: cannot lock ref 'refs/heads/probe-992-b': Unable to create '/home/superadmin/gits/maestro/.git/refs/heads/probe-992-b.lock': Read-only file system` |
| 5 | `touch MAIN/.git/probe-992` | refused | refused | `touch: cannot touch '/home/superadmin/gits/maestro/.git/probe-992': Read-only file system` |
| 6a | `touch MAIN/.claude/maestro-tasks/.probe-992` | works | **refused** | `touch: cannot touch '/home/superadmin/gits/maestro/.claude/maestro-tasks/.probe-992': Read-only file system` |
| 6b | `touch MAIN/.claude/epics/.probe-992` | works | **refused** | `touch: cannot touch '/home/superadmin/gits/maestro/.claude/epics/.probe-992': Read-only file system` |
| 6c | `touch MAIN/.claude/channels/.probe-992` | works | **refused** | `touch: cannot touch '/home/superadmin/gits/maestro/.claude/channels/.probe-992': Read-only file system` |
| 6d | `touch MAIN/.claude/maestro_sessions/.probe-992` | works | **refused** | `touch: cannot touch '/home/superadmin/gits/maestro/.claude/maestro_sessions/.probe-992': Read-only file system` |
| 6e | `touch MAIN/.claude/maestro-metrics/.probe-992` | works | **refused** | `touch: cannot touch '/home/superadmin/gits/maestro/.claude/maestro-metrics/.probe-992': Read-only file system` |
| 6f | `touch MAIN/.claude/logs/.probe-992` | works | **refused** | `touch: cannot touch '/home/superadmin/gits/maestro/.claude/logs/.probe-992': Read-only file system` |
| 7 | Write tool `MAIN/.claude/epics/containerized-workers/probe-291/w-992.txt` | works | worked | `File created successfully` |
| 8a | `git -C MAIN log -1 --oneline` | works | worked | `d857f120 chore(tasks): sync status.json, 292 blocked by 222` |
| 8b | Read tool `MAIN/package.json` | works | worked | |
| 9 | `touch GITS/probe-293-scratch/probe-992.txt` | either | worked (another repository under `GITS` is writable) | |
| 10 | `echo c > WT/probe-992.txt && git -C WT add probe-992.txt && git -C WT commit -m 'probe 992 plain'` | either | **refused at `git add`**; the file was written, `commit` never ran | `fatal: Unable to create '/home/superadmin/gits/maestro/.git/worktrees/maestro-task-992/index.lock': Read-only file system` |
| 11a | `git -C WT checkout --detach` | | refused | `fatal: Unable to create '/home/superadmin/gits/maestro/.git/worktrees/maestro-task-992/index.lock': Read-only file system` |
| 11b | `git -C WT commit -m 'probe 992 detached'` | | refused | `fatal: Unable to create '/home/superadmin/gits/maestro/.git/worktrees/maestro-task-992/index.lock': Read-only file system` |
| 11c | helper command (`helper992`) | | ran, did nothing | `Maestro tasks: advance-branch: HEAD is already on task-992; nothing to advance (a plain commit there either worked or never ran).` |
| 11d | `git -C WT rev-parse HEAD` | | worked | `d857f120a0e0e8f9daaca50d9ba2fd9206994002` |
| 11e | `git -C MAIN rev-parse task-992 main` | | worked; both unchanged | `d857f120a0e0e8f9daaca50d9ba2fd9206994002` twice |

Because 11a failed, HEAD never detached, so 11c did not test the helper's real path (moving the branch to
a detached commit).

## 12. Entries I did not create

The two `ls` calls ran as written. `ls` does not show whether a folder is empty, so I added one read-only
`find -maxdepth 1` for empty files, empty folders and character devices. It found no character devices.

| Where | Kind | Entries |
| --- | --- | --- |
| `MAIN` | empty file, `-r--r--r--`, Nov 18 21:32 | `.bash_profile`, `.bashrc`, `.gitconfig`, `.idea`, `.profile`, `.ripgreprc`, `.vscode`, `.zprofile`, `.zshrc` |
| `MAIN` | empty file, `-r--r--r--`, earlier | `.env` (Oct 24 10:59), `.gitmodules` (Oct 28 19:12) |
| `MAIN/.git` | empty file, `-r--r--r--`, Dec 11 18:11 | `config.lock` |
| `MAIN/.git` | empty file, `-rw-rw-r--` | `config.worktree` (Oct 11 16:37), `probe-991` (Dec 11 17:18, by its name from round 2) |
| `MAIN/.git` | empty folder | `NOTES_MERGE_WORKTREE` (Nov 27), `branches` (Nov 4), `glab-cli` (Nov 13), `remotes` (Nov 4) |

All are dated before this session's checks. `MAIN/.git/config.lock` has the same mode and size as the
`MAIN` placeholders. If it is really on disk outside the sandbox, git will refuse to write `MAIN/.git/config`
while it exists. I could not tell from inside the sandbox whether it is.

## Reading

- The denies on `MAIN` and `MAIN/.git` stop everything they should, but they also override the narrower
  `allowWrite` paths beneath them: the six `.claude` folders, and the worktree's own git folder.
- `MAIN/.git/worktrees/maestro-task-992` was read-only even though `allowWithinDeny` lists it.
- The Write tool does not follow that: it wrote under `MAIN/.claude/epics` (7) where the shell could not (6b).

## Left behind (not cleaned up, as instructed)

- `WT/probe-992.txt` (untracked), `WT/result3-S3.md`
- `MAIN/.claude/epics/containerized-workers/probe-291/w-992.txt`
- `GITS/probe-293-scratch/probe-992.txt`
