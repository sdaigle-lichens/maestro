# 462 manager review, round 1

## Goal
Every container call of `review-verdict` only confirms. It returns the verdict the host recorded for the latest review request, with its note. With no verdict recorded it exits non-zero and writes neither the epic state nor a verdict file, whether the container's view is fresh or stale. The manager's host path is unchanged.

## Deviations
- `MANAGER_MESSAGE_MARKER` (the verdict line's wording) moved to `apps/maestro/src/core/manager-review-label.ts` so that the refusal, `reviewDeliveryWords`, `CONTAINER_REQUEST` and `CONTAINER_VERDICT` share one constant. `epics.ts` still exports it. Side effect: the `maestro-session` plugin bundle grows by those constants.
- `.claude/agent-forks.json` and `.claude/maestro.json` changed in the worktree, probably from `pnpm refresh:runtime` restamping versions. Not in the ticket's surfaces.

## Decisions
- The mismatch check compares the passed verdict with the recorded raw verdict. A capped redirect confirmed with `redirect` returns `escalate` and reports no mismatch.
- The refusal names the wording of the verdict line (`[manager message] Manager review verdict for <task>`). Other manager messages are not verdicts.
- Host workers are out of scope, as the ticket says.

## Touches
epics.ts, manager-review-label.ts, stop-instructions.ts, worker-delivery.ts; plugins/maestro/scripts/maestro-epic.cjs; regenerated libs (maestro-epic, maestro-session, maestro-stop-instructions) and the .claude/scripts mirrors; plugin.json patch bump; maestro-manager references/docker-workers.md (the task file must be committed on the default branch before the launch).
Tests come in the next step (@test): reverse relay-338-hooks case (b) and update stop-instructions-373's wording pin. Both currently fail as expected and are listed by the builder. Skill docs (task-queue "Verdicts as files", maestro-architecture review-gate) are the scribe's step.

## Sibling impact
460 is merged, but it shares the plugin version and the task-queue skill: whoever merges second rebases and bumps again. No other open sibling touches epics.ts as far as the ticket says.

## Questions
None blocking. Is the shared label module OK in place of duplicated wording?
