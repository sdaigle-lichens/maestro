# 342 manager review brief, round 1

## Goal
Close 338's known gaps and review findings: no duplicate question filings (re-ask, part-way failure), one shared pane check, an empty report refused, parity skill export list, S5 end-to-end tests, M1-M4, S4 notes corrected; plugin patch bump and regenerated libs.

## Deviations
- **O1 (S3) not built:** q006 is still waiting for the user (plan-reviewer read first). This round touches nothing about O1. It is added as a later round once q006 is answered.
- **Tests not written by @backend:** its role hands tests to @test (PARTIAL edge to @test). 8 existing tests now fail on the intended behaviour change (relay-338 tests expecting notes/ question files and the old hint text; one epics-cli test sending an empty report body). @test updates them and writes the new tests for gaps 1, 2, 6 and S5. Not yet a green suite: no human review, commit or approval is asked until it is.
- **M2 fix shape:** the worker-question hook no longer writes question files into notes/ at all; it files each question's text straight into the inbox (`writeQuestionText`), deduplicated by task + question text while it waits. An already-answered question asked again is filed as new (only waiting ones match).
- **Part-way failure:** proven by re-asking after a partial filing (same ids returned); there is no seam to force a mid-call filesystem failure, so @test tests it through a first partial filing plus `partlyFiledQuestionsReason` directly.
- `fileWorkerQuestions` stays exported though now unused (exports are never removed).

## Decisions
- S4 (q007, user): notes corrected; approval-escalate types nothing; the "answer recorded" line is cut 1b (task 343). Nothing built.
- Gap 6 verified before fixing: the old CLI accepted a whitespace-only report (exit 0, empty r001). Now `report` refuses (exit 1, nothing written); `writeReport` throws as a second guard.
- M3: verdict notes go only through `review-verdict --note <file>`, at most 500 characters.
- M4: the "read the file" hint names the cap that was hit (30 lines or 1500 characters).
- No security guard denial text shortened or removed; a fully-unfiled question keeps the original refusal text verbatim.

## Touches
worker-question-gate.ts, worker-question-filing.ts, epics.ts (writeQuestionText, report guard, hint), worker-delivery.ts (checkWorkerPane shared by deliverToWorker and sendToWorker), plugin-entries/maestro-epic.ts, plugins/maestro/scripts/maestro-epic.cjs (usage, empty-report refusal), maestro-worker-question-gate.js, lib/maestro-epic.cjs (regenerated), plugin.json 0.16.116 -> 0.16.117, maestro-manager SKILL.md, guard-design and workers-and-landing SKILL.md, plugin-libs-parity SKILL.md, 338-candidates.md, 338-followup-request.md.

## Sibling impact
Task 343 (deferred 1b) inherits the shared pane check and the corrected notes. The .claude/scripts mirrors are stale until the host runs `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-342 refresh:runtime` (asked once before the commit stop).

## Questions
None beyond q006, already filed.

## Verified
No commit yet (uncommitted on task-342, base 0c03187f). Type check and lint/format of changed files: pass. 37 affected test files: 1323 passed, 8 failed (the expected updates above), 5 skipped; parity test 2 failures pending the host refresh. full verification left to the landing.

## Round 1b (O1, after q006)
O1 narrowed in plugins/maestro/templates/maestro/SKILL.md per q006; 338 notes count its real cost; test pin renamed. Reviewer: SUCCESS on all criteria. Scribe: task-queue skill updated, 4 concept skills stamped. Host ran `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-342 refresh:runtime` (q008).

