# 315 live check: host worker advance of task-315 to a merge commit

Date: 2026-12-14. Worktree `/home/superadmin/gits/maestro-task-315`, branch `task-315`, under Claude Code's
real Linux sandbox (bubblewrap), as the `maestro:backend` subagent of the host worker session.

## Result

- **The advance HOLDS.** The `218` helper moved `task-315` from its tip to a two-parent merge commit made
  on a detached HEAD in the sandbox, and re-attached HEAD.
- **The reset back is REFUSED by the sandbox.** `task-315` still points at the throwaway merge commit.
  The user must restore it (command below). Part 2 was not started.

## Run 1 (earlier): blocked by the landing gate

The first attempt (`git switch --detach; git commit --allow-empty ...`) was refused by the Maestro landing
gate: no recorded user answer for the `commit` stop. Nothing ran. The user then approved the `commit` and
`merge` stops at `038b254a` through the manager session, only for this throwaway check.

## Run 2: commands and output (each alone in its Bash call unless noted)

Before: `git rev-parse task-315` = `038b254aaa312364ee9985deeb67380b7cf95601` (= HEAD = main, clean tree).

1. `git -C /home/superadmin/gits/maestro-task-315 switch --detach`
   → `HEAD is now at 038b254a ...`
2. `git -C /home/superadmin/gits/maestro-task-315 commit --allow-empty -m 'throwaway: 315 live-check side commit'`
   → `[detached HEAD 77f2df49] throwaway: 315 live-check side commit` (side = `77f2df49f272f5983657a8e27fcef1ff02ca2c85`)
3. `git -C /home/superadmin/gits/maestro-task-315 switch --detach 038b254aaa312364ee9985deeb67380b7cf95601`
   → `HEAD is now at 038b254a ...` (with git's "leaving 1 commit behind" warning)
4. `git -C /home/superadmin/gits/maestro-task-315 merge --no-ff --no-edit 77f2df49f272f5983657a8e27fcef1ff02ca2c85`
   → `Merge made by the 'ort' strategy.`
   Merge = `e0559d4b4597e59eae63d1b280bfbf848a6c598a`, parents `038b254a...` `77f2df49...`.
   `git rev-parse task-315` still `038b254a...`.
5. The helper, exactly as listed in `sandbox.excludedCommands`, alone in its call:
   `node /home/superadmin/.claude/plugins/cache/maestro/maestro/0.16.74/scripts/maestro-advance-branch.cjs --task 315 --worktree /home/superadmin/gits/maestro-task-315`
   → `Maestro tasks: advance-branch: task-315 038b254aaa31 -> e0559d4b4597; HEAD is back on task-315.`
6. After: `git rev-parse task-315` = `e0559d4b4597e59eae63d1b280bfbf848a6c598a`,
   `git symbolic-ref HEAD` = `refs/heads/task-315`.

## Reset back: refused by the sandbox

```
git -C /home/superadmin/gits/maestro-task-315 switch --detach 038b254aaa312364ee9985deeb67380b7cf95601 && \
git -C /home/superadmin/gits/maestro-task-315 update-ref -m '315 live-check: restore original tip' refs/heads/task-315 038b254aaa312364ee9985deeb67380b7cf95601 e0559d4b4597e59eae63d1b280bfbf848a6c598a
HEAD is now at 038b254a ...
fatal: update_ref failed for ref 'refs/heads/task-315': couldn't set 'refs/heads/task-315'
exit=128
```

This is the `293` bind-mount failure the helper's header describes: the granted ref file is its own bind
mount, so git cannot rename the lock over it. (The earlier same-value `update-ref` exit 0 was git skipping
a no-op write, as suspected.) The helper is fast-forward only, so it cannot move the branch back either.
No workaround was tried.

State left: HEAD detached at `038b254a` (clean tree); `task-315` at the throwaway merge `e0559d4b`. The
merge adds no file changes (the side commit is empty), but it is a commit on the branch.

The user restores it from outside the sandbox:

```
! git -C /home/superadmin/gits/maestro-task-315 update-ref refs/heads/task-315 038b254aaa312364ee9985deeb67380b7cf95601 e0559d4b4597e59eae63d1b280bfbf848a6c598a && git -C /home/superadmin/gits/maestro-task-315 switch task-315
```

## Do the throwaway approvals cover the later real commit? Yes for the commit stop

From `apps/maestro/src/core/manager-approval.ts` (`findApproval` → `checkApproval`, `stopCommitFor`) and
`plugins/maestro/scripts/maestro-approval-guard.js` (`landingVerdict`):

- There is ONE record per (project, epic, task, stop). It is matched only by commit (`sameCommit`: prefix
  match), stop and task. It has no expiry, no single use and no purpose field. Nothing consumes it when a
  commit is made.
- For the `commit` stop, the commit compared is the task worktree's `HEAD` (`stopCommitFor`).
- So **any `git commit` made while the worktree's HEAD is `038b254a` passes the gate silently** under the
  throwaway approval. That includes the real implementation commit, which will be made from `038b254a`
  once the branch is restored. Right now HEAD is detached at `038b254a`, so this already holds.
- The `merge` stop compares the `task-315` tip. It is `e0559d4b` now, so it is not covered. After the
  restore the tip is `038b254a` again, so a merge-stop call at that tip would pass too. Any real
  implementation commit moves the tip past it first.
- The record cannot simply be re-answered: `approveStop` refuses to record a second user answer "at this
  commit" ("Only a new commit reopens it").

So the real commit does NOT get a fresh approval request by itself. To keep it the user's decision, the
user needs to delete or reject the two throwaway records for task 315 at `038b254a` before the real commit.
Only the user can do that: the records are under `~/.config/maestro/approvals`, which agents cannot
write. Alternatively, the worker deliberately asks again and does not rely on the gate.
