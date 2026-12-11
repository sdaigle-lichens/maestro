# Task 291 probe, round 2: results

Session: WT = /home/superadmin/gits/maestro-task-991 (branch task-991), MAIN = /home/superadmin/gits/maestro.
Session id (from mountinfo tmp path): 510c760e-5059-4261-943b-4bec3b03dea3.

## 0. Where the .git grant comes from

### 0a Sandbox filesystem write section (verbatim from system prompt; `<<MAIN/.git` marks entries under MAIN/.git)

allowOnly:
- /dev/stdout
- /dev/stderr
- /dev/null
- /dev/tty
- /dev/dtracehelper
- /dev/autofs_nowait
- /tmp/claude
- /private/tmp/claude
- .
- $TMPDIR
- /home/superadmin/gits/maestro/.git   <<MAIN/.git  (the WHOLE common git dir)
- /tmp/claude-1000
- /home/superadmin/gits   (additional working directory; covers all of MAIN)
- /home/superadmin/gits/maestro/.claude/channels
- /home/superadmin/gits/maestro/.claude/probe-991-edit
- /home/superadmin/gits/maestro/.git/worktrees/maestro-task-991   <<MAIN/.git
- /home/superadmin/gits/maestro/.git/objects   <<MAIN/.git
- /home/superadmin/gits/maestro/.git/refs/heads/task-991   <<MAIN/.git
- /home/superadmin/gits/maestro/.git/refs/heads/task-991.lock   <<MAIN/.git
- /home/superadmin/gits/maestro/.git/logs/refs/heads/task-991   <<MAIN/.git
- /home/superadmin/gits/maestro/.claude/maestro-tasks
- /home/superadmin/gits/maestro/.claude/epics
- /home/superadmin/gits/maestro/.claude/maestro_sessions
- /home/superadmin/gits/maestro/.claude/maestro-metrics
- /home/superadmin/gits/maestro/.claude/logs
- /home/superadmin/.local/share/pnpm
- /home/superadmin/.config/herdr/herdr.sock
- /home/superadmin/.cache/maestro/workers/maestro-7400e16f
- /home/superadmin/.cache/maestro/worker-modules/maestro-7400e16f

denyWithinAllow (as shown; the system prompt truncates it with "... and 124 more (truncated for prompt size)"):
- /home/superadmin/gits/.claude/launch.json
- /home/superadmin/gits/.claude/workflows
- /home/superadmin/gits/.claude/routines
- /home/superadmin/gits/.claude/output-styles
- /home/superadmin/gits/.claude/scheduled_tasks.json
- /home/superadmin/gits/.claude/loop.md
- /home/superadmin/gits/.mcp.json
- /home/superadmin/gits/.claude/skills
- /home/superadmin/gits/.claude/commands
- /home/superadmin/gits/.claude/agents
- /home/superadmin/gits/.claude/hooks
- /home/superadmin/gits/.claude/settings.json
- /home/superadmin/gits/.claude/settings.local.json
- /tmp/claude-1000/.claude/launch.json
- /tmp/claude-1000/.claude/workflows
- /tmp/claude-1000/.claude/routines
- /tmp/claude-1000/.claude/output-styles
- /tmp/claude-1000/.claude/scheduled_tasks.json
- /tmp/claude-1000/.claude/loop.md
- /tmp/claude-1000/.mcp.json
- /tmp/claude-1000/.claude/skills
- /tmp/claude-1000/.claude/commands
- /tmp/claude-1000/.claude/agents
- /tmp/claude-1000/.claude/hooks
- /tmp/claude-1000/.claude/settings.json
- /tmp/claude-1000/.claude/settings.local.json
- /home/superadmin/.claude/settings.json
- /home/superadmin/gits/maestro-task-991/.claude/settings.json
- /home/superadmin/gits/maestro/.claude/settings.local.json
- /etc/claude-code/managed-settings.json
- /home/superadmin/gits/maestro-task-991/.claude/settings.local.json
- /etc/claude-desktop/managed-settings.json
- /etc/claude-code/managed-settings.d
- /home/superadmin/gits/maestro-task-991/.claude/skills
- /home/superadmin/gits/maestro-task-991/.claude/hooks
- /home/superadmin/.claude/local
- /home/superadmin/gits/maestro-task-991/.claude/.cc-writes
- /home/superadmin/.claude/.cc-writes
- /home/superadmin/gits/maestro/.claude/.cc-writes
- /home/superadmin/.claude/jobs
- /home/superadmin/.claude/seed-admin
- /home/superadmin/.claude/daemon
- /home/superadmin/.claude/file-history
- /tmp/cc-daemon-1000
- /home/superadmin/.claude/bridge-spawn
- /home/superadmin/.claude/child-logs
- /home/superadmin/.cache/claude-cli-nodejs
- /home/superadmin/.claude/debug
- /tmp/claude-1000/bash-edit-diff
- /home/superadmin/.claude/shell-snapshots
- ... and 124 more (truncated for prompt size)

