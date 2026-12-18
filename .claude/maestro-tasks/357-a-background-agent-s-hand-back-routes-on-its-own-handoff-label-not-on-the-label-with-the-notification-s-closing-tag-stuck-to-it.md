# A background agent's hand-back routes on its own HANDOFF label, not on the label with the notification's closing tag stuck to it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem p035 (token-saving, worker 353's run): when a builder or other subagent runs in the background, its report reaches the orchestrator inside Claude Code's task-notification wrapper, and the report's last line ends `HANDOFF: <label></result>` with no newline before the closing tag. The hand-back parsing keeps that tag as part of the label, so `success</result>` found no route (NO ROUTE, twice: test and scribe) and a `PARTIAL: ...</result>` label was routed only as a near-miss; the run had to be routed by hand three times.

Fix it where the notification is unwrapped: the report text of a task-notification is the body of its result element only, without the wrapper's other elements (a HANDOFF line quoted in the summary must not count). Verified: the next-action code's envelope parser passes the whole notification body on today, and the shared label pattern captures up to end of line. Decide and record in the done report whether the shared label normaliser should also drop a trailing closing tag as a defence; if it does, every caller of the shared label reading (stop hook, hand-back gate and judge, task-status next) keeps its tests green and a label that really contains `<` is unchanged. State whether the task-status `next` path can re-read wrapped text from the session log.

Tests: a fixture copied from a real task-notification whose result ends `HANDOFF: <label></result>`, saved before this task starts as .claude/maestro-tasks/notes/p035-task-notification.txt (the host session that ran it is not readable from a worker container; the user decides who copies it). If that note is missing at start, say so in the done report and mark the fixture reconstructed. Cases: `success` (was NO ROUTE), a condition label with a colon such as `PARTIAL: ...` (was a near-miss), no entry recorded in handoff issues, and the same through the next-action hook script.

Also from 353's investigation (report r090): a later investigation-only report that quoted an old HANDOFF line was settled as a fresh PARTIAL hand-back with a missing payload. Cover it with a test, or say in the done report why it is out of reach.

### Part 2: a forward edge never passes over an unfinished review stop (user, 2026-12-18: folded in here)

353 found (r090, reproduced in a throwaway HOME) that the plan advance lets a forward condition edge jump over a manager or human review stop that is not finished: "Backend - Simple"'s `backend -> test` PARTIAL edge printed `NEXT: Task @test; skips: manager review`, while the review gate still names manager review round 1 as the current stop and `done` still waits on it. The templates call manager and human review "a hard stop, never bypassed". The trailing tag of Part 1 played no part in this. Verified by 353, not re-read by the planner: plan.ts advancePlan's forward-edge branch sets the route target with no review check, nextStepIndex returns it first, and next-action.ts handles a review stop only when it is the target itself.

Fix: a forward edge whose span holds an unfinished manager or human review stop routes to that stop first, and the edge's target runs after the stop clears; the printed route and the review gate then agree. Loop-backs are unchanged (they still list what they skip). No workflow config change. Tests in the plan and next-action suites, including that no `skips:` line ever names a review stop on a forward edge.

Plugin code: plugin.json patch bump, generated plugin libs regenerated and .claude/scripts mirrors refreshed (pnpm refresh:runtime), parity test. Blocked on task 352 so the next-action code is on the guarded list and this change goes through the cold review.

## Acceptance criteria

- [ ] A task-notification hand-back whose last line is `HANDOFF: success</result>` routes on `success`, and one ending `HANDOFF: PARTIAL: ...</result>` routes on the exact PARTIAL label, with nothing recorded in handoff issues
- [ ] A HANDOFF line inside the notification's summary is never read as the hand-back
- [ ] Tests include the fixture from notes/p035-task-notification.txt, or the done report says the note was missing and the fixture is reconstructed
- [ ] The done report records whether the shared label normaliser also drops a trailing closing tag, and whether the task-status next path can see wrapped text; any change to the shared reading keeps every caller's tests green
- [ ] A quoted old HANDOFF line in a later investigation-only report is not settled as a fresh hand-back, or the done report says why it is out of reach
- [ ] A forward condition edge over an unfinished manager or human review stop routes to that stop first, then to the edge's target; the printed next action and the review gate agree; loop-backs are unchanged
- [ ] plugin.json patch bumped; pnpm refresh:runtime run and the parity test passes; full verification green at the landing

## Touched surfaces