## Verified (commit stop)
On the uncommitted tree at base 0c03187f: type check clean; parity + relay-338 + relay-338-hooks + epics-cli + worker-delivery-221 + manager-send-326: 6 files, 231 passed, 0 failed. full verification left to the landing (the merge turn's `tested` run).

## Proposed commit (stop: commit)
Files (33): .claude/maestro-tasks/notes/338-candidates.md, .claude/maestro-tasks/notes/338-followup-request.md, .claude/maestro.json, .claude/scripts/lib/maestro-epic.cjs, .claude/scripts/maestro-epic.cjs, .claude/scripts/maestro-worker-question-gate.cjs, .claude/skills/guard-design/SKILL.md, .claude/skills/maestro/SKILL.md, .claude/skills/task-queue/SKILL.md, .claude/skills/workers-and-landing/SKILL.md, apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md, apps/maestro/src/core/epics.ts, apps/maestro/src/core/plugin-entries/maestro-epic.ts, apps/maestro/src/core/worker-delivery.ts, apps/maestro/src/core/worker-question-filing.ts, apps/maestro/src/core/worker-question-gate.ts, apps/maestro/test/core/epics-cli.test.ts, apps/maestro/test/core/relay-338-hooks.test.ts, apps/maestro/test/core/relay-338.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-epic.cjs, plugins/maestro/scripts/maestro-epic.cjs, plugins/maestro/scripts/maestro-worker-question-gate.js, plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/templates/maestro/SKILL.md, scribe-output/plugin-libs-parity.ast.json, scribe-output/task-queue.ast.json, scribe-output/workers-and-landing.ast.json, .claude/maestro-tasks/342-the-relay-from-338-has-no-known-gaps-left-no-duplicate-question-filings-one-pane-check-an-empty-report-is-refused-and-its-review-findings-are-closed.review.md, .claude/maestro-tasks/notes/342-negative-controls.md, .claude/maestro-tasks/notes/342-question-refresh.md, .claude/maestro-tasks/notes/342-question-s3-o1.md, .claude/maestro-tasks/notes/342-question-s4-escalate.md

```
fix(maestro): close task 338's relay gaps and review findings (task 342)

- Worker-question hook files each question at most once (re-ask after a
  filed refusal, part-way failure), straight to the inbox, no notes/ files
- One shared checkWorkerPane serves deliverToWorker and sendToWorker
- maestro-epic.cjs report refuses an empty or whitespace-only body
- O1 narrowed: fresh `of` before an approval stop only while the task is
  not known to be in an epic (user decision q006)
- Usage text names 338's flags; manager skill has one verdict-note rule
  with a 500-character cap; "read the file" hint names the cap hit
- 338 notes corrected (approval-escalate types nothing, O1's real cost);
  negative controls re-run (notes/342-negative-controls.md)
- S5 end-to-end tests; plugin-libs-parity export list updated
- maestro plugin 0.16.116 -> 0.16.117; libs and mirrors refreshed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
Note: this commit changes skills (.claude/skills/**, plugins/maestro/skills, template) and .claude/scripts mirrors, so it needs the user's answer, not the manager's alone.

## Scope addition (user-approved via the manager, option A): seed alignment
Merge turn: merged 8de54466 -> d28b9889; `tested` RED with 1 pre-existing failure (test-hints-155 (164), seed drift from eb7eaef8). @backend aligned SEED_HANDOFFS test/reviewer and backend/reviewer with the tracked files (backend/test left alone per q009); libs regenerated; host refresh ran (q009). Re-review: SUCCESS.

## Verified (commit stop, round 2)
On the uncommitted tree on top of d28b9889: type check clean; parity + test-hints-155 + handoffs + test-known-gaps: 4 files, 162 passed, 0 failed. full verification left to the landing (`tested --base 8de54466` reruns after this commit).

## Proposed commit (stop: commit, on d28b9889)
Files (9): .claude/scripts/lib/maestro-handoff-defaults.cjs, .claude/scripts/lib/maestro-session.cjs, apps/maestro/src/core/handoff-seeds.ts, apps/maestro/test/core/handoffs.test.ts, apps/maestro/test/core/test-hints-155.test.ts, apps/maestro/test/core/test-known-gaps.test.ts, plugins/maestro/scripts/lib/maestro-handoff-defaults.cjs, plugins/maestro/scripts/lib/maestro-session.cjs, .claude/maestro-tasks/notes/342-question-refresh-2.md

```
fix(maestro): align test/reviewer and backend/reviewer handoff seeds with tracked files (task 342)

The team-meeting commit eb7eaef8 added fields to the tracked
.claude/handoffs/{test,backend}/reviewer.md without updating
SEED_HANDOFFS, leaving test-hints-155 (164) red on the default branch.
The seeds now match; the old bodies stay as the newest prior seeds.
backend/test is a project override from before eb7eaef8: left alone.
Libs maestro-session.cjs and maestro-handoff-defaults.cjs regenerated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Proposed commit (stop: commit, on 60bf0419)
Bookkeeping only: this review file (the round 2 proposal above was written after the file list was taken, so it was left out of 60bf0419). Message: "chore: task 342 review file, round 2 commit proposal". No code change; `tested --base 8de54466` runs right after it.
