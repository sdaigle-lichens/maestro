# 342 gap 4: task 338 negative controls, re-run

Scope: the 338 test files (relay-338.test.ts, relay-338-hooks.test.ts, worker-delivery-221.test.ts,
manager-send-326.test.ts, epics-cli.test.ts). No negative-control list exists in the artifacts: the 338
review, notes/338-candidates.md, notes/338-followup-request.md, notes/338-plan-review.md, and the done
report r052 (which only says "negative controls not run against HEAD") name none. The controls are
therefore the 338 cases these files pin down.

Landed commit: 4dc7290e (Merge task-338). Its source and tests were exported with git archive into a
scratch folder (/tmp/claude-501/n338-landed), with node_modules symlinked in. Nothing in the worktree was
changed for this run.

| Control | Command | Expected | Actual |
|---|---|---|---|
| 338 tests on the landed commit | cd /tmp/claude-501/n338-landed/apps/maestro && pnpm exec vitest run test/core/relay-338.test.ts test/core/relay-338-hooks.test.ts test/core/worker-delivery-221.test.ts test/core/manager-send-326.test.ts test/core/epics-cli.test.ts | all pass | 5 files passed, 156 passed / 0 failed |
| Same 338 tests on this worktree (task-342) | cd apps/maestro && pnpm exec vitest run (same five files) | all pass; the 8 intended-change cases updated by 342 still guard the same behaviour | 5 files passed, 187 passed / 0 failed |
| 342 new cases against the landed commit | not run: they import 342-only exports (fileWorkerQuestionsEach, checkWorkerPane, questionGateDenial, partlyFiledQuestionsReason, writeReport refusal), which the landed source does not have, so each file fails to load there | per-case negative control not demonstrated | not demonstrated |

Not demonstrated: a mutation run (breaking one 338 guard in a scratch copy and watching its case fail).
The 342 cases are not shown to fail on the landed code, so the gap 1/2/6 proof rests on the cases passing
here, not on a red run against 338.