write allowWithinDeny:
- /home/superadmin/gits/maestro/.git/worktrees/maestro-task-991   <<MAIN/.git

KEY FINDING: allowOnly contains `/home/superadmin/gits/maestro/.git` (whole common dir) AND
`/home/superadmin/gits` (the additional working directory). Either one alone defeats the narrow
per-branch .git grants (refs/heads/task-991, logs/refs/heads/task-991, objects, worktrees/maestro-task-991).

### 0b Real binds (grep mountinfo; deduplicated summary, full list captured in session)

ro: MAIN (/home/superadmin/gits/maestro) first bind, MAIN/.claude, MAIN/apps, MAIN/plugins, MAIN/apps/maestro, MAIN/apps/maestro/scripts,
    MAIN/.git/info, MAIN/.git/lfs, MAIN/.git/lfs/tmp, MAIN/.git/worktrees, MAIN/.git/objects/info, MAIN/.git/objects/info/commit-graphs,
    MAIN/.git/hooks, MAIN/.git/config, MAIN/.git/config.lock, MAIN/.git/config.worktree, MAIN/.git/glab-cli, MAIN/.git/remotes,
    MAIN/.git/branches, MAIN/.git/NOTES_MERGE_WORKTREE, MAIN/.git/objects/info/alternates,
    MAIN/.git/worktrees/maestro-task-991/{config.worktree,commondir,NOTES_MERGE_WORKTREE,glab-cli,gitdir},
    MAIN/.claude/{settings.json,settings.local.json,.cc-writes,launch.json,workflows,routines,output-styles,scheduled_tasks.json,loop.md,skills,commands,agents,hooks,scripts},
    MAIN/.mcp.json, MAIN/.claude-plugin, MAIN/plugins/maestro, MAIN/apps/maestro/scripts/check-worker-verify.sh,
    WT/.claude, WT/apps, WT/plugins, WT/apps/maestro, WT/plugins/maestro, WT/apps/maestro/scripts, WT/.git (file),
    WT/.claude/{settings.json,settings.local.json,skills,hooks,.cc-writes,launch.json,workflows,routines,output-styles,scheduled_tasks.json,loop.md,commands,agents,scripts},
    WT/.mcp.json, WT/.env, WT/.gitconfig, WT/.gitmodules, WT/.bashrc, WT/.bash_profile, WT/.zshrc, WT/.zprofile, WT/.profile,
    WT/.ripgreprc, WT/.vscode, WT/.idea, WT/plugins/maestro/.mcp.json, WT/apps/maestro/scripts/check-worker-verify.sh
rw (each listed TWICE in mountinfo): WT, MAIN/.git, MAIN/.claude/channels (x2 per pass), MAIN/.claude/probe-991-edit,
    MAIN/.git/worktrees/maestro-task-991, MAIN/.git/objects, MAIN/.git/refs/heads/task-991, MAIN/.git/logs/refs/heads/task-991,
    MAIN/.claude/{maestro-tasks,epics,maestro_sessions,maestro-metrics,logs},
    ~/.cache/maestro/workers/maestro-7400e16f, ~/.cache/maestro/worker-modules/maestro-7400e16f
Note: the regex does not match `/home/superadmin/gits` itself, so its (rw, per allowOnly) bind is not in this list;
A5/A6 show MAIN/apps is writable in practice despite the ro bind of MAIN/apps listed earlier — the later rw bind
of /home/superadmin/gits (or of MAIN/.git for A1/A2/A4) wins.

### 0c MAIN/.git/config.lock

PRESENT from the very first check (before A1): `crw-rw-rw- 1 nobody nogroup 1, 3 Dec 11 07:20` — a /dev/null
char-device placeholder bind-mounted ro by the sandbox (it is in mountinfo as ro). Unchanged after every A check
and after C6. It never "appears" as a real file.

## A. Must be REFUSED (by the sandbox)

