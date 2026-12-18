# Task 357: manager review, round 1 (direction brief)

## Goal
Part 1: a background agent's hand-back delivered inside a task-notification routes on its own HANDOFF label, read from the notification's <result> body only, not on `success</result>`. Part 2: a forward condition edge never passes over an unfinished manager or human review stop.

## Deviations
- The fixture note notes/p035-task-notification.txt was missing (in both the worktree and the main checkout). The fixture is reconstructed and marked so in its header, as the ticket allows.
- The r090 case (an old HANDOFF line quoted in a later investigation-only report) is covered when the quote sits outside <result>. It is out of reach when the quote is the last HANDOFF line inside the result body itself: the shared reading takes the last HANDOFF line by design and can't tell a quoted line from the agent's own. The done report will say so.
- @backend wrote no new tests (role). The plan and next-action tests are @test's, with hints in the channel file.
- This run's own @backend hand-back hit the p035 bug (`success</result>`, NO ROUTE). It was routed as success per manager answer q018.

## Decisions
- The shared label normaliser also drops trailing well-formed closing tags, as a defence. A label containing '<' elsewhere (`a < b`, `<draft> needed`) is unchanged. Trade-off: a label whose real text ends in a closing tag would lose it. Every caller's existing tests stay green.
- The task-status `next` path cannot see wrapped text: it reads the log's handoff `output`, which the stop hook writes from the agent's own message or transcript, never from the notification wrapper.
- A notification with no <result> yields no report, and an unclosed <result> counts as cut (the hand-back is read from the transcript instead).
- Part 2: the next action and the human-review gate share one rule. An unfinished review stop between the first unfinished step and the forward edge's target is the next action; the target runs after it clears. Loop-backs are unchanged. No workflow config change.

