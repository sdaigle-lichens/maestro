# 411 commit request

Task: 411-evaluation-are-approval-requests-with-facts-computed-by-a-script-worth-building-as-a-safety-fix.md
Branch: task-411, commit on top of 872ba51d51fc2bd103fe98d52babb3cacb78b6fe (current HEAD, nothing committed yet).

## Files to commit (git status --short)

- M  .claude/epics/token-saving/EPIC.md (one outcome line for 411)
- A  .claude/maestro-tasks/notes/411-script-computed-approval-requests.md (the evaluation note)
- A  .claude/maestro-tasks/notes/411-commit-request.md (this request)

No code, no file under plugins/, no version changed. Tests: none apply (documentation only). Full verification left to the landing.

## Proposed commit message

    docs(tasks): evaluate script-computed approval requests (411)

    Recommendation: don't build. 0 of 15 commit stops left out a sensitive
    path git shows, merges are already host-checked, and a hand-over check
    would reverse the user's 410 decision at about one stop per hand-over.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## Outcome (for the manager), corrected per your message

Recommendation: don't build. (1) Question 4 now states the hand-over's missing sensitive-path check as the user's 410 decision (410 criteria, EPIC-decisions.md "user: yes") that a check would reverse, not a gap. (2) Costs given separately: commit-stop check about 0 extra stops (0 of 15 silent); full hand-over check about 1 user stop per hand-over (236 of 243 merged tasks touch a sensitive path); narrow hand-over check (only sensitive paths the approved request did not list) not measurable, since the listed paths are in the approval records the guard keeps unreadable. (3) 0 silent commit-stop cases and 3 silent merge cases on the host-checked stop do not support building anything; the recommendation changed accordingly and the draft ticket was dropped. (4) EPIC.md line updated to match. No other project's epic was available for question 5. No ticket written.
