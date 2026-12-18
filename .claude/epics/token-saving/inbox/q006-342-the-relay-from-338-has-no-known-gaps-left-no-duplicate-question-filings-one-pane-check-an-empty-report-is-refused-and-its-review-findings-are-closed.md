# Question q006: 342-the-relay-from-338-has-no-known-gaps-left-no-duplicate-question-filings-one-pane-check-an-empty-report-is-refused-and-its-review-findings-are-closed.md

- Task: 342-the-relay-from-338-has-no-known-gaps-left-no-duplicate-question-filings-one-pane-check-an-empty-report-is-refused-and-its-review-findings-are-closed.md
- Question file: /Users/samueldaigle/Documents/gits/maestro-task-342/.claude/maestro-tasks/notes/342-question-s3-o1.md
- Written: 2026-12-18T11:33:08.661Z
- From session: token-saving-342

# 342 question S3: keep, narrow or revert O1 (the fresh `of` call before each approval stop)?

Task 342 asks the user to re-decide O1 with its real cost before anything is built.

## What O1 does today (landed with 338)
Before every approval stop (human review, commit, merge: 3 per task) the worker runs `maestro-epic.cjs of "<task>"` again. Empty + exit 0 -> no epic, skip the check and ask the user. Otherwise it runs the check as before (host: `excluded approval-check` print + run = 2 turns; container: `approval-check` 1 turn; manager_approval container: `approval-request` 1 turn).

## Real cost (338's totals counted only the saving)
| Task kind | Before 338, per stop | With O1, per stop | Per task (3 stops) |
| --- | --- | --- | --- |
| No epic, host worker | 2 | 1 | -3 turns |
| No epic, container | 1 | 1 | 0 |
| In an epic (every route, host or container) | 1-2 | 2-3 | **+3 turns** |
Every token-saving task is in an epic, so O1 costs this epic 3 worker turns per task.

## Options
1. **Narrow O1 (recommended):** run the fresh `of` only while the task is not known to be in an epic. Once Step 2's `of` (or a later one) printed a slug, go straight to the check / `approval-request`. Safe because only "in an epic" is reused, never "no epic" (O3's rule), and the check re-reads: a since-unlinked task gets NOT-APPLICABLE / FALLBACK and the user is asked. Cost: epic tasks +0, no-epic host tasks keep -3. Template wording change only (tpl:82), plus 338's notes corrected.
2. **Revert O1:** always run the check, no `of`. Epic tasks +0, no-epic host tasks lose their -3. Template wording only.
3. **Keep O1 as landed:** +3 turns per epic task; only 338's notes are corrected to count the cost.

If unanswered I would build option 1.
