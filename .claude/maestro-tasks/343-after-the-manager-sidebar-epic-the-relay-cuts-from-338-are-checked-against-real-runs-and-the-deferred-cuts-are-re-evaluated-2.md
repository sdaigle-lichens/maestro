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
