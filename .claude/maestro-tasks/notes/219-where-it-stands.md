# Task 219: where it stands (work in progress, committed as is)

Task file: `.claude/maestro-tasks/219-the-user-s-answer-to-a-manager-s-approval-escalation-is-reliably-recorded-and-a-failure-to-record-it-is-visible.md` (main checkout). Branch `task-219`. Epic `containerized-workers`.

## Done
- @backend: the implementation (answer parser accepts more `tool_response` shapes; every marked escalation question now reports in the manager session, failures also as a `systemMessage`; success is reported only after the user-only approval check accepts the record), the `approval-request --unreachable` fallback for a `manager_approval` worker (accepted only with a pending escalation for the exact task, stop and commit), the maestro-manager skill, the architecture hooks doc, plugin version 0.16.5, libs regenerated, `pnpm refresh:runtime` run once by the user.
- @frontend: no UI work needed.
- Manager review m026: on-track. Its direction items 1 to 3 are carried out (the config gate is not the 216 cause; the fallback works for both routes; live-check steps below).

## Not done
- **Tests are unfinished.** The @test agent was stopped. New files: `apps/maestro/test/core/escalation-{answer,fallback,visible}-219.test.ts`, `apps/maestro/test/fixtures/escalation-answer-219/`, `apps/maestro/test/helpers/escalation-219.ts`. Last run: 35 pass, 5 fail, all in `escalation-answer-219.test.ts`:
  - the Reject case expects no `systemMessage`, but the hook sends one saying the user rejected the stop (the test is probably wrong);
  - the "different commit" case expects `NOT APPROVED` and gets `NOT-APPLICABLE` (test setup);
  - three more not diagnosed.
- Full suite (`just test`) not run here. `test/core` showed about 75 failures in other files before (worktree, epic-report, install); they look like task 220 (test env isolation), baseline not proven.
- `parity.test.ts`: re-run after `pnpm refresh:runtime`.
- @reviewer and @scribe skipped at the user's request.
- Root cause of the 216 failure is NOT confirmed live (no real PostToolUse payload captured).

## To continue
1. Fix or correct the 5 failing tests, then run `just verify`.
2. Run @reviewer and @scribe if wanted, then `maestro-task-status.cjs done` and the epic report.
3. Live check after the merge (`pnpm refresh:runtime` first): the manager runs `approval-escalate --task <task.md> --stop commit --commit <sha> --reason user-approval`, asks the printed question with AskUserQuestion (Approve and Reject, no answers), the user picks Approve; the hook adds a message ("Recorded ..." or "NOT recorded: <reason>"); then `approval-check` for the same task, stop and commit must print APPROVED (worker and manager). If it fails, report the hook's reason and keep the quoted response shape as the real fixture. Unblock by having the worker run `approval-request --unreachable` in its own pane.
