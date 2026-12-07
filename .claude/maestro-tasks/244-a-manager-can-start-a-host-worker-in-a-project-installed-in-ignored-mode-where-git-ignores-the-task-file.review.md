# Task 244, direction review, round 1

## Fallback to human review

Task 244 belongs to no epic, so there is no manager to ask.

Decided by the user's answer: Approve.

## Goal

A host worker can be started in an ignored-mode project: `worker-worktree` copies the ignored task file into the new worktree, and `ready` says it will.

## Deviations

- `worker-worktree` also copies the ignored `.claude` scripts, skills, agents, commands, rules, hooks, handoffs, reports and `settings.json`, not only the task file. Without them a worker in an ignored-mode worktree could not run any Maestro command. The queue, epics, channels and session state are never copied.
- Two unrelated tests (`fallback-delivery-223`, `worktree-note-docker-223`) were made independent of the user id. You approved this.

## Decisions

- A copy already in the worktree is never refreshed from the main checkout.
- Edits to copied `.claude` files are lost when the worktree is removed.

## Touches

- `apps/maestro/src/core/`: `worktree-footprint.ts`, `epics.ts`, `plugin-entries/maestro-session.ts`
- `plugins/maestro/scripts/`: `maestro-task-status.cjs`, `maestro-epic.cjs`, `lib/` bundles
- `.claude/scripts/` mirrors and `.claude/maestro.json` runtime version
- `maestro-manager` skill, `task-queue` epics sub-concept
- Plugin version 0.16.30 to 0.16.31

## Sibling impact

Tasks on the plugin version, libs and mirrors, and tasks 235 and 238 on the `maestro-manager` skill: whoever merges second rebases.

## Questions

Is copying the ignored `.claude` runtime, beyond the task file, the direction you want?

## Not yet verified (the test step covers it)

- No new tests for task 244 yet.
- `ready`'s new line and `report` from an ignored-mode worktree have never been run.
- No live Claude session has been started in such a worktree.

## Verified

Uncommitted working tree on top of `97f7c5f`: `just verify` green (6081 passed, 14 expected fail, 1 skipped) and the parity test passes, as reported by the backend agent.
