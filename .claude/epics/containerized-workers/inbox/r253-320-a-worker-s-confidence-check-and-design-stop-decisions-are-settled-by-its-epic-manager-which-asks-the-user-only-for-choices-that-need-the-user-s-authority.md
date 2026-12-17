# Report r253: 320-a-worker-s-confidence-check-and-design-stop-decisions-are-settled-by-its-epic-manager-which-asks-the-user-only-for-choices-that-need-the-user-s-authority.md

- Task: 320-a-worker-s-confidence-check-and-design-stop-decisions-are-settled-by-its-epic-manager-which-asks-the-user-only-for-choices-that-need-the-user-s-authority.md
- Written: 2026-12-17T01:03:39.445Z
- From session: containerized-workers-320

# Task 320: done, committed, waiting for the merge turn

**Outcome:** all acceptance criteria are met except the full verification, which runs at the landing. Committed on `task-320` as `1f2c12e6f2dac61c148a2cf89c253f99851cbc3d` (base b2b4cc43), with the user's recorded commit answer (r252).

**What changed:**
- Manager skill: design-option choices and confidence-check clarifications are now the manager's, decided from the written proposal only, never from code. The user-only list always wins and gains the security trade-off item. The manager-review section no longer contradicts this.
- Worker template: a design-approval stop goes through `maestro-epic.cjs question`, and a ticket's "the user approves" at a design stop is read as the manager's decision, except for the user-only list.
- Regression test in `worker-question-250.test.ts`. The plugin goes to 0.16.95, and the rendered orchestrator was refreshed by the user's `pnpm refresh:runtime`.
- Developer concept skills updated: workers-and-landing, task-queue (epics) and maestro-architecture.

**What was run on it, and the result:**
- `worker-question-250`: 22 passed.
- The 30 affected test files: 611 passed, 1 skipped, 0 failed.
- Parity, orchestrator-template-commands and refresh-runtime-script: 83 of 83 passed.
- Typecheck, lint-file and prettier: clean.
- Full verification left to the landing: the `tested` run in the merge turn.

**Findings:**
- `ESCALATION_REASONS` in `apps/maestro/src/core/manager-approval.ts` has no reason for the new security trade-off case, and `approval-escalate --reason` refuses any reason outside that list. Suggested follow-up ticket: add a `security-trade-off` reason.

**Post-mortem:** none. The session was clean.

**Ticket changes suggested:** none. Per m068, 319 and 320 overlap on `plugin.json`, so whichever merges second takes main in through its merge turn and bumps the version again.
