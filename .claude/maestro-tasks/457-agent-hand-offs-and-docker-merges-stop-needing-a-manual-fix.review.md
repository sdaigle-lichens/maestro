# Direction review: task 457

## Goal
Remove five causes of extra rounds or manual fixes: a wrong last line, an out-of-date broken tests list, a refused check, missing packages after a Docker merge, and acceptance criteria without tests.

## Deviations
None reported that contradict the ticket.

## Decisions
- `just affected-tests` is allowed in exactly three forms: alone, `--list`, or `--base <revision>`. `--base=<revision>` and `--list` together with `--base` are refused.
- A receiver's bare name stays unrouted when a condition edge leads to the same agent. So the frontend's `HANDOFF: test` is now refused, as the ticket asks.
- A test payload that was not updated is reported, but does not block the route.
- The hand-back gate already refuses a wrong label on a Docker worker's layout: a test was added, no fix was needed.
- `worker-runtime.ts` (about 3,250 lines) was not split, to keep the guarded change small.

## Touches
76 files: hand-off routing, the confined agents' command guard, the merge turn and the worker launcher in `apps/maestro/src/core`; the plugin scripts and rebuilt libs; the test and reviewer agents; hand-off files; skills and manager references; 7 new test files (one is a helper). Plugin version 0.16.195.

## Sibling impact
Task 456 is already on main with 0.16.194. Main must be merged in before landing, then the libs rebuilt.

## Known limits
- A worker launched with `MAESTRO_WORKER_NO_INSTALL=1` has no store volume: the merge turn's pnpm install would fail there.
- A workspace package added by the merge gets its `node_modules` in the worktree.
- With no plan recorded, an older test payload from the same run may count as updated.
- Upper-case `PNPM_CONFIG_*` is refused in an image fragment, but not in worker secrets.
- No Docker container was run. The gate test does not prove that Claude Code calls the hook in a container; one live check is planned for the first Docker worker after the landing.

## Questions
Is the direction right, known limits included?

## Verified
- Uncommitted work, tree 77332ba9 on commit 04f89028.
- Affected tests: 12299 passed, 0 failed, 49 skipped (21 of them because of the sandbox). Type check, lint and Prettier pass.
- Full verification left to the landing.
- The guard check asks for a cold review: 7 guarded files changed. It runs next.

## Fallback to human review
The task is in no epic (`maestro-epic.cjs of` printed nothing and exited 0), so there is no manager to check the direction.
