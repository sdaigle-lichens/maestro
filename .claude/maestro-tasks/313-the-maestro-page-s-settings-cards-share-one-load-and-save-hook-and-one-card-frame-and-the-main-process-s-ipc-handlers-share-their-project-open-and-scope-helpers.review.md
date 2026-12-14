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

## Questions
1. Should the six cards whose tests pin their source lines also move onto the hook, with those six tests updated beyond imports to check the shared hook instead? Or do they stay frame-only, as built now, with a follow-up ticket? Built as frame-only, because the ticket's "imports only" wording rules out the test changes.
