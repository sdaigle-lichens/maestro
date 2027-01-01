# A finished reply is understood the first time and agents get no wasted or impossible steps

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Code, tests, published instruction text and agent text, this project's own workflow and agent files, rebuilt plugin libs and a plugin version bump (patch). None of these may skip a check: test, reviewer, cold review, human and manager review steps are reopened after a loop-back exactly as today.

(1) A payload note after the label. A last line such as 'HANDOFF: success (payload: <path>)' is not recognised, which cost a resumed agent in tasks 442 and 443. When a label ends with one parenthesised note that starts with 'payload:', read the label without it, wherever labels are read. Also when the path is in backticks: the label pattern stops at a backtick or asterisk and leaves 'success (payload', so a note cut off after '(payload' is dropped too. Any other parenthesised text stays part of the label, since real labels contain parentheses. A FAIL verdict with that line is still a contradiction, and a missing payload file is still reported. When a later run of the same agent id settles with no blocking issue, drop that agent id's earlier 'unrouted' issues, as 'missing' ones already are. Issues of every other kind, and other agents' issues, stay.

(2) 'Blocked' is not 'not finished'. The test agent ended 'blocked' with 104 stale tests still to rewrite and no setup problem, so it was treated as something only the user can fix. Where agents are told about 'blocked', add that work simply left to do is never 'blocked': finish it. Where the orchestrator is told how to handle it, add the first check: if the reply names no setup or environment problem, only work left, resume the same agent with that remaining work and tell neither the user nor the manager to fix anything. When in doubt, treat it as blocked, as today. This covers the injected text, the hand-back gate's label list, the stop judgement's message, the task-status 'BLOCKED on the user' line and 'stop blocked'.

(3) A build step that a fix did not touch. No code, no plan field: one sentence in the routing instructions. A build step reopened by a loop-back may be marked 'skipped' with plan-step when the fix changed nothing it uses; when unsure, resume it; never a test, review, cold review, manager or human stop.

(4) Who to ask. The blocked and unrouted messages in handoff-check.ts and the ASK line in next-action.ts say 'tell the user', while the stop text sends an epic worker to its manager first. Make them say to stop and ask whom 'stop handoff-issues' names, the ambiguous-label message included.

(5) Tests the builder may not edit, decided by the user: the builder must not change tests, yet a known failing test blocks every human review and reviewer step, the cold review that runs before the test step included. In a workflow whose test step comes later, a cold review or human review before that step may go on when every failing test is one the builder listed as broken by its change, with the reason (the brokenTests list of its handoff to the test agent). Any failing test not listed, or without a reason, blocks as today. After the test step nothing changes: the final review, the commit, the merge and the final report need them fixed. The review file at such a stop lists those tests as expected failures, never as green. The orchestrator copies only the brokenTests list and the builder's test run (command, result, tree) into a separate small file and gives the cold reviewer that path, never the builder's test payload, which holds the builder's account of the change. A listed test whose reason looks like a real defect is a FAIL. The exception goes in the published reviewer agent, limited to a review before the test step: the cold reviewer's agent file is generated from it, so regenerate it and never edit it by hand. So a defect cannot pass by being listed, the test agent checks each listed reason against the ticket before adapting the test and returns one that looks like a defect to the builder, and the final reviewer checks the changed assertions of the listed tests. No approval gate changes: a human review at such a stop reports the run as not green, never as affected-green; under manager approval the manager escalates it as today and the user decides, and the manager's reports reference says the user may approve this one case.

(6) The cold review command. Both 'on-track, and `node scripts/guard-diff-check.mjs <base>..HEAD` prints cold-review' labels in this project's maestro.json contain a placeholder that the RUN line prints as is. Drop the range: with no argument the script takes the fork point and counts uncommitted files. Update every text and test that quotes the label.

