# Task 460: direction review, round 1

## Goal
When Maestro proposes a fix after a problem, it picks the best place for it by itself, and shows why in one line.

## Changed
12 files edited and 1 added, all text, plus the plugin version (0.16.195).
- New guide: `plugins/maestro/skills/maestro-post-mortem/references/fix-placement.md` (5,227 bytes).
- Pointers to it: post-mortem (217 bytes), manager's post-mortem review (203), team meeting (314), update-workflow and create-workflow (565 each).
- Developer skills: `maestro-architecture`, `task-queue`.

## Did
- backend: wrote the guide, the pointers, the post-mortem's branch for problems already written in a task file, the replacement steps in the team meeting, and the version bump.

## Deviations from the ticket
None contradicts it. Two additions to the past-fix search:
- It also reads `.claude/managed-tasks`, where managers of single tasks keep the same kind of items.
- It skips `.stamps`, whose copies doubled the output.

## Decisions
- The guide puts an automatic check (test, lint rule) before a template line, as the ticket orders. In the replay, a fresh agent may therefore choose a test where you approved a template check for task 456. The replay will show it.
- The team meeting's table of change kinds does not say how to create a rule or edit orchestrator text. The guide mentions orchestrator text only as a trap.

## Touches and sibling impact
Task 457 changes the version and the same two developer skills. Whichever merges second rebases.

## Verified
- Uncommitted work on top of commit `1222e701`.
- Type check, format check and lint: pass.
- Affected tests: not green. 691 passed, 1 failed, 5 skipped.
- Expected failure: `small-fixes-397.test.ts` still checks the old decision-note format, which the ticket changes. The test step updates it.
- Past-fix search: finds tasks 399 and 456 (17 lines, 4,921 bytes) and 21 decided items (10,840 bytes). In an empty folder it prints nothing and exits 0.
- Not done yet: the new wording and link tests, and the replay. Both belong to the test step.
- Full verification left to the landing.

## Fallback to human review
The task is in no epic, so no manager can check the direction. You decide instead.

## Questions
Is this direction right, so that testing and the replay can start?
