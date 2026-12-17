# Task 320 — manager review brief (round 1)

## Goal
Make design-option choices and confidence-check clarifications the epic manager's decision. The manager decides from the worker's written proposal only, never from code. It asks the user only for cases on the user-only list, which now also names the security trade-off case.

## Deviations
- The manager skill now calls its "Rules that never bend" escalation list the **user-only list**, so both sections can refer to it by one name.
- The manager-review escalate verdict's vague "a trade-off" now reads "anything on the user-only list".

## Decisions
- Manager review now says "never write or correct the implementation" instead of "never decide the implementation". It points design choices to "A worker's question", so the two sections agree.
- A proposal too thin to choose from gets an answer asking for what is missing. The manager never reads code to fill the gap.
- The worker template lists "a design presented for approval" among the questions that go through `maestro-epic.cjs question`, never as plain text left waiting in the pane.

## Touches
- `plugins/maestro/skills/maestro-manager/SKILL.md`: Rules that never bend; A worker's question, steps 1 and 2; Manager review.
- `plugins/maestro/templates/maestro/SKILL.md`: the Manager approval escalation list and the questions paragraph.
- `plugins/maestro/.claude-plugin/plugin.json`: 0.16.94 → 0.16.95.
- Still to come: a regression test in `apps/maestro/test/core/worker-question-250.test.ts` (@test), then the rendered `.claude/skills/maestro/SKILL.md` via `pnpm refresh:runtime` (the user's host step).

## Sibling impact
- 319 is the same kind of change and also bumps `plugin.json`. Whichever of 319 and 320 merges second rebases and bumps the version again; 292 merges last.
- 292 benefits directly: its design approval (q047) becomes the manager's decision.

## Questions
None.

## Commit request (task-320, on b2b4cc43)

Manager verdict m068: on-track. @test: success. @reviewer: success, with one non-blocking warning: the escalate verdict now says "anything on the user-only list" instead of "a trade-off", as the ticket intends. @scribe: success.

### Verified
- New test file `worker-question-250.test.ts`: 22 passed.
- Affected set (30 files that read the manager skill, the template or the orchestrator): 611 passed, 1 skipped, 0 failed.
- Parity, orchestrator-template-commands and refresh-runtime-script, run after the user's `pnpm refresh:runtime`: 83 of 83 passed. The reviewer's rerun: 98 of 98.
- `pnpm --filter maestro typecheck`, lint-file and prettier --check: all clean.
- Full verification left to the landing: the `tested` run in the merge turn.

### Files to stage (by path)
- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/templates/maestro/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (0.16.95)
- apps/maestro/test/core/worker-question-250.test.ts
- .claude/maestro.json, .claude/skills/maestro/SKILL.md (from the user's `pnpm refresh:runtime`)
- .claude/skills/workers-and-landing/SKILL.md, .claude/skills/task-queue/SKILL.md, .claude/skills/task-queue/sub-concepts/epics.md, .claude/skills/maestro-architecture/SKILL.md, scribe-output/maestro-architecture.ast.json, scribe-output/workers-and-landing.ast.json (@scribe's developer docs and their graph extract)

### Proposed commit message
```
feat(maestro): epic manager settles a worker's design and confidence questions (task 320)

The manager skill now makes choosing among a worker's design options, and
answering confidence-check clarifications, the manager's decision. It decides
from the written proposal, EPIC.md and the tickets only, never from code.
The user-only list always wins and now names a security trade-off: anything
that lets a worker bypass or weaken one of its own guards or stops. The worker
template sends a design-approval stop as a maestro-epic.cjs question, and reads
a ticket's "the user approves" at a design stop as the manager's decision,
except for the user-only list. Adds a regression test that a design-approval
question asked outside a review stop is refused for a covered worker and is not
a commit or merge approval. Bumps the maestro plugin to 0.16.95 and refreshes
the rendered orchestrator.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge request (task-320 at 1f2c12e6 into main)

- **Committed** as `1f2c12e6f2dac61c148a2cf89c253f99851cbc3d`, with the user's recorded commit answer (r252).
- **Verified:** `tested --base b2b4cc43` ran `pnpm verify` on 1f2c12e6: VERIFY PASSED, recorded GREEN. Full verification green on it. Log: `.claude/logs/verify-20261217T010701.log`.
- **Merge plan:** READY. 0 commits behind main, merges cleanly, one step: `maestro-task-status.cjs merge` (merges with `--no-ff`, removes the worktree, deletes `task-320`). The step is SANDBOX-BLOCKED here, so the user runs it as a `!` command. Bookkeeping that the merge commits itself: the epic inbox entries m068, r252 and r253, `post-mortem.json`, `state.json`, this review file and `status.json`.
- **Host-run files on the branch:** `.claude/maestro.json` and `.claude/skills/**` (the refreshed orchestrator and the concept skills).
- **If 319 lands first,** `plugin.json` conflicts and this needs a merge turn. Plan again before merging.

### Finding for the manager (not part of this commit)
`ESCALATION_REASONS` in `apps/maestro/src/core/manager-approval.ts` has no reason for the new security trade-off case, and `approval-escalate --reason` refuses any reason outside that list. Until a follow-up ticket adds one, the manager has to pick the closest existing reason.
