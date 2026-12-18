# Question q007: 342-the-relay-from-338-has-no-known-gaps-left-no-duplicate-question-filings-one-pane-check-an-empty-report-is-refused-and-its-review-findings-are-closed.md

- Task: 342-the-relay-from-338-has-no-known-gaps-left-no-duplicate-question-filings-one-pane-check-an-empty-report-is-refused-and-its-review-findings-are-closed.md
- Question file: /Users/samueldaigle/Documents/gits/maestro-task-342/.claude/maestro-tasks/notes/342-question-s4-escalate.md
- Written: 2026-12-18T11:33:08.780Z
- From session: token-saving-342

# 342 question S4: approval-escalate types nothing into the worker's pane — correct the notes, or build it?

Confirmed in maestro-epic.cjs: `approval-escalate` records the escalation and prints the AskUserQuestion text for the manager; unlike `approve` it types no `[manager message]` line into a Docker worker's pane. 338's candidate row 4b and the follow-up request say both commands type it.

## Options
1. **Correct the notes (recommended):** 338-candidates.md row 4b and 338-followup-request.md say approval-escalate types nothing. Reason: at escalate time the user has not answered yet, so the only useful line ("answer recorded, run approval-check") belongs after the recording hook, which is candidate 1b, already deferred to task 341. A line typed at escalate time would only say "wait", and the worker is already waiting.
2. **Build it:** approval-escalate types "escalated to the user; wait, then run approval-check" into the Docker pane through the shared pane check, with a test that it never reads as an approval. Saves no turn (the worker still waits for the answer); adds one pane write per escalation.

If unanswered I would do option 1.