(7) The Refactor workflow in this project's maestro.json has only success edges, while the refactor agent must hand each finding to a coding agent. Add the full route, copied from the project's other workflows: refactor to backend and to frontend with their existing finding labels; each builder has two condition edges for a finished fix: before handing back it runs `node scripts/guard-diff-check.mjs` and ends with the label to the cold review when that prints cold-review, or with the label to the test agent when it prints skip (the Backend workflow's RUN line cannot do this here, because the builder is off the recorded plan; neither label may use the ', and' plus backticked command form reserved for that line); the cold review goes to the test agent on success and back to the responsible builder on FAIL, and that builder has the existing cold re-review edge; test back to each builder on FAIL; test to the reviewer on success; the reviewer's FAIL edges to test and to each builder. The success path of a run with no finding stays the same.

(8) Smaller stale texts. RI's 'If the hook didn't run, check the line yourself' points to the next command, which settles the log. The test agent's ledger rule no longer says that each round overwrites the same payload file (later rounds have their own file); the ledger stays. The builder's report text names just affected-tests as the project's command for affected tests, once the changes are done.

(9) The ticket's wording binds the builder (code-graph post-mortem p005). In code-graph task 112 the builder built two points differently from the ticket ('every update run that starts must' self-stamp: it left out one kind of run) and said so only afterwards, which cost a manager redirect and a second review round. In the published builder agents (backend, frontend, mobile, infra): build each point as the ticket and its manager direction say; when a point looks wrong or unclear, build it as written and give the reason as a doubt; when it cannot be built as written, end 'partial' naming the point and the choices, before building something else, so the question goes to whom 'stop handoff-issues' names. Never 'blocked' (part 2). In the orchestrator's manager review step: before the request, a choice that contradicts the ticket's text, and that neither the manager nor the user accepted, goes back to the builder that made it, to be built as written. A choice the ticket does not settle stays in the brief's Deviations, as today. A deviation the user or the manager must decide is still asked, never silently dropped.

(10) A known defect is a FAIL (code-graph post-mortem p006). In the same task, by the post-mortem's account, the reviewer answered SUCCESS and named a bug that broke acceptance criterion 1 only as a doubt. The reviewer agent says a FAIL needs a blocker but never what a blocker is. Define it in the published reviewer agent: a defect in the code or tests the task changed, or anything that breaks the ticket or an acceptance criterion, is a blocker, so the verdict is FAIL with the matching label, whatever its size or likelihood. A doubt is only what the reviewer could not confirm, with what would settle it. A defect that was there before the change is named as pre-existing and does not block, unless an acceptance criterion depends on it. Style preferences stay non-blocking. Part 5's listed tests before the test step stay the one exception. Where the orchestrator reads a reviewer's reply, add: a SUCCESS whose doubts state a confirmed defect of the change is not a pass; resume the same reviewer once to give the verdict that fits.

## Acceptance criteria

- [ ] Tests show 'HANDOFF: success (payload: <path>)', the same with the path in backticks, and a condition label followed by such a note route like the bare label, at the hand-back gate, at the stop judgement and in the next action
- [ ] Tests show that a label whose real text contains parentheses is unchanged, that a FAIL verdict with success and a payload note is still refused, and that a missing payload file is still reported
- [ ] A test shows that a later valid reply of the same agent id clears its earlier 'unrouted' issues, and that its issues of other kinds and other agents' issues stay
- [ ] The agents' injected text, the hand-back gate's label list, the stop judgement's message, the task-status blocked line and 'stop blocked' all say that unfinished work is not 'blocked', and the orchestrator-facing ones say to resume the same agent with the remaining work; the wording tests cover it
- [ ] The routing instructions say when a reopened build step may be skipped and that a test, review, cold review, manager or human stop never is; existing loop-back tests pass unchanged
- [ ] No blocked, unrouted, ambiguous or ASK message tells an epic worker to go to the user before the manager; the wording tests cover it
- [ ] The orchestrator text, the human review stop, the reviewer agent, the test agent and the manager's reports reference agree: only failing tests listed with a reason by the builder are accepted, only before the test step, always shown as expected failures and never reported as green; the test agent and the final reviewer check the listed tests; every later stop still refuses any failing test; the approval gates are unchanged
- [ ] The printed cold-review command runs as printed and prints cold-review or skip; a finding in the Refactor workflow reaches a coding agent, its change reaches the tests, the review and, for guarded files, the cold review; a run with no finding takes the same steps as today; the workflow configuration validates; a test follows the next command from a refactor finding on a guarded file through to the cold review
- [ ] The cold reviewer receives the list and the test run in a file that holds nothing else from the builder, and its generated agent file equals a fresh generation
- [ ] The four builder agents say to build the ticket as written, to give a disagreement as a doubt, and to end 'partial' before building something else when it cannot be built as written; the manager review step sends a choice that contradicts the ticket back to its builder before the request, and choices the ticket does not settle still reach the manager; the wording tests cover both
- [ ] The reviewer agent defines a blocker, a doubt and a pre-existing defect as above, the generated cold reviewer carries the same text, and the orchestrator text does not accept a SUCCESS whose doubts state a confirmed defect of the change; the wording tests cover it
- [ ] The full verification passes at the landing (parity needs one host refresh first)

## Touched surfaces

- apps/maestro/src/core/handoff-label.ts, handoff-check.ts, handback-gate.ts, next-action.ts, stop-instructions.ts, runtime-instructions.ts (no plan.ts)
- plugins/maestro/scripts/maestro-task-status.cjs (message only; guarded: cold review), maestro-inject-agent-context.js
- plugins/maestro/templates/maestro/SKILL.md and .claude/skills/maestro/SKILL.md; plugins/maestro/agents/reviewer.md, test.md, backend.md, frontend.md, mobile.md and infra.md; plugins/maestro/skills/maestro-manager/references/reports.md (one sentence)
- .claude/maestro.json (cold-review labels, Refactor workflow), .claude/agents/reviewer--cold-review.md (generated from the reviewer agent), .claude/agents/test.md, .claude/handoffs/backend/reviewer--cold-review.md, .claude/reports/backend.md
- .claude/skills/maestro-architecture (handoff and routing text), .claude/skills/maestro-review-checklist
- generated: plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch)