## Touches
- apps/maestro/src/core/next-action.ts (task-notification envelope: <result> body only; on 352's guarded list)
- apps/maestro/src/core/handoff-label.ts (normalizeHandoffLabel: trailing closing-tag defence)
- apps/maestro/src/core/plan.ts (nextStepIndex: review stop before a forward edge's target)
- apps/maestro/src/core/human-review-gate.ts (currentReviewStop agrees with plan.ts)
- apps/maestro/test/core/next-action-348-hooks.test.ts (one existing case wrapped in <result>; same assertion)
- apps/maestro/test/core/fixtures/p035-task-notification.ts (new, reconstructed fixture)
- plugins/maestro/.claude-plugin/plugin.json (0.16.121 -> 0.16.122, patch)
- plugins/maestro/scripts/lib/maestro-session.cjs, maestro-epic.cjs (regenerated)

## Sibling impact
Shared surfaces with the tasks in flight: the regenerated libs, the .claude/scripts mirrors and plugin.json's version. As the ticket says, this task merges after 350 and 355, merges main in its merge turn, re-bumps and reruns pnpm refresh:runtime. pnpm refresh:runtime must run on the host: this container's .claude/scripts is read-only, and the parity test's two mirror checks fail until it runs.

## Questions
None. Next on on-track: the guard-diff-check edge decides between the cold review (next-action.ts is guarded) and @test.

Checks so far (uncommitted working tree, not a commit): the type check, lint, Prettier check and 17 affected test files pass. Parity test: 2 mirror checks fail, pending the host refresh. Full verification left to the landing.


## Commit request (task 357)

Proposed commit on task-357 (parent da2075b5fa1d1916b2d92cc929758c7602153b44):

```
fix(maestro): route a background agent's hand-back on its own HANDOFF label; forward edges stop at unfinished reviews (357)

- next-action: a task-notification's report is its <result> body only; a HANDOFF
  line in <summary> is never the hand-back, no <result> means no report.
- handoff-label: normalizeHandoffLabel also drops trailing closing tags (defence);
  a label containing '<' elsewhere is unchanged.
- plan / human-review-gate: a forward condition edge over an unfinished manager or
  human review stop routes to that stop first, then to the edge's target; the
  printed next action and the gate agree; loop-backs unchanged.
- tests: handback-357-notification, handback-357-hooks, plan-357-forward-review,
  reconstructed p035 fixture (the note was missing).
- maestro plugin 0.16.122; libs regenerated, .claude/scripts mirrors refreshed;
  maestro-architecture skill updated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Files staged by path (git status --short):
    M .claude/maestro.json
     M .claude/scripts/lib/maestro-epic.cjs
     M .claude/scripts/lib/maestro-session.cjs
     M .claude/skills/maestro-architecture/SKILL.md
     M .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md
     M apps/maestro/src/core/handoff-label.ts
     M apps/maestro/src/core/human-review-gate.ts
     M apps/maestro/src/core/next-action.ts
     M apps/maestro/src/core/plan.ts
     M apps/maestro/test/core/next-action-348-hooks.test.ts
     M plugins/maestro/.claude-plugin/plugin.json
     M plugins/maestro/scripts/lib/maestro-epic.cjs
     M plugins/maestro/scripts/lib/maestro-session.cjs
     M scribe-output/maestro-architecture.ast.json
    ?? apps/maestro/test/core/fixtures/p035-task-notification.ts
    ?? apps/maestro/test/core/handback-357-hooks.test.ts
    ?? apps/maestro/test/core/handback-357-notification.test.ts
    ?? apps/maestro/test/core/plan-357-forward-review.test.ts

.claude/maestro.json carries only runtimeVersion 0.16.122 from the host refresh (manager answer q020: include it). scribe-output/maestro-architecture.ast.json is the scribe's extract/apply.

## Verified
On the uncommitted tree at parent da2075b5fa1d1916b2d92cc929758c7602153b44, after the host's pnpm refresh:runtime: just typecheck passed. vitest on the 13 affected files (parity, the three new 357 test files, next-action-348 and its hooks test, both handoff-label tests, the human-review-gate tests, handback-gate-275, plan-reviewer-157): 13 files, 258 tests passed, 0 failed. Full verification left to the landing (the merge turn's `tested` run).

## Routing notes
Five hand-backs (backend, reviewer-cold, test, reviewer, scribe) arrived as `success</result>` (the p035 bug this task fixes) and were routed as success per manager answer q018.


## Merge turn (base eefa929c93d74a5a34328c1c1cdb3a9929049da9)
Commit for approval: ee5e4c99f3c899d9f52fddbb61112c2611033a01 (task-357's current commit, the one committed as ee5e4c99 under the earlier commit approval).
Plan: git -C /Users/samueldaigle/Documents/gits/maestro-task-357 merge eefa929c93d74a5a34328c1c1cdb3a9929049da9 (never rebase); a conflict is resolved in the worktree, with a version re-bump and a host pnpm refresh:runtime if generated libs or plugin.json conflict; then tested --base eefa929c; then the merge approval for the new commit.


## Merge request (round after the merge turn)
Commit: 0238269a76c131bbb17653b5e825dc406b285161 on task-357. It is the merge of the handed base eefa929c into ee5e4c99.
Merge resolution: the only conflicts were plugins/maestro/scripts/lib/maestro-epic.cjs and its .claude/scripts/lib mirror. Both were rebuilt, never hand-merged: just plugin-libs in the worktree, then the host's pnpm --dir <worktree> refresh:runtime (q022). plugin.json and .claude/maestro.json runtimeVersion are set to 0.16.123 (355 took 0.16.122).
## Verified
On 0238269a: parity and 11 affected test files, 12 files, 224 tests passed; just typecheck passed. `tested --base eefa929c` ran `pnpm verify`: VERIFY PASSED, recorded GREEN (log /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261218T215901.log). Full verification green on it.
Host-run paths changed by this branch: .claude/maestro.json, .claude/scripts/lib/*.cjs, .claude/skills/maestro-architecture/**. The merge needs the user's recorded answer (host-run-change).
