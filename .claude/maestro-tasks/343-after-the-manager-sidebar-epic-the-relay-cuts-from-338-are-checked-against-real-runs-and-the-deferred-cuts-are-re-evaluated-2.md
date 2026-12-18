# After the manager-sidebar epic, the relay cuts from 338 are checked against real runs and the deferred cuts are re-evaluated

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Part 1, evaluation. Once the manager-sidebar epic (267 to 270) has run under 338's relay, check each of 338's built relay items (P0, #7, 1a, 4a, 4b, 1c, #3, #5, O1, #2) against real runs. Evidence sources: .claude/epics/manager-sidebar/ (post-mortem.json, state.json, inbox/, .verdicts/, .answers/) and the same files under .claude/epics/token-saving/, including token-saving post-mortem items p016 to p020. Session logs are wiped at SessionEnd, so they are not a source. Each item needs positive evidence (for example a verdict record followed by the worker's next action), or is marked "not exercised" with the route that would exercise it (O1 never runs in an epic; host-worker paths only if a run hit them). The window may widen to every managed run after 338 landed. If the manager-sidebar epic stalls, the user may release this task on the runs available so far.

Part 2, re-evaluation. Re-evaluate the deferred cuts 1b, #6, O2, O4 and O5 as a ranked candidate list for the user to approve item by item before anything is built. Plan-review corrections to carry: #6's "doorbell heartbeat recorded in epic state" does not exist (watch_epic only sends a test event): the record must be built, written by the receiving manager, and a sent but unreceived test event never counts as fresh. Tie p019 to O5: a non-agent plan step such as mark-task-done is never auto-marked and never blocks done. Re-check 1b against 269's landed behaviour (a typed line versus the app's key presses in the same pane); 1b touches maestro-human-review-gate.js and the spawn allow-list in apps/maestro/test/isolation.test.ts.

Build only what the user approves, with tests, a plugin patch bump and regenerated libs and mirrors.

## Acceptance criteria

- [ ] A notes file lists every 338 relay item with its evidence or "not exercised" and the route it needs.
- [ ] A ranked candidate list of 1b, #6, O2, O4 and O5 is shown to the user, and the user's choices are recorded with it.
- [ ] Only the items the user approves are built; each has a test proving its behaviour.
- [ ] 1b, if built: a rejected human review never types text that reads as an approval into a pane, proven by a test.
- [ ] #6, if built: a doorbell record counts only when the receiving manager wrote it, proven by a test.
- [ ] O5, if built: a FAIL or interim stop is never marked done, proven by a test.
- [ ] No security guard denial text is shortened or removed.
- [ ] plugins/maestro plugin.json is bumped one patch version, the generated libs and mirrors match their sources (parity test), and the full verification is green at the landing.

## Touched surfaces

- .claude/maestro-tasks/notes/ (evaluation and candidate list)
- apps/maestro/src/core/plugin-entries/* (epic, approval, hook entries, only for approved items)
- plugins/maestro/scripts/maestro-human-review-gate.js and apps/maestro/test/isolation.test.ts (1b only)
- plugins/maestro/scripts/maestro-epic-channel.cjs (#6 only)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors (pnpm refresh:runtime)
- plugins/maestro/skills/maestro-manager and the land-the-task skills (only for approved items)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

- `342-the-relay-from-338-has-no-known-gaps-left-no-duplicate-question-filings-one-pane-check-an-empty-report-is-refused-and-its-review-findings-are-closed.md`
- `267-the-maestro-app-shows-every-live-epic-manager-in-herdr-as-an-avatar-in-a-right-hand-rail-with-a-needs-you-badge.md`
- `268-a-manager-s-page-shows-its-conversation-and-open-question-and-the-user-replies-from-the-maestro-app.md`
- `269-the-manager-page-answers-approval-and-permission-menus-with-buttons.md`
- `270-the-manager-reply-box-completes-skills-agents-and-files-and-keeps-a-draft.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q012 (2026-12-18T17:24:09.901Z)

Question:

> # 343: which deferred relay cuts to build? (the user's choice, item by item)
>
> Ranked list (full reasoning: /Users/samueldaigle/Documents/gits/maestro-task-343/.claude/maestro-tasks/notes/343-deferred-candidates.md; evidence: /Users/samueldaigle/Documents/gits/maestro-task-343/.claude/maestro-tasks/notes/343-relay-evaluation.md)
>
> 1. **O5, narrowed to p019**: recommended **build**. `plan` refuses a `mark-task-done` step (a non-agent step that is never auto-marked and never blocks `done`). This slip made the first `done` fail 4 times (p005, p008, p009, p019). The rest of O5 (auto-marking steps done) is left out. Cost: one plugin-entry change, a test, a patch bump and a regenerate.
> 2. **1b**: recommended **don't build**. 1c already cut this relay to one call, and the records show the worker hearing back about 5 s after the answer was recorded. No collision with 269's key presses (those go to the manager's pane). The remaining risk is typing into a worker pane while it shows a menu, and 1b would put a herdr spawn inside the hook that signs approval records.
> 3. **O4**: recommended **don't build**. It first needs a test that SubagentStop output reaches the orchestrator, and nothing shows the step is needed.
> 4. **#6**: recommended **don't build**. No host worker ran after 338. If it is built later, the receiving manager writes the record, and a test event that was sent but not received never counts.
> 5. **O2**: recommended **don't build**. Commands written into the skills at update time can go stale, and the saving was never measured.
>
> What I need decided: build or don't build, for each of O5, 1b, O4, #6 and O2.
> If unanswered, I would assume: build only O5 (the narrowed version) and record the other four as "don't build".

Answer:

> The user's choice, item by item (asked in the manager session): O5, narrowed to p019, BUILD: plan refuses a mark-task-done step; the rest of O5 (auto-marking steps done) stays out. 1b: don't build. O4: don't build. #6: don't build. O2: don't build. Record these choices with the ranked list, then build only O5 with its test, a plugin patch bump and regenerated libs and mirrors. Merge hold still applies: no merge turn until the user has reviewed 343.
