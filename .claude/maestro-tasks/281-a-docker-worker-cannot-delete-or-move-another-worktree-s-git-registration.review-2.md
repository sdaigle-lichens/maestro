# Task 281 review brief, Round 2

Round 2. Redirect note (m050): "the agent's own container never gets a writable .git/worktrees, not even on first launch; only a launcher-run step with no agent in it may. The live check can go to the user as host commands." (I could not read the task file's '## Manager direction' section in this container; I acted on the manager's message.)

## Goal
Unchanged: read-only .git/worktrees in the container with only the worker's own admin entry writable, gc.worktreePruneExpire=never, broken-registration report with recovery commands.

## Deviations
- Redirect addressed: the run container never gets a writable .git/worktrees. workerMounts throws if .git/worktrees exists and the own entry is missing. Only prepare/install steps (no agent) pass agentFree:true and may keep it writable while the entry does not exist yet.
- If the entry is still missing after prepare/install (no install, install skipped, prepare failed soft), the launcher runs an agent-free prepare; if the entry is still missing it fails and never starts the agent.
- Live container check not run (no docker here); host commands go to the user.

## Decisions
- agentFree option on MountInput; installFollows option on workerPrepareArgs.

## Touches
worker-runtime.ts, maestro-worker-runtime.cjs (launcher), generated lib, plus round 1 files (worktree.ts, epics.ts, maestro-task-status.cjs, plugin entries, plugin.json 0.16.48).

## Sibling impact
Unchanged from round 1 (256 rebases onto the narrowed mounts).

## Questions
Please confirm the task file's Manager direction matches this summary; I could not read it here.


## Proposed commit (task 281)

Branch task-281 in /home/superadmin/gits/maestro-task-281, base ecb6690f. Verified: `just verify` exit 0 on this tree after the user's refresh:runtime; parity.test.ts and worktree-merge.test.ts pass (61 tests). Criterion 3 (live container check) is owed to the user before the merge.

Message:

```
feat(worker-runtime): a docker worker cannot delete or move another worktree's registration (281)

Mount .git/worktrees read-only and only the worker's own entry writable; the agent container never gets it writable, not even on first launch (agent-free prepare creates the worktree). The own entry is accepted only when its name matches the worktree folder and its gitdir back-points to the worktree. Set gc.worktreePruneExpire=never in the container. maestro-task-status reports a task folder whose .git points to a missing admin dir with recovery commands. Plugin 0.16.48, libs and mirrors regenerated, docs updated.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```

Files staged: every modified and new file listed by git status in the worktree (source, tests, plugin scripts and libs, .claude/scripts mirrors, .claude/maestro.json runtimeVersion, the two skills, scribe-output ast files).
