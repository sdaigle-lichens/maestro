# Report r012: 183-a-handoff-label-tolerates-surrounding-quotes-and-punctuation-and-test-edits-scribe-cannot-make-get-routed-to-test.md

- Task: 183-a-handoff-label-tolerates-surrounding-quotes-and-punctuation-and-test-edits-scribe-cannot-make-get-routed-to-test.md
- Written: 2026-11-27T21:55:21.944Z
- From session: containerized-workers-183

# Report: task 183 (handoff label normalisation and scribe-to-test route)

**Outcome:** done, committed on branch task-183 as `84a95e7`, not merged.

**Verified:** `pnpm verify` ran on commit 84a95e7 in the task worktree: lint and Prettier clean, typecheck green, full suite green (184 test files, 3647 passed, 5 skipped, 0 failed). Parity test (44) green after the user ran `pnpm refresh:runtime` in the worktree.

## What changed
- `lastHandoffLabel` now reads labels through `normalizeHandoffLabel`: straight and curly quotes at the edges and trailing `. , ; : !` are stripped, inner text is kept. The stop hook check, payload routing and hand-back recovery all go through it.
- New condition label `test change needed that scribe cannot make` (`scribe-test-label.ts`). The seed adds a scribe -> test edge to the default, tdd and Tests workflows (not infra-only or Documentation). This repo's `.claude/maestro.json` gets it in default, tdd, Tests, Backend and Frontend.
- Scribe prompt, orchestrator template and `maestro-update` step 8 say when to use it and that custom workflows can add it. Custom workflows are not rewritten.
- Plugin 0.15.19 -> 0.15.20; libs rebuilt, mirrors refreshed; 21 new tests plus one added by @test.

## Findings
- `worktree-deps.test.ts` failed whenever `MAESTRO_WORKER_RUNTIME=docker` was in the environment (fails the same way on clean main 5afafd7). It leaked into the spawned CLI. Fixed in the test file by pinning the env with `pinnedEnv`; it passes with the variable set and unset.
- Reviewer warning: a custom condition label ending in `:` or `!` would no longer match. No shipped label does.
- Not covered by tests: the installer/update offer wording, and a stop hook run against a real SubagentStop transcript.

## Post-mortem
- `pnpm refresh:runtime` was first run in the main checkout, not the worktree, so parity stayed red until it was re-run with the worktree path. Worth stating the worktree path in the first request.
- @test could not write its channel payload from the worktree (classifier denial); the orchestrator wrote it.

## Suggested ticket changes
None. The human review, commit and merge stops are escalated to the user per the manager's verdict.
