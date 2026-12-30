# Round 2: direction review of task 447

## Goal
The manager removes a merged host worker's worktree and branch itself, with the exempt `finish-worker`, once you have confirmed that the session is stopped.

## Did
- @backend, round 1: the exempt form accepts a finished, merged host worker. The plain form names the exempt command when it cannot remove the worktree or branch. `add-worker` clears `finished_at`. Skill texts, generated libs, mirrors and the version (0.16.189) are updated.
- @backend, round 2: only test files changed.

## Corrections since the last round
The 3 tests that pinned the old behaviour now check the new rule: 1 in `finish-worker-exempt-330.test.ts`, 2 in `worktree-teardown-284.test.ts`.

## Deviations
- Stricter than the task: the exempt form also refuses a host worker when the `state.json` of any epic or task scope cannot be read.
- `worktree-teardown.ts` and `plugin-entries/maestro-session.ts` also changed; the task did not list them.

## Decisions
- A host worker is checked against its own epic record and the launch record. An earlier finished Docker worker with no launch record does not block it.
- `worker-delivery.ts` and `epics.ts` were not split.

## Risks
- A host worker relaunched without being recorded again with `add-worker` still counts as finished, so the exempt form would accept it.
- The plain `finish-worker`, run outside the sandbox, still does not check for another unfinished worker on the same task (unchanged).
- The command's refusal of an unfinished host worker has no automated command-line test yet. It is handed to @test.

## Touches
20 files in round 1 (core, plugin script, generated libs and mirrors, manager skill and references, sandbox reference, versions), plus the 2 test files.

## Sibling impact
Task 437 may land in either order. The later one brings in main; shared files are the generated libs, `plugin.json`, `plugin-entries/maestro-epic.ts` and the task-queue notes.

## Verified
- Uncommitted tree 8a9e43e9 on commit 195bfbf5: type check, lint and format check pass; affected tests 7846 passed, 0 failed, 45 skipped. Reported by @backend.
- Full verification left to the landing.
- Still to do: the 21 sandbox-skipped tests (your line, at the landing), and the plugin version check again after the commit.

## Fallback to human review
The epic check printed nothing and exited 0, so the task is in no epic and has no manager to check the direction.

## Questions
Is the direction right, including the stricter refusal and the relaunch risk?
