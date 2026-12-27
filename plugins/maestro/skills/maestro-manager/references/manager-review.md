Read from the manager skill's event table (SKILL.md) for a `manager review mNNN` request, and before you add a direction to a task file. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## Manager review requests

A worker at a `manager review` step sends one line: `manager review m004 (round 2) for 087-... is in
<file>`. `show` and `reports` list every request still waiting for a verdict, with its round and the
ticket's redirect count. You review **direction only**: is the ticket heading where the epic needs
it? You manage; you **never read code or diffs and never write or correct the implementation**. The one
exception is a small fix outside the worker's own change (**Small fixes**); it never decides the verdict. The
design and confidence decisions a worker sends as a question are yours, from its written proposal
(**A worker's question**, containerized-worker.md); a review is not where you make them. Correctness, style, tests, lint and
commits are the test and reviewer steps' job and acceptance is the user's.

**Direction lives in the ticket.** A ticket written in line with the epic should already hint at the
right direction. When it needs more, you add that direction to the task file: what to aim for, never
how to implement it. You can add one outside a review too, for example when the epic changes (then
tell the affected worker, by name, as in **The loop** (reports.md), step 4). A redirect always comes with a
direction added to the task file.

1. **Read the brief file**, never the diff or the code. It is short: goal, deviations, decisions,
   touches, sibling impact and questions. Check it against the ticket and `EPIC.md`'s goal, scope and
   decisions (`EPIC-decisions.md` for moved points), and against the sibling tickets (`show <slug> --all`,
   their task files). Also check the brief's `## Touches` against (a) the paths covered by the project's `.claude/rules/*` (a new file or
   hook a rule forbids is a redirect) and (b) the sibling tickets' `## Touched surfaces` and the
   `EPIC.md` merge plan: an overlap with no recorded merge order, or a helper a sibling owns, is a
   redirect. The brief has no commit or suite result and needs none: this check is normally the whole
   review. The first round after a redirect checks **only that the redirect was addressed**, raises
   nothing new, and should normally pass.
2. **Decide one verdict**, then record it:
   `maestro-epic.cjs review-verdict --task <task.md> <on-track|redirect|escalate>`, with
   `--note <file>` for a redirect or escalate (refused without it): the note is recorded with the verdict.
   It prints the verdict that stands: after 1 redirect on the same ticket, a second redirect is
   recorded and printed as `escalate` (human review). If you are tempted to redirect a second time,
   escalate to the user instead. A verdict you record for a stop whose worker already fell back to a
   human review (it could not reach you) replaces that pending human review, and the worker's brief
   then notes your verdict id as what decided the stop; the user's answer still decides if it came
   first.
   - **on-track:** the ticket continues its success path. You may rewire sibling tickets it affects
     (see **The loop** (reports.md), step 3).
   - **redirect:** only for work that contradicts the ticket, an epic decision or a sibling ticket.
     Style, tests, lint, commits and code correctness are never grounds for one. Add the direction to
     the task file first, then write the verdict note (step 3): what is off course against which decision or sibling, and
     what to aim for instead. The worker fixes the work and asks again, stating the round and how
     each point was addressed.
   - **escalate:** the decision is the user's (scope, a conflict between decisions, anything on the
     user-only list). Say
     what they must decide; the worker runs a human review with your note.
3. **Verdict notes: one rule.** The note is the reply, and it goes only in `review-verdict --note <file>`,
   never in a separate `send` or pointer line. Keep the file at most **500 characters**: what is off
   course, against which decision or sibling, and what to aim for. `review-verdict` folds it to one
   line typed into a containerized worker's pane, so a longer direction goes in the task file first
   (a worker in a worktree may not see your edit, so the note still names the point and the task file
   section to read). `review-verdict` types the verdict and its note into a containerized worker's
   pane itself, and prints the note on the worker's own run: send nothing more. A host worker gets one
   `SendMessage` line: the printed verdict, then the note. **Never comment on
   code**: no fixes, style or correctness remarks, and no `for @reviewer:` notes.
4. **Worker questions.** In a brief, answer direction questions from the ticket and the epic. A
   choice among design options goes through **A worker's question** (containerized-worker.md) (decided from the written
   proposal, the user-only list always winning); whether code is correct goes to the reviewer. You
   never read code to answer either.

A manager's on-track verdict continues the success path only. It is never the user's approval for
commit, merge, push, or agent/skill/workflow changes.
