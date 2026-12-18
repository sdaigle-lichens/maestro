# After the manager-sidebar epic, the relay cuts from 338 are checked against real runs and the deferred cuts are re-evaluated

> Closed without work: split by the user's decision into 342 (338's gaps and review findings) and 343 (the evaluation and deferred cuts).

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 338 cut model turns from the worker-to-manager relay. Its candidate list (.claude/maestro-tasks/notes/338-candidates.md) records what the user decided on 2026-12-18. This task runs after 338 and the manager-sidebar epic's open tasks have landed, and has two parts.

Part 1, evaluation (no code). Read the post-mortems, and the session logs where they exist, of the tasks run after 338 landed, chiefly the manager-sidebar epic's. Look for snags caused by 338's relay changes:
- P0: pane checks on deliverToWorker.
- #7: reports inlining entry bodies.
- 1a: approval-request --file.
- 4a: approval-request without the prior approval-check under manager_approval.
- 4b: approve and approval-escalate typing the pane line.
- 1c: the manager trusting the recording hook's accepted line.
- #3: review-verdict --note.
- #5: no ack reply for done reports.
- O1: a fresh `of` instead of the approval check outside an epic.
- #2: the worker-question hook filing the question itself.
Confirm the manager-worker flow still works, and that each deciding session (the user, the manager or the worker) still received what it decides. Name each snag with its evidence and propose a fix or a revert for it.

Part 2, the deferred candidates. Re-evaluate each of these and cut more where the evidence supports it:
- 1b: the human-review recording hook types "answer recorded, run approval-check" into a Docker worker's pane. It needs P0, an isolation.test.ts spawn allow-list entry, and a test that a rejection never types "approved".
- #6: drop a host worker's second-path SendMessage while a doorbell heartbeat is fresh. The heartbeat is the watch_epic test event, recorded in epic state.
- O2: the `excluded <id>` print-then-run pairs. The printed path depends on the installed plugin.
- O4: `handoff-issues` after every subagent. It needs a probe that SubagentStop output reaches the orchestrator.
- O5: an automatic `plan-step <label> done` on a success HANDOFF. It must never mark a FAIL or an interim stop.

Same rules as 338. First write a ranked candidate list: part 1's fixes plus the deferred items, each with its evidence, its saving and its risk. The user approves which items to build, and nothing is built before that. Then build only the approved items: code, tests, skill or hook text as each needs. Regenerate the plugin libs and refresh this repo's mirrors where a plugin-entries source changes. Bump the maestro plugin's plugin.json by one patch version. Security guard denial text is never cut (token-saving epic decision).

## Acceptance criteria

- [ ] A written evaluation covers every 338 change listed: snag found or not, its evidence (post-mortem item, session log or report), and whether each deciding session still received what it decides.
- [ ] A ranked candidate list covers part 1's fixes and the five deferred items (1b, #6, O2, O4, O5), each with its evidence, saving and risk, and is shown to the user before anything is built.
- [ ] Only the items the user approves are built; each has a test proving its behaviour, and the record of the user's choices is kept with the candidate list.
- [ ] 1b, if built: a rejected human review never types "approved" or "answer recorded" text that reads as an approval into a pane, proven by a test.
- [ ] O5, if built: a FAIL or interim stop is never marked done, proven by a test.
- [ ] No security guard denial text is shortened or removed.
- [ ] plugins/maestro plugin.json is bumped one patch version, the generated libs and mirrors match their sources (parity test), and the full verification is green at the landing.

## Manager direction

338's done report (token-saving inbox r052) left these known gaps. Weigh each in part 2's candidate list beside the deferred items:

- #2: re-asking a question after the worker-question hook filed it and showed its refusal files a duplicate.
- #2: a filing that fails part-way through a multi-question call can lead to a double filing.
- deliverToWorker and sendToWorker each carry their own copy of the pane checks.
- 338's negative controls were not run against its final commit.
- The plugin-libs-parity skill's export list was not updated for 338's new exports.

## Touched surfaces

- .claude/maestro-tasks/notes/ (evaluation and candidate list)
- apps/maestro/src/core/plugin-entries/* (epic, approval, hook entries, only for approved items)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors (pnpm refresh:runtime)
- plugins/maestro/skills/maestro-manager and the land-the-task skills (only for approved items)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

- `338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md`
- `267-the-maestro-app-shows-every-live-epic-manager-in-herdr-as-an-avatar-in-a-right-hand-rail-with-a-needs-you-badge.md`
- `268-a-manager-s-page-shows-its-conversation-and-open-question-and-the-user-replies-from-the-maestro-app.md`
- `269-the-manager-page-answers-approval-and-permission-menus-with-buttons.md`
- `270-the-manager-reply-box-completes-skills-agents-and-files-and-keeps-a-draft.md`
