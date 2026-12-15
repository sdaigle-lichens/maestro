# 315: manager review (direction brief, round 1)

## Goal
A host worker whose branch conflicts with the default branch gets the merge turn (as a Docker worker does) instead of the host rebase steps. Precondition proven live: under the real Linux sandbox, the 218 helper fast-forwarded task-315 from 038b254a to a two-parent merge commit e0559d4b made on a detached HEAD (notes/315-live-check.md). The branch was then restored and the throwaway approvals deleted.

## Deviations
- A host worker's merge turn has six steps, not four: commit approval, `git switch --detach`, the exact handed merge, the advance-branch command (sandbox.excludedCommands), `tested --base`, merge approval. The sandbox cannot set the branch ref, so the merge is made detached and the helper fast-forwards the branch. The gate therefore accepts the handed merge in the task's worktree either on task-NNN or on a HEAD detached exactly at that branch's tip.
- "Host task" means a recorded, unfinished host worker (new `isHostTaskWorker` in epics.ts). A task worked in a plain session with no recorded worker keeps the host rebase steps; the published texts say the rebase now applies only to such a task.

## Decisions
- Docker rules unchanged; the host path reads HEAD commit and branch tip only for a host worker.
- approvalRoute untouched: a host worker's commit and merge approvals stay the user's; the merge-turn message to a host worker says so (escalate, never manager-approved).
- The approval guard passes hostWorker only when the bundle exports it (older bundles keep working).
- Host `merge` verify behaviour unchanged.
- Plugin 0.16.81 (314 landed 0.16.80 on main; main is brought in at the landing).

## Touches
merge-turn-gate.ts, landing-plan.ts, epics.ts, plugin-entries/maestro-epic.ts, maestro-task-status.cjs, maestro-epic.cjs, maestro-approval-guard.js, generated lib/maestro-epic.cjs and lib/maestro-session.cjs, plugin.json, skills maestro-manager and land-the-task. Repo skills (workers-and-landing, maestro-architecture, guard-design, task-queue) are the scribe's step.

## Sibling impact
314 (landed) also touched landing-plan.ts and maestro-task-status.cjs: a conflict is expected when main is brought in at the landing; libs rebuilt and the version re-checked then. 289 shares the version, libs and maestro-task-status.

## Questions
- OK that a plain (non-worker) session's conflicting task keeps the host rebase steps?
- The .claude/scripts mirrors need `! pnpm --dir /home/superadmin/gits/maestro-task-315 refresh:runtime` by the user before the parity test.

## Proposed commit (real implementation, on 038b254a)

Stages by name the 32 changed files in /home/superadmin/gits/maestro-task-315 (code, tests, generated libs, .claude/scripts mirrors, .claude/maestro.json runtimeVersion, plugin.json 0.16.81, plugin and repo skills, scribe-output). Message:

    feat(landing): host workers bring in the default branch through a merge turn (315)

    A recorded host worker whose branch conflicts with the default branch gets the
    merge turn instead of host rebase steps: detached merge of the handed commit,
    the advance-branch helper fast-forwards task-NNN, then tested --base. The gate
    accepts the handed merge on task-NNN or on a HEAD detached at its tip while the
    task holds the turn; a host worker's approvals stay the user's. Live check:
    the helper fast-forwards to a merge commit under the real Linux sandbox.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

After this commit: merge main (451b6e78) in, resolve landing-plan.ts / maestro-task-status.cjs, keep 0.16.81, rebuild libs, refresh:runtime, then `tested --base 451b6e78`. That merge is a separate merge stop on the new commit.

## Committed

1ee6872d59067d06c187b0561ac370f923d4f23d (commit stop approved at 038b254a, r038), task-315 advanced by the 218 helper.

## Merge plan (merge stop at 1ee6872d)

In /home/superadmin/gits/maestro-task-315, on a detached HEAD at 1ee6872d (the sandbox cannot set the branch ref): `git merge 451b6e78ada83dc8d5a36cc0fd7cc7111fbe0b28` (main, with task 314). Expected conflicts in landing-plan.ts, maestro-task-status.cjs, plugin.json and the generated libs: keep both changes, version 0.16.81, rebuild libs (`just plugin-libs`), then the user runs refresh:runtime, then commit the merge and advance task-315 with the 218 helper, then `tested --base 451b6e78`. No merge into main here; the landing gets its own merge approval at the final tested commit.

## Proposed commit (merge conclusion, commit stop at 1ee6872d)

`git commit --no-edit` concluding the merge of main 451b6e78 into task-315 (default message "Merge commit '451b6e78…' into HEAD"), on a detached HEAD at 1ee6872d, then the 218 helper advances task-315. Conflicts resolved: plugin.json and .claude/maestro.json runtimeVersion 0.16.81; workers-and-landing SKILL.md stamp 3.9 (both bodies kept); scribe-output/workers-and-landing.ast.json regenerated. `just plugin-libs` produced no change. Checks on the staged tree: typecheck green; 38 affected test files, 862 passed, 3 skipped. Full verification left to `tested --base 451b6e78` after refresh:runtime.

Checks before this commit: typecheck green, affected vitest files green; full verification left to the landing.

## Second merge turn (commit stop at c4de74a1, base 82f60ce8)

Manager-confirmed merge turn. task-315 is at c4de74a1, and `tested --base 451b6e78` is recorded GREEN on it. Main has moved to 82f60ce8: the landing record for 314, an epic chore, and the unattended workers-and-landing 3.9 docs update. Proposed: `git -C <worktree> merge 82f60ce833a38c96176e2040dae8c412c3d3d084`, alone in its call. Expected conflicts: workers-and-landing SKILL.md (the stamp only; resolved to 3.10) and scribe-output/workers-and-landing.ast.json (regenerated). Default merge message. Then `tested --base 82f60ce8`, then the merge approval for the new commit.

## Merge plan (landing onto main, merge stop at f513cf20)

task-315 is at f513cf206381, the merge of main 82f60ce8; that tree passed typecheck and 38 affected test files (862 passed, 3 skipped). merge-plan: READY, BEHIND 0, merges=clean, one step: `maestro-task-status.cjs merge` (sandbox-blocked, so the user runs it with `!`). The user asked to skip the separate refresh and `tested` round. No `tested` record exists for f513cf20, so `merge` runs `pnpm verify` itself on the merged result and reports the VERIFY line. Known gap: scribe-output/workers-and-landing.ast.json is main's side; it needs code-graph 0.3.73 to regenerate it, and it is bookkeeping.
