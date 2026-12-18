# Report r098: 357-a-background-agent-s-hand-back-routes-on-its-own-handoff-label-not-on-the-label-with-the-notification-s-closing-tag-stuck-to-it.md

- Task: 357-a-background-agent-s-hand-back-routes-on-its-own-handoff-label-not-on-the-label-with-the-notification-s-closing-tag-stuck-to-it.md
- Written: 2026-12-18T21:43:03.240Z
- From session: token-saving-357

Task 357 done: a background agent's hand-back routes on its own HANDOFF label; a forward edge never passes an unfinished review stop.

Commit: ee5e4c99 on task-357 (parent da2075b5).
Run on it (the tree before commit, identical content, after the host's pnpm refresh:runtime): just typecheck passed; vitest on 13 affected files (parity, handback-357-notification, handback-357-hooks, plan-357-forward-review, next-action-348, next-action-348-hooks, handoff-label-quotes-183, handoff-label-separators-160, human-review-gate x3, handback-gate-275, plan-reviewer-157): 258 passed, 0 failed. full verification left to the landing (my merge turn's tested run).

Findings / decisions (acceptance criteria):
- Part 1: next-action.ts reads a task-notification's report from its <result> body only; a HANDOFF line in <summary> is never the hand-back; no <result> means no report; an unclosed <result> counts as cut (read from the transcript). success</result> routes on success, PARTIAL: ...</result> on the exact label, nothing in handoff issues (unit and hook-script tests).
- Shared label normaliser: YES, it now also drops trailing well-formed closing tags as a defence. A label containing '<' elsewhere is unchanged. Every caller's suite is green (stop hook, hand-back gate and judge, task-status next). Trade-off: a real label ending in a closing tag would lose it.
- task-status next path: it CANNOT see wrapped text. It reads the session log's handoff/interim_settled output, which the stop hook writes from the agent's own message or transcript, never from the notification wrapper.
- Fixture: notes/p035-task-notification.txt was MISSING (worktree and main checkout); the fixture apps/maestro/test/core/fixtures/p035-task-notification.ts is RECONSTRUCTED and marked so.
- r090: covered when the old HANDOFF line is quoted outside <result> (tested). Out of reach when the quote is the last HANDOFF line inside the result body itself: the shared reading takes the last HANDOFF line by design and nothing distinguishes a quoted line from the agent's own.
- Part 2: plan.ts nextStepIndex and human-review-gate.ts currentReviewStop share one rule: an unfinished manager/human review stop between the first unfinished step and a forward edge's target comes first; the target runs after it clears. Backend - Simple's PARTIAL backend->test edge now prints STOP: manager review (round 1), then NEXT: Task @test with no skips. No skips: line names a review stop on a forward edge (tested). Loop-backs unchanged. No workflow config change.
- Plugin: maestro 0.16.121 -> 0.16.122 (patch); libs regenerated, mirrors refreshed on the host (q020), parity green. Version rule for the merge turn: every change under plugins/maestro/ bumps plugin.json by a patch over the default branch's version; re-bump and rerun pnpm refresh:runtime if main moved the version (per the ticket: merges after 350 and 355).
- Docs: .claude/skills/maestro-architecture/ (SKILL.md, sub-concepts/handoff-contract.md) updated by scribe.
- Host-run paths in this commit: .claude/maestro.json (runtimeVersion only), .claude/scripts/lib/*.cjs mirrors, .claude/skills/maestro-architecture/**: the merge needs the user's recorded answer (host-run-change).

Routing notes: five hand-backs (backend, reviewer-cold, test, reviewer, scribe) arrived as success</result> (this very bug, runtime predating the fix) and were routed as success per manager answer q018.

Post-mortem items recorded: p036 (the five NO ROUTE hand-backs), p037 (subagents could not load skills with tools.Skill in their REPL), p038 (plan rewrite reset a finished @backend step).

Suggested ticket changes: none.
