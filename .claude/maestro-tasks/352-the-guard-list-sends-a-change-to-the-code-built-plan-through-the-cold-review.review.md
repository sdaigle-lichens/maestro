# 352 — direction brief (manager review, round 1)

## Goal
Put the code-built session plan's writers on the guard-design guarded list, so a change to them goes through the cold review instead of skipping it silently. Add a guard-diff-check test proving a plan.ts diff selects the cold review.

## Deviations
None from the ticket's scope. The ticket left handback-judge.ts and success-path.ts as a choice between listing them and leaving them out. Both are **listed**, not left out:
- handback-judge.ts: its handbackRoute decides where a hand-back moves the plan.
- success-path.ts: its successPathSteps supplies the plan's steps, and its bareAgentName names the agent that channel-write-guard.ts confines.

## Decisions
- One new block, "The code-built session plan (348)", placed after the approval-relay block, under one comment giving the reason (these files write the plan the review gates read, and the human-review gate takes its current step from it).
- The test checks all six listed files (uncommitted change → cold-review, with exactly that file as the hit), plus a committed plan.ts change found by main..HEAD.

## Touches
- .claude/skills/guard-design/guarded-files.txt
- apps/maestro/test/core/guard-diff-check.test.ts
No plugin change, no version bump, no refresh.

## Sibling impact
None: no file shared with 350 or the refresh:runtime settings task. From now on, a change to any of the six files (e.g. task 357's parser fix, if it touches next-action.ts or handback-judge.ts) will go through the cold review.

## Questions
None.

## Verified
Uncommitted work on task-352 (base 2765ddfc). guard-diff-check.test.ts green (14/14); type check green. Full verification left to the landing.

## Commit proposal (land-the-task step 2)
Commit on task-352 at HEAD 2765ddfc9042cf328f590206b8d24120afb8b4a2, staging by path:
- .claude/skills/guard-design/guarded-files.txt
- .claude/skills/guard-design/SKILL.md (scribe: names the plan block; stamped v2.25)
- scribe-output/guard-design.ast.json (scribe extract output)
- apps/maestro/test/core/guard-diff-check.test.ts

Verified on this tree: guard-diff-check.test.ts 14/14 green, type check green, lint-file green, and a mutation check (removing the plan.ts line fails the new case). Reviewer: PASS. Full verification left to the landing (the merge turn's `tested` run).

Message:
```
chore(guard-design): put the code-built plan's writers on the guarded list (352)

plan.ts, next-action.ts, handback-judge.ts, success-path.ts,
maestro-next-action.js and maestro-set-session-workflow.cjs write or shape
the session plan the review gates read (348), so a change to them now
selects the cold review. A guard-diff-check case proves it for each, and
guard-design's SKILL.md names the new block.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
Note for the merge: the branch changes .claude/skills/** (a host-run path), so the merge needs the user's recorded answer.

## Merge proposal (merge turn)
Task branch task-352 at f6a4ffa33eb0871c7d7dbcb89b85e5e6605b5c3b: my commit a4e8206a with 925911b6 (the handed default-branch commit) merged in cleanly; the merge changed only scribe-output/installing-maestro.ast.json and updating-maestro.ast.json.
Verified: `tested` ran `pnpm verify` on f6a4ffa3 (contains 925911b6): exit 0, VERIFY PASSED, recorded GREEN. Full verification green on it.
Merge plan: the host merges task-352 into the default branch with --no-ff. The branch changes .claude/skills/guard-design/** (host-run), so this needs the user's recorded answer.
