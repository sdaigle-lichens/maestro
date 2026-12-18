# The relay from 338 has no known gaps left: no duplicate question filings, one pane check, an empty report is refused, and its review findings are closed

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 338 cut model turns from the worker-manager relay and landed with known gaps and code-review findings it did not fix. Close them, in code, tests, skill text and messages in source code (usage text included), with a plugin patch bump and regenerated libs and mirrors.

Known gaps from 338's done report (token-saving inbox r052):
1. The worker-question hook (#2): re-asking a question after the hook filed it and showed its refusal files a duplicate question.
2. The same hook: a filing that fails part-way through a multi-question call can lead to a double filing.
3. deliverToWorker and sendToWorker each carry their own copy of the pane checks; keep one.
4. Re-run 338's negative controls against the landed commit and record the result in the task's notes.
5. The plugin-libs-parity skill (apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md) export list was not updated for 338's new maestro-epic exports. The builder updates it.
6. `maestro-epic.cjs report` accepts an empty or whitespace-only body with no commit SHA (assumed, unverified: declaresDone("") is false so checkReportCommit skips it; see maestro-epic.cjs and landing-guards.ts). It happened twice in token-saving (r044, r051; post-mortem p020). Refuse such a report, with a test.

Code-review findings on 338 the user moved here (inbox r054):
- S3: O1's fresh `of` call adds a turn at every stop in an epic or container, and 338's totals miss it. Present O1's design to the user again with the real cost; the user re-decides it before anything is built.
- S4: approval-escalate types nothing into the worker's pane. Either correct 338's candidate and follow-up notes to say so, or build it; the user picks.
- S5: end-to-end tests: the CLI approve and review-verdict --note reaching the pane runner; a container's confirming review-verdict getting the note on both branches; a rejection's typed approve line at CLI level.
- M1: maestro-epic.cjs usage text lacks 338's new flags.
- M2: filed question files are left untracked in the worktree's notes/ folder.
- M3: the manager skill contradicts itself on verdict notes (a file versus typed text) and sets no length cap.
- M4: one line in the guard-design skill on worker text shown to the manager; the "(N lines: read the file)" hint is printed when the character cap is hit.

No security guard denial text is shortened or removed. A rejected approval never produces text that reads as an approval.

## Acceptance criteria

- [ ] Re-asking after a filed question's refusal, and a multi-question call that fails part-way, each file every question at most once, proven by tests.
- [ ] One shared pane check serves deliverToWorker and sendToWorker; their existing tests still pass.
- [ ] 338's negative controls are re-run against the landed commit and the result is written in the task's notes.
- [ ] The plugin-libs-parity skill lists maestro-epic's current exports.
- [ ] `maestro-epic.cjs report` refuses an empty or whitespace-only body, proven by a test.
- [ ] S3: O1's real cost is shown to the user and their decision is recorded before any O1 change is built.
- [ ] S4: either the notes say approval-escalate types nothing, or it types a line, as the user chose, with a test if built.
- [ ] S5's three end-to-end tests exist and pass.
- [ ] M1 to M4 are fixed: usage text names the new flags, no filed question file is left untracked, the manager skill gives one rule for verdict notes with a length cap, guard-design has the line and the hint matches the cap that was hit.
- [ ] No security guard denial text is shortened or removed, and a rejection never reads as an approval anywhere this task touches.
- [ ] plugins/maestro plugin.json is bumped one patch version, the generated libs and mirrors match their sources (parity test), and the full verification is green at the landing.

## Touched surfaces

- plugins/maestro/scripts/maestro-worker-question-gate.js
- apps/maestro/src/core/worker-question-filing.ts, worker-delivery.ts, landing-guards.ts, epics.ts, manager-approval.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts and plugins/maestro/scripts/maestro-epic.cjs
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors (pnpm refresh:runtime)
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/guard-design/SKILL.md (host-run change at merge)
- apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md (host-run change at merge)
- .claude/maestro-tasks/notes/
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

- `338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q007 (2026-12-18T11:35:22.102Z)

Question:

> # 342 question S4: approval-escalate types nothing into the worker's pane — correct the notes, or build it?
>
> Confirmed in maestro-epic.cjs: `approval-escalate` records the escalation and prints the AskUserQuestion text for the manager; unlike `approve` it types no `[manager message]` line into a Docker worker's pane. 338's candidate row 4b and the follow-up request say both commands type it.
>
> ## Options
> 1. **Correct the notes (recommended):** 338-candidates.md row 4b and 338-followup-request.md say approval-escalate types nothing. Reason: at escalate time the user has not answered yet, so the only useful line ("answer recorded, run approval-check") belongs after the recording hook, which is candidate 1b, already deferred to task 341. A line typed at escalate time would only say "wait", and the worker is already waiting.
> 2. **Build it:** approval-escalate types "escalated to the user; wait, then run approval-check" into the Docker pane through the shared pane check, with a test that it never reads as an approval. Saves no turn (the worker still waits for the answer); adds one pane write per escalation.
>
> If unanswered I would do option 1.

Answer:

> S4: the user chose option 1, correct the notes. 338-candidates.md row 4b and 338-followup-request.md should say approval-escalate types nothing into the pane; the "answer recorded" line belongs to deferred cut 1b (task 343). Build nothing for it. q006 (O1) is still open: the user asked for a plan-reviewer read first, so wait for that answer before building O1.

### q006 (2026-12-18T11:59:25.083Z)

Question:

> # 342 question S3: keep, narrow or revert O1 (the fresh `of` call before each approval stop)?
>
> Task 342 asks the user to re-decide O1 with its real cost before anything is built.
>
> ## What O1 does today (landed with 338)
> Before every approval stop (human review, commit, merge: 3 per task) the worker runs `maestro-epic.cjs of "<task>"` again. Empty + exit 0 -> no epic, skip the check and ask the user. Otherwise it runs the check as before (host: `excluded approval-check` print + run = 2 turns; container: `approval-check` 1 turn; manager_approval container: `approval-request` 1 turn).
>
> ## Real cost (338's totals counted only the saving)
> | Task kind | Before 338, per stop | With O1, per stop | Per task (3 stops) |
> | --- | --- | --- | --- |
> | No epic, host worker | 2 | 1 | -3 turns |
> | No epic, container | 1 | 1 | 0 |
> | In an epic (every route, host or container) | 1-2 | 2-3 | **+3 turns** |
> Every token-saving task is in an epic, so O1 costs this epic 3 worker turns per task.
>
> ## Options
> 1. **Narrow O1 (recommended):** run the fresh `of` only while the task is not known to be in an epic. Once Step 2's `of` (or a later one) printed a slug, go straight to the check / `approval-request`. Safe because only "in an epic" is reused, never "no epic" (O3's rule), and the check re-reads: a since-unlinked task gets NOT-APPLICABLE / FALLBACK and the user is asked. Cost: epic tasks +0, no-epic host tasks keep -3. Template wording change only (tpl:82), plus 338's notes corrected.
> 2. **Revert O1:** always run the check, no `of`. Epic tasks +0, no-epic host tasks lose their -3. Template wording only.
> 3. **Keep O1 as landed:** +3 turns per epic task; only 338's notes are corrected to count the cost.
>
> If unanswered I would build option 1.

Answer:

> O1 (S3): the user chose option 1, narrow. Run the fresh `of` before an approval stop only while the task is not yet known to be in an epic; once an `of` in this run printed a slug, go straight to the check or approval-request. Keep the tpl:82 sentence that a refused call or a non-zero exit has not answered and the check runs (never read it as "no epic"). Correct 338s notes to count the real cost, including that each extra review round is one more stop (plan-reviewer finding). Template wording plus notes only.

### q008 (2026-12-18T12:06:58.055Z)

Question:

> # 342: host refresh needed before the commit stop
>
> Task 342's plugin changes are complete (reviewed SUCCESS). The container cannot write .claude/scripts or the rendered orchestrator, so please have the user run on the HOST, exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-342 refresh:runtime
>
> Then answer "ran" (or paste any error). After it I re-run the parity test and the affected tests, then send the commit approval request. If unanswered I keep waiting; I will not commit with stale mirrors.

Answer:

> ran: the user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-342 refresh:runtime on the host and reported it done, no error pasted. Re-run the parity test and the affected tests, then send the commit approval request.

### q009 (2026-12-18T12:25:39.762Z)

Question:

> # 342: second host refresh needed (seed scope addition)
>
> The approved seed fix (handoff-seeds.ts: test/reviewer and backend/reviewer seeds aligned with their tracked files; backend/test left alone, it is a project override that predates eb7eaef8) regenerated two libs: maestro-session.cjs and maestro-handoff-defaults.cjs. The container cannot write the .claude/scripts mirrors, so please have the user run on the HOST, exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-342 refresh:runtime
>
> Then answer "ran". After it I rerun parity and the affected tests, commit (under the merge-turn commit approval, or a new request if the gate asks), rerun `tested --base 8de54466`, and send the merge request when green.
>
> For you to decide (not blocking): should the backend/test seed also take the project's grammar/consumers/sourceFindings text; and no test ties tracked backend/reviewer.md to its seed as test-hints-155 does for test/reviewer.

Answer:

> ran: the user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-342 refresh:runtime on the host. Your two side questions: (1) leave the backend/test seed as it is (aligning it would change every project default, outside the approved scope); (2) no new pinning test for backend/reviewer in 342. Rerun parity and the affected tests, commit, rerun tested --base 8de54466, and send the merge request when green.