- apps/maestro/src/core/next-action.ts (envelope parsing; on 352's guarded list, so cold-reviewed)
- apps/maestro/src/core/handoff-label.ts (only if the defence is chosen; shared by the stop hook, hand-back gate and judge)
- apps/maestro/src/core/plan.ts (advancePlan, nextStepIndex) and human-review-gate.ts if the gate needs to agree
- apps/maestro/test/core/next-action-348.test.ts, next-action-348-hooks.test.ts, plan tests
- generated plugins/maestro/scripts/lib/*.cjs and their .claude/scripts mirrors (shared)
- plugins/maestro/.claude-plugin/plugin.json (version, shared)
- parallel OK with 350, 352, 355 and 356; merges after 350 and 355, merges main in its merge turn, re-bumps and reruns pnpm refresh:runtime

## Blocked by

- `352-the-guard-list-sends-a-change-to-the-code-built-plan-through-the-cold-review.md`
- `353-why-pnpm-refresh-runtime-writes-maestro-hooks-into-this-repo-s-tracked-claude-settings-json-is-found-and-the-user-picks-the-fix.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q018 (2026-12-18T21:18:58.803Z)

Question:

> # Task 357: @backend hand-back has no route (the p035 bug itself)
>
> @backend finished its round with verdict SUCCESS and a report whose last line is `HANDOFF: success`. The report reached me through a task-notification, so the runtime read the label as `success</result>`. That is exactly the bug this task fixes, and the installed runtime does not have the fix yet. handoff-issues flags it as NO ROUTE in workflow "Backend". No condition edge fits.
>
> What I need decided: may I route it as `success`, the Backend success path's next step (manager review, whose brief I'd write next)?
>
> If unanswered, I would assume: route on `success`, run the manager review stop, and tell the user in one line that the label was read with the notification's closing tag stuck to it.
>
> Options:
> - Route as success → manager review: the agent's own verdict is SUCCESS, and the stuck tag is a wrapper artefact.
> - Stop the task: nothing proceeds until the user decides; no benefit, since the label is unambiguous.

Answer:

> Route as success to the manager review: the stuck closing tag is the known p035 bug this task fixes, and the agent's verdict is SUCCESS. Do the same for any later step whose label arrives as 'success</result>' in this run, without asking again; note each case in your done report.

### q020 (2026-12-18T21:38:46.801Z)

Question:

> # Task 357: host refresh needed before the commit stop
>
> The plugin changes for task 357 are complete: plugin.json 0.16.122, plugin libs regenerated, reviewed. This container cannot write .claude/scripts or .claude/settings.json, so the mirrors are stale. The parity test fails only on the two .claude/scripts/lib mirror checks (maestro-session.cjs, maestro-epic.cjs).
>
> Please have the user run this on the HOST, pasted with !, exactly:
>
>     pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-357 refresh:runtime
>
> (Plain `pnpm refresh:runtime` would refresh the main checkout instead.)
>
> What I need: an answer once it has run (OK, or its output if it failed). Then I re-run the parity test and the affected tests, and only then send the commit request.
>
> If unanswered: I wait. I won't commit with stale mirrors.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-357 refresh:runtime on the host: done. The worktree now shows the two .claude/scripts/lib mirrors updated and .claude/maestro.json runtimeVersion 0.16.122 (from the refresh; include it). Re-run parity and the affected tests, then send the commit request.

### q022 (2026-12-18T21:56:57.916Z)

Question:

> # Task 357 merge turn: host refresh needed to resolve the mirror conflict
>
> Merged eefa929c into task-357 (not committed yet). The only conflicts were plugins/maestro/scripts/lib/maestro-epic.cjs and its mirror .claude/scripts/lib/maestro-epic.cjs. The plugin lib is rebuilt with `just plugin-libs` from the merged source (no markers). plugin.json and .claude/maestro.json runtimeVersion are set to 0.16.123. The type check is green on the merged tree.
>
> The mirror .claude/scripts/lib/maestro-epic.cjs still holds conflict markers, and this container can't write .claude/scripts. Please have the user run this on the HOST, pasted with !, exactly:
>
>     pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-357 refresh:runtime
>
> Then answer when it has run (OK, or its output if it failed). I will run the parity test and the affected tests, stage both files, commit the merge under the commit approval, then run tested --base eefa929c.
>
> If unanswered: I wait; I won't commit a mirror with conflict markers.
>
> Note: the worktree's .claude/scripts/maestro-epic.cjs cannot load until the refresh (it requires the conflicted mirror lib), so this question was filed with plugins/maestro/scripts/maestro-epic.cjs.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-357 refresh:runtime on the host: done. .claude/scripts/lib/maestro-epic.cjs now has no conflict markers (still unmerged in the index: stage it), and .claude/maestro.json shows runtimeVersion 0.16.123 unstaged (stage it too). Run parity and the affected tests, commit the merge, run tested --base eefa929c, then ask for the merge approval.
