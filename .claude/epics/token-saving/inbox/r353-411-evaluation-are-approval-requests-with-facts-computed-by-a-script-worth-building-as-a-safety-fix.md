# Report r353: 411-evaluation-are-approval-requests-with-facts-computed-by-a-script-worth-building-as-a-safety-fix.md

- Task: 411-evaluation-are-approval-requests-with-facts-computed-by-a-script-worth-building-as-a-safety-fix.md
- Written: 2026-12-27T03:29:36.534Z
- From session: token-saving-411

Outcome: 411 done. Evaluation only; recommendation: don't build.

Commit: 330a054fb39521f9504b028783cd1a154779360e on task-411 (note .claude/maestro-tasks/notes/411-script-computed-approval-requests.md, one EPIC.md line, the commit request note). No code, no plugins/ file, no version changed.
Run on it: nothing (documentation only; no tests apply). Full verification left to the landing.

Findings:
- 0 of 15 commit stops left out a sensitive path git shows; 3 of 18 merge stops did (217, 281, 282), on the stop the host already checks.
- Costs: commit-stop check about 0 extra stops; full hand-over check about 1 user stop per hand-over (reverses user decision 410); narrow hand-over check not measurable.
- Not measurable: approval records (guard refused the read), so the approve command's typed paths were not counted; per-commit diffs (branch totals used); no other project's epic available (question 5); the ticket's 51-of-55 figure did not reproduce (60 of 64 counted).

Post-mortem: none recorded (one correction round from the manager on the note's framing; no process problem).
Suggested ticket changes: none; no ticket written. Reopen if readable approval records show silent commit approvals.
