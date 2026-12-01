# Review 207 — epic badge in the Maestro tasks list (direction check)

## Fallback to human review

Task 207 belongs to no epic, so there is no manager to check direction; this stop runs as a human review.

## Goal

Show each task's epic slug as a small badge beside the status and claim badges, in the task list rows and in the selected task's detail header. No epic: nothing rendered.

## Changed

- `apps/maestro/src/renderer/src/components/epic-badge.tsx` (new): `EpicBadge`, renders the slug or nothing.
- `apps/maestro/src/renderer/src/routes/maestro-tasks.tsx`: `EpicBadge` beside `StatusBadge` in each row (`task.epic`) and in the detail header (`active.epic`).
- `apps/maestro/test/renderer/epic-badge.test.ts` (new): renders with an epic, `undefined` and an empty string; pins both placements at source level.

## Did

- @frontend: implemented the above in worktree `/Users/samueldaigle/Documents/gits/maestro-task-207`, uncommitted.

## Deviations from the ticket

- The badge lives in its own component file instead of inside `maestro-tasks.tsx`, so the test can render it without importing the route. The ticket listed only the route as a touched surface.
- The route itself is not rendered in a test (no jsdom); placement is checked on the source text.

## Decisions

- Reads only `MaestroTask.epic`; no new IPC call or data source. No plugin change, no version bump.

## Touches

`maestro-tasks.tsx`, new `epic-badge.tsx`, new `epic-badge.test.ts`.

## Sibling impact

None found.

## Questions

None.

## Verified

Not a commit yet: the work is uncommitted in the worktree. @frontend reported `typecheck` and the full app test suite passing (242 files, 4791 tests) on the working tree. @test and @reviewer still run after this stop and own the final verification.
