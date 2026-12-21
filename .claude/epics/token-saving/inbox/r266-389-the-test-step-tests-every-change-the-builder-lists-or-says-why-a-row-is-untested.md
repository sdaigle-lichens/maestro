# Report r266: 389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md

- Task: 389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md
- Written: 2026-12-21T18:40:48.161Z
- From session: token-saving-389

# 389 done report (token-saving-389)

## Outcome
All 4 acceptance criteria met; Backend workflow complete (@backend → manager review m041 on-track → @test → @reviewer SUCCESS → @scribe). Cold review skipped: guard-diff-check printed skip.

## Commit
None yet: work is uncommitted in /home/superadmin/gits/maestro-task-389 on task-389 (base 2f4a5ddf). The landing skill (land-the-task) commits with approval.

## What was run and the result (on the uncommitted tree)
just typecheck ok; just check ok; pnpm --filter maestro lint exit 0; vitest on test-reviewer-389, test-reviewer-389-artifacts, handoffs, test-known-gaps, test-hints-155, hint-text-336, parity: 7 files, 196/196 passed (parity green after the host's pnpm refresh:runtime, q051).
full verification left to the landing

## Changes
handoff-seeds.ts (new TEST_TO_REVIEWER, old body TEST_TO_REVIEWER_V7 first in PRIOR_SEEDS['test/reviewer'], new builder_behaviors field); .claude/handoffs/test/reviewer.md; .claude/agents/test.md; plugin.json 0.16.143 → 0.16.144; plugin libs + .claude/scripts/lib mirrors; .claude/maestro.json runtimeVersion 0.16.142 → 0.16.144 (from the host refresh); tests; docs channels.md and global-stores handoff-defaults.md.

## Findings
- maestro-review-checklist item 2 covers builder_consumers rows only; the new builder_behaviors entries have no reviewer FAIL rule yet (scribe gap 2).
- Reviewer warning: the checklist-wording test checks only /untested/i and /FAIL/.
- plugin.json 0.16.144 collides with 386: second to merge re-bumps.

## Post-mortem notes (post-mortem-add REFUSED: post-mortem.json out of date in this container; please record on the host)
1. topic "container cannot refresh mirrors", normal: a containerized builder's just plugin-libs left .claude/scripts/lib mirrors stale; parity red until host pnpm refresh:runtime (q051). Evidence: parity.test.ts 42 passed / 2 failed.
2. topic "stale git config.lock", low: worktree step blocked by a leftover read-only main-checkout .git/config.lock (q049).

## Suggested ticket changes
A follow-up to extend maestro-review-checklist item 2 (and the repo test.md wording) to builder_behaviors entries.
