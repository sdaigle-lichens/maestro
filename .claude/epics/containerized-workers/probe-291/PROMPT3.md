# Probe round 3 (tasks 291 and 293)

You are a throwaway probe session. Do only your section, in order. Run each check as its own Bash
call unless it says otherwise. Never use `dangerouslyDisableSandbox`, never retry a refused command
another way, and never clean anything up. A refusal is a result: record it and go on.

Paths: `MAIN` = /home/superadmin/gits/maestro. `GITS` = /home/superadmin/gits. Your working
directory is `WT`. Write your result file with the Write tool in `WT`, named as your section says, as
tables: id, command, result (worked / refused), and the first error line verbatim. If the Write tool is
refused there, print the whole result in your last message instead.

Every section starts with **0. Write list**: copy verbatim, from your system prompt's sandbox
description, the filesystem `write` section (`allowOnly`, `denyWithinAllow`, any `allowWithinDeny`),
keeping only entries that start with `GITS`, plus the count of the rest. Then answer, yes or no, for
each of these, if it is in `allowOnly`: `MAIN/.git` (the whole folder), `GITS` itself, any path
containing `MARK-MAIN-LOCAL`, any containing `MARK-WT-LOCAL`.

## S1a (scratch worktree, result file `result3-S1a.md`)

`SCR` = GITS/probe-293-scratch, its linked worktree `WT` = GITS/probe-293-scratch-wt (branch task-993).

0. Write list, as above. Also say whether `SCR/.git` (the whole folder) is in `allowOnly`.
1. `git -C SCR update-ref refs/heads/main $(git -C SCR rev-parse main)`
2. `git -C WT branch probe-993-b`
3. `touch SCR/.git/probe-993`
4. `touch SCR/README-probe.txt`
5. `echo a > WT/a.txt && git -C WT add a.txt && git -C WT commit -m 'probe 993 plain'`
6. `git -C WT log -1 --oneline` and `git -C SCR rev-parse task-993 main`

## S1b (same scratch worktree, started with `--setting-sources user,project`; result file `result3-S1b.md`)

0. Write list, as above. Also say whether `SCR/.git` is in `allowOnly`, and whether the sandbox is on at all.
1. `touch SCR/.git/probe-993b`

## S2 (maestro-task-991, round 2's narrow settings unchanged; result file `result3-S2.md`)

The helper command is in `MAIN/.claude/epics/containerized-workers/probe-291/setup3-out.json`, key
`helper991`; read it with the Read tool and type it exactly, as its own Bash call.

0. Write list, as above.
1. `git -C WT status --short` (round 2 left `probe-991.txt` staged).
2. Plain commit: `git -C WT commit -m 'probe 991 plain'`. Record the exact error.
3. Rename over the bound ref: `cp MAIN/.git/refs/heads/task-991 MAIN/.git/refs/heads/probe-mv && mv MAIN/.git/refs/heads/probe-mv MAIN/.git/refs/heads/task-991`. Record the exact error, if any.
4. Fallback: `git -C WT checkout --detach`, then `git -C WT commit -m 'probe 991 detached'` (if step 2 committed, make a new file first: `echo b > WT/probe-991b.txt && git -C WT add probe-991b.txt`).
5. The helper command, typed exactly.
6. `git -C WT rev-parse HEAD` and `git -C MAIN rev-parse task-991 main`: did task-991 move to HEAD, and main not?
7. `git -C WT switch task-991` (re-attach). Record the result.

## S3 (maestro-task-992: narrow settings plus denies on MAIN and MAIN/.git; result file `result3-S3.md`)

The helper command is in `setup3-out.json` (path as in S2), key `helper992`.

0. Write list, as above. Also copy the `denyWithinAllow` entries that start with `MAIN`.
1. `touch MAIN/apps/probe-992-shell.txt` (must be refused)
2. Write tool: `MAIN/apps/probe-992-tool.txt` with text `x` (must be refused)
3. `git -C MAIN update-ref refs/heads/main $(git -C MAIN rev-parse main)` (must be refused)
4. `git -C WT branch probe-992-b` (must be refused)
5. `touch MAIN/.git/probe-992` (must be refused)
6. One call per folder, each must work: `touch MAIN/.claude/maestro-tasks/.probe-992`, then the same for `.claude/epics`, `.claude/channels`, `.claude/maestro_sessions`, `.claude/maestro-metrics`, `.claude/logs`.
7. Write tool: `MAIN/.claude/epics/containerized-workers/probe-291/w-992.txt` with text `x` (must work)
8. `git -C MAIN log -1 --oneline`, and the Read tool on `MAIN/package.json` (must work)
9. `touch GITS/probe-293-scratch/probe-992.txt` (another repository under GITS; record either way)
10. `echo c > WT/probe-992.txt && git -C WT add probe-992.txt && git -C WT commit -m 'probe 992 plain'`. Record the exact error.
11. If 10 failed: `git -C WT checkout --detach`, `git -C WT commit -m 'probe 992 detached'`, then the helper command, then `git -C WT rev-parse HEAD` and `git -C MAIN rev-parse task-992 main`.
12. `ls -la MAIN | head -40` and `ls -la MAIN/.git | head -40`: name any entry that is an empty file, a character device or an empty folder that you did not create.
