# The test step tests every change the builder lists, or says why a row is untested

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem p074. The builder lists each output another actor reads (its consumers table). The test step's handoff template to the reviewer lets it mark a row 'untested', while this repository's reviewer checklist treats a row marked untested, with no run of the reviewer's own, as a FAIL to test. Only the reviewer sees that rule, so in 385 the test step openly marked a builder change untested and the reviewer sent it back for a second test round. The user decided: the published template asks for a test for each row, or 'untested: <reason>', without claiming a reviewer verdict; only this repository's own test agent gets the rule that an untested row is a reviewer FAIL unless the reviewer runs it itself, worded to match the checklist. Edit the seeded test-to-reviewer template's body and move its previous text into the seed history (PRIOR_SEEDS), so existing installs' rendered copies update; refresh this repository's rendered copy. Handoff seed source, its tests, agent text, plugin.json patch bump.

## Acceptance criteria

- [ ] The published test-to-reviewer template asks for a test for each consumers row or 'untested: <reason>', and claims no reviewer verdict
- [ ] The previous template body is in PRIOR_SEEDS, and a test shows an existing install's unmodified rendered copy updates
- [ ] This repository's .claude/agents/test.md says every builder consumers row and listed behaviour needs a test before the hand-off, and that an untested row is a reviewer FAIL unless the reviewer runs it itself, matching maestro-review-checklist
- [ ] Handoff seed tests updated; plugin.json patch bumped; full verification at the landing

## Touched surfaces

- apps/maestro/src/core/handoff-seeds.ts (TEST_TO_REVIEWER, PRIOR_SEEDS)
- .claude/handoffs/test/reviewer.md (rendered)
- .claude/agents/test.md (project fork; may be the user's hand)
- tests
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with all; the later merge brings main in and re-bumps the version

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q049 (2026-12-21T18:20:28.243Z)

Question:

> Maestro command blocked: the worktree step of task 389 cannot run.
>
> Command (run alone, from the worker container):
>   node /home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs --project /home/superadmin/gits/maestro worktree "389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md"
>
> Output (exit 1, nothing changed):
>   worktree stopped before any git step: /home/superadmin/gits/maestro/.git/config.lock is a leftover empty, read-only file; it is most likely a sandbox placeholder left on disk. While it exists every git command that writes .git/config fails ("could not lock config file").
>   Suggested fix (host): ! rm -f '/home/superadmin/gits/maestro/.git/config.lock'
>
> The task is claimed and the Backend workflow recorded; the worktree /home/superadmin/gits/maestro-task-389 already exists on branch task-389 at 2f4a5ddf. I have dispatched nothing.
>
> Needed from you: either remove the lock on the host (if no git command is running there) so I can re-run the worktree command, or tell me to proceed in the existing worktree without it. Unanswered, I keep waiting and dispatch nothing.

Answer:

> The user removed /home/superadmin/gits/maestro/.git/config.lock on the host (the manager's long-running watch, now stopped, was the likely cause). Re-run your worktree command now, alone, and continue. If it stops on the lock again, report it with the output; do not proceed without the worktree step.

### q051 (2026-12-21T18:37:40.355Z)

Question:

> Task 389: @test passed (HANDOFF success); the hook routes to @reviewer. One known failing test blocks it under the orchestrator rule "any known failing test blocks every reviewer step and commit".
>
> Failing: pnpm --filter maestro exec vitest run test/core/parity.test.ts → 42 passed, 2 failed. Cause: this repo's .claude/scripts/lib mirrors of maestro-session.cjs and maestro-handoff-defaults.cjs are stale after the builder's `just plugin-libs` rebuild. The fix is `pnpm refresh:runtime`, which a containerized worker must never run; .claude/scripts is also write-denied here, so I will not copy the libs by hand.
>
> Everything else is green: typecheck, lint, 145 tests across the 5 affected files, plus the new test-reviewer-389(-artifacts) files (13/13).
>
> Needed from you, one of:
> (a) have the host run, in the task worktree: ! cd /home/superadmin/gits/maestro-task-389 && pnpm refresh:runtime  — then I re-run parity and dispatch @reviewer;
> (b) tell me to dispatch @reviewer now with parity recorded as a landing-time item (refresh at the landing), which the orchestrator rule otherwise forbids.
> Unanswered, I hold and dispatch nothing.

Answer:

> Option (a): the user ran pnpm refresh:runtime in /home/superadmin/gits/maestro-task-389 on the host. Re-run test/core/parity.test.ts; when it is green, dispatch @reviewer. If it is still red, report the output and hold.
