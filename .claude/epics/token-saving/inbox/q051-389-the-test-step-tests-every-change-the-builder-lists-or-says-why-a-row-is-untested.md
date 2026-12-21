# Question q051: 389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md

- Task: 389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md
- Question file: /tmp/claude-1000/q389-parity.md
- Written: 2026-12-21T18:37:06.267Z
- From session: token-saving-389

Task 389: @test passed (HANDOFF success); the hook routes to @reviewer. One known failing test blocks it under the orchestrator rule "any known failing test blocks every reviewer step and commit".

Failing: pnpm --filter maestro exec vitest run test/core/parity.test.ts → 42 passed, 2 failed. Cause: this repo's .claude/scripts/lib mirrors of maestro-session.cjs and maestro-handoff-defaults.cjs are stale after the builder's `just plugin-libs` rebuild. The fix is `pnpm refresh:runtime`, which a containerized worker must never run; .claude/scripts is also write-denied here, so I will not copy the libs by hand.

Everything else is green: typecheck, lint, 145 tests across the 5 affected files, plus the new test-reviewer-389(-artifacts) files (13/13).

Needed from you, one of:
(a) have the host run, in the task worktree: ! cd /home/superadmin/gits/maestro-task-389 && pnpm refresh:runtime  — then I re-run parity and dispatch @reviewer;
(b) tell me to dispatch @reviewer now with parity recorded as a landing-time item (refresh at the landing), which the orchestrator rule otherwise forbids.
Unanswered, I hold and dispatch nothing.
