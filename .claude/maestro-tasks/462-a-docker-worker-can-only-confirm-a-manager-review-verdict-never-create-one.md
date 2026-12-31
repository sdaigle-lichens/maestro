# A Docker worker can only confirm a manager review verdict, never create one

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A worker running in a container can currently record a manager review verdict itself. The confirm-only path of `recordReviewVerdict` applies only when the container's view of the epic state is behind the host's; with a fresh view, the container's call creates a new verdict with no manager involved (post-mortem items p056 and p057 of the epic manager-sidebar).

Make every container call confirm-only: it returns the verdict the host recorded for the latest review request, with its note, and otherwise refuses without writing the epic state or a verdict file. The verdict the container passes never matters: when it differs from the recorded one, the recorded one is returned and the command's output says so. That comparison uses the recorded raw verdict, never the effective one: the typed verdict line tells the worker to confirm a capped redirect with `redirect` while its effective verdict is `escalate`, and that is not a mismatch.

- The refusal is true for both a fresh and a stale view: no verdict is recorded yet, only the manager records one, wait for the line that starts `[manager message] Manager review verdict for <task>`, then run the command again. Another manager message, such as the answer to a question, is not a verdict.
- Three instruction texts a container worker reads at the manager review stop say the same (confirm the verdict, never record it; wait for the verdict line by its wording, not for any manager message): the container branch of `reviewDeliveryWords`, `CONTAINER_REQUEST` and `CONTAINER_VERDICT`.
- The manager's host path is unchanged: it records, requires a note for redirect and escalate, applies the redirect cap and types the line into the pane.
- Host workers are out of scope: by documented design either side may record first, and the code cannot tell a host worker from the manager.
- Reverse on purpose the existing test that pins a container recording its own fresh redirect (relay-338-hooks, case (b)). Keep the tests where a container confirms the host's verdict.
- Add one line to the manager's Docker launch instructions (post-mortem item p015): the task file must be committed on the default branch before the launch, because the container works from a worktree of that commit.

Kinds of change: source code including messages in source, instruction text in source, a plugin command script, tests, regenerated plugin libraries and script mirrors, a published skill reference, the project's own skill docs, a patch version bump of the plugin.

Precondition: 457 is merged on `main` (it changes the same runtime files). Its tracker status was already `done` before its merge, so check `git log main` for it, not only the tracker. If it is not merged, stop and tell the manager.

## Acceptance criteria

- [ ] With the container marker set and a fresh epic state holding a review request without a verdict, `review-verdict` with each of on-track, redirect and escalate (with and without a note) exits non-zero, and the epic state file and the verdict files are byte-identical before and after. These tests fail on the code before the change.
- [ ] With a verdict recorded by the host, the container gets that verdict and its note back, with a fresh and with a stale view, also when it passes a different verdict, and types nothing. A verdict that differs from the recorded raw one is reported as different; a capped redirect confirmed with `redirect` returns `escalate` and reports no mismatch.
- [ ] A verdict on an earlier round never confirms a later round's open request.
- [ ] The refusal, the container branch of `reviewDeliveryWords`, `CONTAINER_REQUEST` and `CONTAINER_VERDICT` name the verdict line's own wording, and a test ties that wording to the message the manager's command types, so they cannot drift.
- [ ] The host tests for recording, the required note, the redirect cap and delivery pass unchanged.
- [ ] The manager's Docker launch reference states, before the launch command, that the task file must be committed on the default branch.
- [ ] The review gate doc (maestro-architecture) and the task-queue skill's "Verdicts as files" passage say that a container only confirms, whatever the age of its view.

## Touched surfaces

- apps/maestro/src/core/epics.ts
- apps/maestro/src/core/stop-instructions.ts
- plugins/maestro/scripts/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-epic.cjs, plugins/maestro/scripts/lib/maestro-stop-instructions.cjs (generated)
- .claude/scripts/ mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- plugins/maestro/skills/maestro-manager/references/docker-workers.md
- apps/maestro/test/core/: relay-338-hooks, containerized-gaps-191, stop-instructions-373, manager-review-protocol tests
- .claude/skills/task-queue/SKILL.md ("Verdicts as files"); its docker-workers and epics sub-concepts only if a sentence there is wrong
- .claude/skills/maestro-architecture/sub-concepts/review-gate.md
- Order: after 457 is merged (same runtime files, generated libs and docker-workers.md)
- parallel OK with 460 (shared: plugin version, task-queue skill): whoever merges second rebases and bumps again

## Blocked by

- `457-agent-hand-offs-and-docker-merges-stop-needing-a-manual-fix.md`
