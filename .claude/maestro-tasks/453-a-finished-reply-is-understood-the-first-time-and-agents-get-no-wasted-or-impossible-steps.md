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
- [ ] The full verification passes at the landing (parity needs one host refresh first)

## Touched surfaces

- apps/maestro/src/core/handoff-label.ts, handoff-check.ts, handback-gate.ts, next-action.ts, stop-instructions.ts, runtime-instructions.ts (no plan.ts)
- plugins/maestro/scripts/maestro-task-status.cjs (message only; guarded: cold review), maestro-inject-agent-context.js
- plugins/maestro/templates/maestro/SKILL.md and .claude/skills/maestro/SKILL.md; plugins/maestro/agents/reviewer.md and test.md; plugins/maestro/skills/maestro-manager/references/reports.md (one sentence)
- .claude/maestro.json (cold-review labels, Refactor workflow), .claude/agents/reviewer--cold-review.md (generated from the reviewer agent), .claude/agents/test.md, .claude/handoffs/backend/reviewer--cold-review.md, .claude/reports/backend.md
- .claude/skills/maestro-architecture (handoff and routing text), .claude/skills/maestro-review-checklist
- generated: plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch)

## Blocked by

- `451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md`
- `452-the-landing-and-manager-instructions-give-one-path-for-the-refresh-reviews-version-bump-and-docker-merges.md`
