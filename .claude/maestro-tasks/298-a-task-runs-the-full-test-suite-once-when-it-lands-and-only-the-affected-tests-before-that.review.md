# 298: done report

Branch `task-298`, based on `09071444`. Not committed yet. Full verification left to the landing.

## Places checked, and what each says now

| Place | Now |
| --- | --- |
| `plugins/maestro/agents/test.md`, `.claude/agents/test.md` | The tests you wrote plus those affected; the full suite only when the orchestrator asks |
| `plugins/maestro/agents/reviewer.md` | Lint, format, affected tests; may cite a run on the same tree; PASS, BLOCKED and "Will Not" say the full suite is left to the landing |
| `plugins/maestro/agents/scribe.md`, `.claude/agents/scribe.md` | `@test` runs the tests its edit affects |
| `plugins/maestro/agents/refactor.md` | Baseline is the tests covering the audited files, not the full suite |
| Other agents (backend, frontend, mobile, infra, plan-reviewer) | Never asked for a full run; unchanged |
| `apps/maestro/.claude/skills/fast-test-suite` | Measures the changed files; the whole suite only for a suite-speed task |
| Test report default and `.claude/reports/test.md` | Affected tests; `full suite: left to the landing` is a valid reason |
| Test to reviewer handoff default and `.claude/handoffs/test/reviewer.md` | Same reason, as a line of `commands_run` |
| `plugins/maestro/templates/maestro/SKILL.md` | The rule, once (Step 3); how a "green full verification" criterion is met; review file, fallback brief and epic report wording; merge without a landing skill (Step 8); no landing at all (Step 4); container refresh |
| `land-the-task` | The four landing cases in one table (section 6); container rows 6, 7 and 9; `VERIFY SKIPPED`; report wording; refresh wording |
| `land-the-task-with-pr` | Follows section 6, so the run is before the push |
| `maestro-manager` | `--suite affected-green`; a left-to-landing report is acknowledged and starts the merge turn; no host run after a Docker merge; accepts a host merge's `VERIFY PASSED` or `VERIFY SKIPPED` |
| `to-maestro-tasks` | One line: a green full verification criterion means the landing run |
| Printed messages (`worker-runtime.ts`, `manager-approval.ts`, `maestro-epic.cjs`, `maestro-task-status.cjs`) | Same wording as above |
| `.claude/rules/*.md`, `CLAUDE.md`, `apps/maestro/CLAUDE.md`, `apps/maestro/.claude/rules` | `auto-lint-format.md` was already updated (`f68eb1c5`); the others only name commands |
| `maestro-architecture`, `task-queue` (landing, epics, task-claims) | Describe the rule, the six cases, the host skip and `affected-green` |
| `.claude/skills/maestro/SKILL.md`, `.claude/scripts/**` | Refreshed from the plugin source; parity test green |

## Deviations from the ticket

- A host task in no epic is verified twice when it lands through `land-the-task`: section 6 runs it, and `merge` runs it again because there is nowhere to record the first run.

## Host check, after the next Docker worker lands

Count the full verification runs in that worker's session log (`just verify`, `pnpm verify`, `just test`, `pnpm test`, and `maestro-task-status.cjs tested`). Expect one: the `tested` run in its merge turn.
