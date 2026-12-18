# Report r090: 353-why-pnpm-refresh-runtime-writes-maestro-hooks-into-this-repo-s-tracked-claude-settings-json-is-found-and-the-user-picks-the-fix.md

- Task: 353-why-pnpm-refresh-runtime-writes-maestro-hooks-into-this-repo-s-tracked-claude-settings-json-is-found-and-the-user-picks-the-fix.md
- Written: 2026-12-18T20:37:43.371Z
- From session: token-saving-353

# Task 353: manager follow-ups

## Follow-up 1: CLAUDE.md line 16 (done)
Commit 17825a9ebf3ed425a321b2b50727906e306cee11 on task-353, with the user's recorded commit approval (r089). Doc-only: "the settings hooks" -> "the settings merge, then Maestro hook registrations kept out of the tracked `.claude/settings.json`". task-353 is now 03c18292 + 17825a9e on c01309b3. Run on it: nothing beyond the earlier green affected tests (doc-only change). Full verification left to the landing.

## Follow-up 2: why PARTIAL -> @test passed over manager review (investigated, not fixed)

**Verdict:** the runtime followed the workflow's edge as specified, but a code fix is needed. Next-action routing lets any forward condition edge jump over a "never bypassed" review stop.

Evidence:
- **Config:** "Backend - Simple" in .claude/maestro.json has the condition edge `backend -> test` labelled "PARTIAL: a test file or test run the backend could not write or make", which bypasses `manager_review-1`.
- **`apps/maestro/src/core/plan.ts`:**
  - `advancePlan` (230-271): a forward edge (268-270) marks the sender done and sets `route_target` to the edge target, with no check for an unfinished review stop in between.
  - `nextStepIndex` (94-98) returns `route_target` ahead of the first unfinished step.
- **`apps/maestro/src/core/next-action.ts`:** lines 281-282 add a `; skips:` tail from `skippedBefore` (plan.ts 275-280). The review-stop branch (283-290) runs only when the target itself is a review stop, so the line printed was `NEXT: Task @test; skips: manager review`.
- **Spec:** this matches 348's wording ("a loop-back follows the edge's target and lists the pending steps it skips, so the model decides"). But template SKILL.md lines 66 and 80 call manager and human review "a hard stop, never bypassed", and the code does not enforce it.
- **Inconsistency:** after the skip, `currentReviewStop` (human-review-gate.ts:103-114) still names "manager review" round 1, and `done` still waits on it. The printed route and the gate disagree.
- **Reproduction** (throwaway HOME under /tmp/claude-501, the committed maestro-session.cjs bundle plus the real maestro.json, no files changed):
  - Plan: @backend, manager review, @test, @scribe. The PARTIAL hand-back gives route_target=2.
  - Plan after: manager review pending.
  - The gate's current stop is "manager review" round 1.
  - Printed: `NEXT: Task @test; skips: manager review`.
  - No existing test in apps/maestro/test/core asserts `skips:` output.
- **In this run** the review was not skipped: I ran manager review m015 (on-track) before dispatching @test.

**Suggested tickets (code fix needed):**
1. **Review stops are never passed over.** In `advancePlan` (or `nextAction`), a forward edge whose span holds an unfinished manager or human review routes to that stop first and runs the edge target after it. Loop-backs stay unchanged. Add plan/next-action tests. This is a plugin-lib change with a plugin.json bump.
2. **Hand-back parser strips envelope tags (post-mortem p035).** `parseReportEnvelopes` (next-action.ts 404-470) keeps the task-notification's inner `<result>…</result>`. `HANDOFF_RE` (handoff-label.ts:17) captures to the end of the line, and `normalizeHandoffLabel` (30-38) leaves `</result>` on.
   - `success</result>` fails the exact `success` check (handback-judge.ts:103), so a normal success report becomes `unrouted` / ASK (next-action.ts 148-157). That happened for @test and @scribe twice each in this run.
   - PARTIAL still routed only through the near-miss rule (handoff-route.ts:77-83).
   - A side effect seen here: a later investigation-only report that quoted an old HANDOFF line was settled as a fresh PARTIAL hand-back with a missing payload.
   - The trailing tag played no part in the skip itself.
3. **Optional config:** point the backend PARTIAL edge at manager_review-1 so the config states its intent. Ticket 1 is what protects the stop.
