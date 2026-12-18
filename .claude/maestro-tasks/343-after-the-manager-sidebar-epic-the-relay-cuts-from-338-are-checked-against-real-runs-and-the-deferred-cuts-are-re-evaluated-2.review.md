# 343 — manager review brief (round 1)

## Goal
Part 1: check 338's relay items against real runs. Part 2: rank the deferred cuts 1b, #6, O2, O4 and O5 for the user. Build only what the user approves (q012: O5 narrowed to p019).

## Deviations
- O5 is narrowed, as the user chose in q012: `plan` refuses a `mark-task-done` step. Auto-marking steps done is not built, so the criterion "a FAIL or interim stop is never marked done" holds because nothing auto-marks a step. A test will pin that only an explicit `plan-step` call changes a step.
- The ticket listed plugin-entries/*.ts, but `maestro-task-status.cjs` is a hand-written plugin script with no TypeScript source. It was edited directly, and no lib regenerate is needed for this change.
- The 1b, #6, O2 and O4 criteria don't apply: the user chose not to build them.

## Decisions
- The refusal matches `mark-task-done` ignoring case, spaces and underscores. It exits 1, names the fix and records nothing.
- `done` and `plan-show` skip a `mark-task-done` step left in a plan recorded before this change, so old plans don't block.
- The orchestrator STEPS template now says never to put `mark-task-done` in `plan`.
- `done`'s refusal for real unfinished steps is unchanged. No guard denial text was shortened.

## Touches
- .claude/maestro-tasks/notes/343-relay-evaluation.md, 343-deferred-candidates.md (with User choices)
- plugins/maestro/scripts/maestro-task-status.cjs (plan, done, plan-show)
- plugins/maestro/templates/maestro/SKILL.md (STEPS wording)
- plugins/maestro/.claude-plugin/plugin.json 0.16.119 -> 0.16.120

## Sibling impact
Every orchestrator that records a plan. Old plans with `mark-task-done` keep working, because the step is skipped. After `pnpm refresh:runtime`, the rendered STEPS in this repo pick up the new line.

## Questions
- None on direction. One host step is needed before the commit: `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-343 refresh:runtime` (refreshes the rendered STEPS and the .claude/scripts mirror; the container can't write them). Until then the orchestrator-template-commands test fails, and only because of that stale copy.

Commit: none yet (uncommitted on task-343). Run so far: lint and prettier on the script, plus the orchestrator-robustness, final-stop-203 and human-review-gate-e2e tests (pass). Full verification left to the landing.


## Proposed commit (commit stop)

Branch task-343, on top of 29793435. Stages exactly these files: .claude/maestro.json, .claude/scripts/maestro-task-status.cjs, .claude/skills/maestro-architecture/SKILL.md, .claude/skills/maestro/SKILL.md, .claude/skills/task-queue/SKILL.md, apps/maestro/test/core/orchestrator-robustness.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/maestro-task-status.cjs, plugins/maestro/templates/maestro/SKILL.md, scribe-output/maestro-architecture.ast.json, scribe-output/task-queue.ast.json, .claude/maestro-tasks/notes/343-deferred-candidates.md, .claude/maestro-tasks/notes/343-question-choices.md, .claude/maestro-tasks/notes/343-relay-evaluation.md.

Verified: on the uncommitted tree after the host's pnpm refresh:runtime, the 7 affected test files passed (207 tests: orchestrator-robustness, final-stop-203, human-review-gate-e2e, manager-review-protocol, manager-review-scripts, orchestrator-template-commands, parity). The reviewer also found just typecheck, just check and eslint on the script clean. Full verification left to the landing (the merge turn's `tested` run).

This commit touches .claude/skills, .claude/scripts and .claude/maestro.json (host-run files), so it needs the user's own answer.

```
feat(maestro): plan refuses a mark-task-done step (343)

343: checked 338's relay cuts against real runs and re-ranked the
deferred cuts. The user chose to build only O5 narrowed to p019 (q012).

- maestro-task-status.cjs: plan refuses a mark-task-done label (case,
  spaces, underscores folded) and records nothing; done and plan-show
  skip one left in an older plan
- orchestrator template STEPS: never put mark-task-done in plan
- tests in orchestrator-robustness.test.ts, including a FAIL or interim
  stop never marking a planned step done
- notes: 343-relay-evaluation.md, 343-deferred-candidates.md (with the
  user's choices), 343-question-choices.md
- task-queue and maestro-architecture skills document the rule
- plugin 0.16.119 -> 0.16.120; mirrors, rendered STEPS and runtimeVersion
  refreshed by pnpm refresh:runtime

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


## Merge turn: commit approval for 5684e96b

The approved commit stop (at 29793435) produced commit 5684e96b03059d5fec8f2614c88045e9bb40e487 on task-343. This approval covers merging the handed default-branch commit 852c1375c91e3e05cac63a95a7687c4950c2b781 into it with `git -C /Users/samueldaigle/Documents/gits/maestro-task-343 merge 852c1375c91e3e05cac63a95a7687c4950c2b781`, then running the full suite (`tested --base 852c1375`). Verified so far: the affected tests (7 files, 207 tests) on the pre-commit tree. Full verification left to the landing (the next step).


## Merge plan (merge stop)

Merge task-343 at 1b705284399cf4a63cb71f40b192e63aef8222eb (my commit 5684e96b plus the handed default-branch commit 852c1375, a clean merge touching only .claude/epics/token-saving/state.json) into the default branch, run on the host by the epic manager's docker-merge step.

Verified: `tested --base 852c1375` ran `pnpm verify` on 1b705284 and it exited 0 (log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261218T174041.log). Full verification green on it.

Host-run files in this change: .claude/scripts/maestro-task-status.cjs, .claude/skills/{maestro,maestro-architecture,task-queue}/SKILL.md, .claude/maestro.json (runtimeVersion), plugin source plugins/maestro/scripts/maestro-task-status.cjs. These need the user's own answer.
Version: plugin.json 0.16.120 (the default branch is still 0.16.119 at 852c1375).
Merge hold: the user reviews 343 before this merge.
