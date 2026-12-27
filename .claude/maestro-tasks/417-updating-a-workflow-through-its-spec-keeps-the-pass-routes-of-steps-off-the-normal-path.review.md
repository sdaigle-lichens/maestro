# Review 1: direction of task 417

## Goal
Updating a workflow through its spec must keep the pass routes of steps off the normal path, such as the cold review's route to `test`.

## Fallback to human review
The task is in no epic (`maestro-epic.cjs of` printed nothing and exited 0), so there is no manager to review it.

## Changed
- `workflow-spec.ts`, `contracts.ts`: the new route form, the refusals and the report of removed routes
- `team-meeting.ts`: pass routes in the workflow listing
- `maestro-workflow-spec.cjs`: spec file validation
- The `create-workflow` and `update-workflow` skills
- Plugin version 0.16.169 to 0.16.170, the rebuilt libs and their `.claude` copies

## Did
- backend: all of the above. New tests are not written yet; that is the next step.

## Deviations from the ticket
- Added: an update keeps the stored id of an existing skill step. Without it, the `Refactor` workflow also lost a position on the round trip.

## Decisions
- `kind: "condition"` is refused: the ticket allows only `success` or no kind.
- A blank condition label is refused. The script accepted one before.
- A second success route is also refused for a step off the normal path.
- Pointing a pass route at another step reports the old route as removed.

## Sibling impact
Task 416 is already merged. No other task is affected as far as known.

## Verified
On uncommitted changes over commit d5215368, after `pnpm refresh:runtime`:
- type check: passed
- parity, workflow-spec, workflow-spec-cli, team-meeting, team-meeting-hooks and generated-agents tests: 194 passed, 0 failed
- full verification left to the landing

## Questions
None beyond the decisions above.
