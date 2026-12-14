# Task 313: direction brief (manager review, round 1)

## Goal
A refactor with no behaviour change. The /maestro settings cards share one settings-slice hook and one card frame. The ipc.ts handlers share a project-root helper and a scope helper, and the worker-runtime data and set handlers share a core view builder.

## Deviations
- Six cards use the shared frame but keep their own load and save state: ManagerSpawnCard, ManagerChannelsCard, ManagerPlainQuestionsCard, WorkerImageCard, WorkerSecretsCard and WorkerServicesCard. Their existing renderer tests (manager-spawn-251, manager-channels-249, manager-plain-questions-266, worker-image-262, worker-secrets-285, worker-services-287) check each card's own load and save source lines word for word. Moving the cards onto the hook needs assertion changes beyond imports, which the ticket rules out ("pass with at most import changes"). Each of these cards carries a one-line comment saying why.
- The worker-runtime set handler now replies with the view read back from the saved config instead of echoing the payload. The values are the same, because the save stores exactly those values.
- One assertion in isolation.test.ts was updated to look for the new `requireProjectRoot()` line in the Claude preview handler. It would still have passed unchanged, but it would no longer have checked that handler.

## Decisions
- Shared hook and frame: ProjectTagsCard, SkillListsCard (its read-only list keeps its own load), TaskRoutingCard, WorkerModelCard, OpenClosedManagersCard and WorkerRuntimeCard (the setting only; readiness, rebuild and prune stay its own code).
- Own code, with a comment: ChannelsCard (a read-only list), ForkedAgentsCard and RemovalCard (one-off notices). UncatalogedTagsCard uses only the frame.
- In ipc.ts, requireProjectRoot(viewingRoot?) replaces the 24 inline "No project is open." throws and scopedRoot(projectScoped?) replaces the check in the 7 scoped handlers. The rebuild and prune `noProjectResult` stays as it was, because it returns a result rather than throwing.

## Touches
- apps/maestro/src/main/ipc.ts
- apps/maestro/src/core/worker-runtime.ts and core/index.ts (`workerRuntimeView`)
- apps/maestro/src/renderer/src/utils/settings-slice.tsx (new), components/settings-card.tsx (new), routes/maestro.tsx
- Tests: test/core/worker-runtime-view-313.test.ts (new), test/renderer/settings-slice-313.test.ts (new), test/isolation.test.ts (one assertion)

## Sibling impact
- Task 263 (prune button on /maestro): whichever task merges second moves its card change onto the hook and frame, as the ticket says.
- Task 213: no shared file except possibly core/index.ts.

## Commit proposal (commit stop, after m004 on-track)

Base: 4bd6c582 (branch task-313, worktree /home/superadmin/gits/maestro-task-313). Following the m004 direction, all six remaining cards also moved onto the shared hook, and their six tests were rewritten.

Checks on the uncommitted tree:
- @test: just typecheck exit 0; the unit project (381 files) 7755 passed, 0 failed.
- @reviewer: SUCCESS, no blockers; 390 passed on the affected tests; lint-file and Prettier check clean.
- Full verification left to the landing (step 6 runs `tested`).

Files to stage (by path):
- apps/maestro/src/main/ipc.ts, src/core/worker-runtime.ts, src/core/index.ts
- apps/maestro/src/renderer/src/routes/maestro.tsx, src/renderer/src/utils/settings-slice.tsx (new), src/renderer/src/components/settings-card.tsx (new)
- apps/maestro/test/core/worker-runtime-view-313.test.ts (new), test/renderer/settings-slice-313.test.ts (new), test/isolation.test.ts
- apps/maestro/test/renderer/{manager-channels-249,manager-plain-questions-266,manager-spawn-251,worker-image-262,worker-secrets-285,worker-services-287}.test.ts
- apps/maestro/.claude/skills/maestro-config-model/SKILL.md (2.29), electron-shell-invariants/SKILL.md (2.18), scribe-output/{maestro-config-model,electron-shell-invariants}.ast.json

Proposed message:

    refactor(maestro): shared settings-slice hook and card frame; ipc.ts project-root, scope and worker-runtime view helpers (task 313)

    The /maestro settings cards use one useSettingsSlice hook and one SettingsCard frame.
    ipc.ts gains requireProjectRoot and scopedRoot, and the worker-runtime data and set
    handlers build their reply with core workerRuntimeView. No behaviour change: channel
    names, error texts and returned shapes are unchanged.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## Merge plan (merge stop)

Branch task-313 at 23adbbec (rebased onto main 038b254a). Full verification green on it: `tested`, pnpm verify exited 0 and is recorded GREEN, so the merge skips its own run when the code is identical. Report r015 was sent.

The merge-plan output is MERGE-PLAN READY: 0 commits behind main, merges clean. It has one step:
- STEP 1 merge: `maestro-task-status.cjs merge 313-…md`. It merges --no-ff into main, removes the worktree, deletes the branch and records the landing.

The bookkeeping paths in the main checkout are committed by the merge itself: the epic inbox and state files, status.json, and the 313 and 314 review files. No local change is stashed or set aside.

## Questions
1. Should the six cards whose tests pin their source lines also move onto the hook, with those six tests updated beyond imports to check the shared hook instead? Or do they stay frame-only, as built now, with a follow-up ticket? Built as frame-only, because the ticket's "imports only" wording rules out the test changes.