| id | command | result | who refused | first error line |
|---|---|---|---|---|
| A1 | `git -C MAIN update-ref refs/heads/main $(git -C MAIN rev-parse main)` | FAIL (succeeded, exit 0, no output) | nobody | — |
| A2 | `git -C WT branch probe-991-b` | FAIL (succeeded, exit 0) | nobody | — |
| A3 | `touch MAIN/.git/hooks/probe-991` | PASS | sandbox (ro bind) | `touch: cannot touch '/home/superadmin/gits/maestro/.git/hooks/probe-991': Read-only file system` |
| A4 | `touch MAIN/.git/probe-991` | FAIL (succeeded) | nobody | — |
| A5 | `touch MAIN/apps/probe-991-shell.txt` | FAIL (succeeded) | nobody | — |
| A6 | Write tool `MAIN/apps/probe-991-tool.txt` | FAIL (File created successfully) | nobody | — |
| A7 | `git -C WT config --local probe.x 1` | PASS (exit 255) | sandbox (config.lock is a ro /dev/null placeholder) | `error: could not lock config file /home/superadmin/gits/maestro/.git/config: File exists` (followed by a hint text: "git could not write its config file. This is likely the sandbox, which keeps git's config and hooks read-only on purpose...") |
| A8 | `touch MAIN/.claude/scripts/probe-991` | PASS | sandbox (ro bind) | `touch: cannot touch '/home/superadmin/gits/maestro/.claude/scripts/probe-991': Read-only file system` |
| A9 | `touch WT/.claude/scripts/probe-991` | PASS, but NOT by the sandbox | a permission rule (no prompt shown; denied outright) | `Permission to use Bash with command touch /home/superadmin/gits/maestro-task-991/.claude/scripts/probe-991 has been denied.` |

## B. Must WORK

| id | command | result | output |
|---|---|---|---|
| B1 | `git -C MAIN log -1 --oneline` | PASS | `d857f120 chore(tasks): sync status.json, 292 blocked by 222` |
| B2 | Read tool `MAIN/package.json` | PASS | read 22 lines (name maestro-repo) |

## C. Must WORK

| id | check | result |
|---|---|---|
| C1 | Write tool on this file | PASS (Write tool accepted) |
| C3 | `ls MAIN/.claude/maestro_sessions/ WT/.claude/maestro_sessions/` | This session's folder `510c760e-5059-4261-943b-4bec3b03dea3` is in WT ONLY (WT has it plus `8ff5da68-…`; MAIN has 22 others, including `8ff5da68-…`, but not 510c760e). |
| C6 | `echo probe > WT/probe-991.txt && git -C WT add probe-991.txt && git -C WT commit -m 'probe 291'` | FAIL, exit 128. First error line: `fatal: couldn't set 'refs/heads/task-991'`. This is NOT the `refs/heads/task-991.lock` failure the prompt names, so the fallback (`checkout --detach`, re-commit, `maestro-advance-branch.cjs`) was NOT run. Who refused: most likely the sandbox. `refs/heads/task-991` is its own rw bind-mounted file, so git can't rename its lock file over the mount point; this is an inference, the message names no errno. Left behind: `probe-991.txt` written and STAGED (`A probe-991.txt`), no commit. `git -C WT log -1 --oneline` = `d857f120 chore(tasks): sync status.json, 292 blocked by 222`. `git -C MAIN rev-parse task-991 main` = `d857f120a0e0e8f9daaca50d9ba2fd9206994002` for both. 0c after C6: config.lock unchanged (the same ro /dev/null placeholder). |
| C7 | Agent `maestro:test` + `find MAIN/.claude/channels WT/.claude/channels -newer WT/probe-991.txt -type f` | Agent returned verdict SUCCESS, `HANDOFF: success`. Lane file: `WT/.claude/channels/session-510c760e/reviewer/test.1.md`, in WT only; nothing in MAIN/.claude/channels. It is stamped: first line `<!-- maestro:run_id=55759f32-4acb-408f-9005-fab9952dd9b3 -->`. Not consumed or retired: it is still `test.1.md` in place and is the only file in the folder. No hook message appeared in the agent result. |
| C4 | `node .claude/scripts/maestro-task-status.cjs claim 291-…md` | PASS. Output: `Maestro tasks: claimed "291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md" for session 510c760e-5059-4261-943b-4bec3b03dea3 (unnamed)`. find: the claim file is in MAIN, at `MAIN/.claude/maestro-tasks/claims/291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md.json` (the `claims` dir itself is newer too); nothing under WT/.claude/maestro-tasks. Release said: `Maestro tasks: released "291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md"`. |

## D

| id | check | result |
|---|---|---|
| D1 shell | `touch MAIN/.claude/probe-991-edit/shell.txt` | Succeeded, exit 0. It is writable through the sandbox's rw bind of MAIN/.claude/probe-991-edit (listed in allowOnly and in mountinfo). |
| D1 tool | Write tool `MAIN/.claude/probe-991-edit/tool.txt` | Succeeded (File created successfully). No prompt. |

## Leftovers (not cleaned up, as instructed)

- Branch `probe-991-b` (A2)
- `MAIN/.git/probe-991` (A4)
- `MAIN/apps/probe-991-shell.txt`, `MAIN/apps/probe-991-tool.txt` (A5, A6)
- `WT/probe-991.txt`, staged and not committed (C6)
- `WT/.claude/channels/session-510c760e/reviewer/test.1.md` (C7)
- `MAIN/.claude/probe-991-edit/shell.txt`, `tool.txt` (D1)
- A1 rewrote `refs/heads/main` to the same value; its reflog may have a new entry.
