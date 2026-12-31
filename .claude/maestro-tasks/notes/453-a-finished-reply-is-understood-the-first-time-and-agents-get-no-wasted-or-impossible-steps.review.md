# Manager review — 453 (round 1)

## Goal
Agents read a finished reply right the first time and aren't given wasted or impossible steps. The ticket has 10 parts (payload notes, blocked vs not finished, skipping build steps, who to ask, builder-listed broken tests, cold-review command, Refactor route, stale texts, ticket binds builder, blocker defined).

## Deviations
- Part 5: `PATHS_ONLY_PAYLOAD` in `apps/maestro/src/core/step-names.ts` was changed, a file not in the touched surfaces. Every paths-only overlay now gets a `broken_tests` path, and the old four-path overlay is kept as the generator's own.
- The template has to stay under its byte cap, so it only points to `runtime routing` for the listed-tests exception. The rule that a reviewer SUCCESS whose doubts state a confirmed defect is not a pass lives only in `runtime routing`. The template's `blocked` line is unchanged, and the new check is in `stop blocked`, the injected text, the gate, the stop judgement and the task-status line.
- Part 7 (Refactor workflow):
  - The builders' "printed cold-review / printed skip" labels are new wording, as the ticket asks.
  - The frontend cold-review edges (FAIL and re-review) are new.
  - The re-review edges after the final review go beyond the ticket's list.
- `.claude/handoffs/frontend/reviewer--cold-review.md` is a new generated file.

## Decisions
- Builder-listed broken tests (3 groups, with reasons) go to @test through the channel.
- No new tests yet; writing them is @test's job.

## Touches
handoff-label.ts, handoff-check.ts, handback-gate.ts, next-action.ts, stop-instructions.ts, runtime-instructions.ts, step-names.ts; maestro-task-status.cjs, maestro-inject-agent-context.js; maestro SKILL.md template and project copy; the reviewer, test, backend, frontend, mobile and infra agents; manager reports.md; .claude/maestro.json; the generated cold reviewer and handoffs; the plugin libs; the plugin.json patch bump.

## Sibling impact
- Parity and the worktree-merge mirror check need a host run of `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-453 refresh:runtime`. Please arrange it.
- Affected tests: 4989 passed and 8 failed. All 8 failures are expected and were listed by the builder.

## Questions
- Are the extra re-review edges in the Refactor workflow acceptable, or should they be removed?