## Blocked by

- `451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md`
- `452-the-landing-and-manager-instructions-give-one-path-for-the-refresh-reviews-version-bump-and-docker-merges.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q010 (2026-12-31T13:10:47.441Z)

Question:

> # 453: is plan.ts allowed for the Refactor-route fix?
>
> Blocked: the cold re-review and the rest of the path, until this is decided.
>
> Conflict: the ticket's Touched surfaces say "(no plan.ts)". The test agent found a defect. In the Refactor workflow, a cold review SUCCESS resumes @refactor instead of going to @test, because an off-plan step ignores its configured success edge. That breaks AC 8 ("its change reaches the tests"). The builder's fix is in apps/maestro/src/core/plan.ts (`advanceOffPlan`): when an off-plan step succeeds and its success edge targets an agent with no plan step, that agent becomes next. plan.ts is guarded, so it goes through a cold re-review.
>
> Options:
> A. Accept the plan.ts change as a needed deviation, to be named beyond the ticket in the commit request. My pick.
> B. Reject it and move the fix elsewhere (next-action.ts or the workflow edges), so the builder reworks it.
> C. Drop the AC 8 Refactor-to-test leg from this ticket and queue a follow-up.
>
> If unanswered I would assume A and continue to the cold re-review.

Answer:

> Option A, with two additions to the Refactor workflow. This is the user's answer to q010 (scope), not an approval of the commit or merge.
>
> Keep: the `advanceOffPlan` change in apps/maestro/src/core/plan.ts. It replaces "(no plan.ts)" in Touched surfaces.
>
> Change, in the Refactor workflow of .claude/maestro.json only:
> 1. Add a success edge from each builder (backend, frontend) to reviewer--cold-review. Today a builder ending with a bare `HANDOFF: success` resumes @refactor, which can finish the plan with no cold review, tests or review.
> 2. Remove the two edges "a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review" (backend and frontend to reviewer). They let a guarded fix skip cold review and tests. This replaces the acceptance of these edges in review m024. Reword the "a finding's fix is done ..." labels so they also cover a fix asked for by @reviewer or @test. Leave the same edges in the other workflows as they are.
>
> Also: the off-plan success note prints `edge "" leads to @test` (next-action.ts, about line 194): print "success".
>
> Tests to add (extend existing ones where they fit):
> - Refactor, full chain to `done`: refactor, builder, cold review, test, reviewer, refactor resumed; `done` refused midway
> - two findings in sequence
> - FAIL loops from cold review, test and reviewer, for both builders
> - a builder ending with bare `success` goes to cold review
> - a guarded fix after a reviewer FAIL goes to cold review
> - a run with no finding takes the same steps as today
> - `advanceOffPlan` directly: off-plan target, target that is not an agent, all steps finished
> - a pending review stop survives an off-plan success
> - the other workflows of this project and the published seeds keep their step order
>
> Out of scope, do not fix here: repeated off-plan rounds reusing the same handoff file, and the two-cold-round limit not being enforced in code. State both as known limits in the commit request.
>
> Then rebuild the generated files, run the cold re-review on the final guarded code, and continue. In the commit request, name plan.ts, the two workflow changes and `step-names.ts` as beyond the ticket.
>
> This worktree needs a host install and refresh: file it as a question once the code is final, before the final review.

### q011 (2026-12-31T13:22:22.229Z)

Question:

> # 453: host install and refresh:runtime for the worktree
>
> Blocked: the final review (@reviewer). A known failing test blocks the reviewer step.
>
> Code is final after the cold review (round 2) and the tests (round 3). The tree is d886e588 plus uncommitted work, write-tree 00646db7480211ecd246fcfe7b5f232d42eb03c5. `just affected-tests`: 5055 passed, 3 failed, 9 skipped.
>
> The 3 failures are parity.test.ts 066 and 087 and worktree-merge.test.ts 076. Twelve `.claude/scripts` mirrors differ from `plugins/maestro`; the container can't run refresh:runtime.
>
> Needed: the user runs this on the HOST, then pastes the output:
>
>     ! cd /Users/samuel-d/Documents/gits/maestro-task-453 && pnpm install && pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-453 refresh:runtime
>
> After that I rerun `just affected-tests` here. If it's green, the final review starts.
>
> If unanswered I wait; the reviewer is not dispatched on a red run.

Answer:

> The user ran the install and `refresh:runtime` on the host for this worktree. I compared the scripts in plugins/maestro/scripts (and lib/) with their .claude/scripts copies.
>
> Rerun `just affected-tests` on the current tree. If it passes, start the final review. If parity (066, 087) or worktree-merge (076) still fails, send the failing file names as a question; don't dispatch the reviewer.
>
> If guarded code changes again after this, the copies go stale: ask for another refresh. This is not an approval of the commit or merge.
