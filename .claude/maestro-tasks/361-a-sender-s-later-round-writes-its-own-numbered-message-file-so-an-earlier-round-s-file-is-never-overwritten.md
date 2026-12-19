# A sender's later round writes its own numbered message file, so an earlier round's file is never overwritten

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today every sender writes its payload for a receiver to one fixed channel file name, `<sender>.1.md`, so round 2 of a loop-back replaces round 1's file (post-mortem p031; task 360's note .claude/maestro-tasks/notes/360-agent-message-files-missing-or-overwritten.md, user's pick option 1). Make the name per round: `<sender>.<round>.md`, with round = `round_base + loopbacks + 1` from the session plan (see F12; `round_base` is absent, i.e. 0, until a plan is rebuilt); round 1 stays `.1.md`, and a session with no plan, a meeting or a skill step behaves exactly as today. Exception, deliberate (F3): the scribe lane keeps `.1.md`, so a later round's ordinary payload to the scribe still overwrites an undelivered earlier one there.

Decisions settled in the plan reviews (F1-F5 in the first review, F6-F12 in the second; user's answers on F4, F9 and F12):
- F1: a resumed sender never sees the inject hook's route text (SubagentStart additionalContext is dropped on a SendMessage resume), so the new round's write path must travel in the orchestrator's resume message: a `write: <file>` part beside the existing `deliver:` and `missing:` parts, built by the next-action command (`agentAction`) and by resume-target's fallback. A cold sender gets it in its route text as today.
- F6: the orchestrator template (`plugins/maestro/templates/maestro/SKILL.md`, the `NEXT: SendMessage ... deliver:` line and the resume-target fallback line) tells the orchestrator to pass every `write:` path in the resume SendMessage, telling the sender to write its payload there. The rendered orchestrator's STEPS come through `refresh:runtime`.
- F2: the loop-back count is raised after the sender has already written its file, so no reader computes an exact expected name from the current count. Every reader and checker matches by sender + any `.<n>.md` + the F9 rule below, as the stop hook's check already does by sender + written-since. Numbers may skip (the count is plan-wide).
- F8: that matching rule also covers the readers of a recorded `missing_payload` issue: `dropResolvedMissingPayloads` (resume-target and `handoff-issues`) and `payloadDeliveredAfter` (the post-mortem). They match by sender + `.<n>.md` + mtime, never the exact name stored in the issue.
- F9 (user's pick a): a file counts for a sender's stretch only if its number is at least the round that stretch was given (in its cold route text or its `write:`). The given round is recorded when it is handed out, keyed by `agent_id`, in `session.json` beside `resume_deliveries` (written by next-action, resume-target's fallback and the inject hook for a cold start); the checkers read the record and never recompute the round. With no record, they keep today's rule: any `<sender>.<n>.md` written since `agentRunStartedAt`. Edge cases that stay open and are not defects: a cold sender has no gap (its new `agent_id` gives a fresh run start); a session with no plan is always round 1, so the rule reduces to today's; skipped numbers and parallel count bumps have no effect (only the lower bound matters and the given round is recorded); a sender resumed after several loop-backs simply gets a higher round. A sender resumed after an interim stop without a loop-back keeps the same round, so its earlier file still counts (task 160's case).
- F12 (user's pick b'): a workflow switch (`maestro-set-session-workflow.cjs`, which rebuilds the plan with `planForWorkflow`) or a `rerecordPlan` with no old steps builds a fresh plan with the count at 0. When such a fresh plan is built while the scope already holds lane files, store `round_base` on the plan: the highest `<n>` used by any sender in the scope's non-scribe lanes and their `.consumed/`. This scan runs once, at the rebuild; nothing else reads `.consumed/` for it. The review stop's round (`1 + loopbacks + doneReviews`) and next-action's printed round are unchanged: only file names use `round_base`. Accepted edges: a cleaned `.consumed/` can let a new number meet an already delivered copy, which `retire` then renames over (that older consumed copy is lost and `payloadDeliveredAfter` sees only the newer one); a hand edit lowering `loopbacks` in `session.json` is not covered; a task switch changes the scope and needs nothing.
- F3: the scribe lane stays outside per-round naming: it keeps the `.1.md` write slot and the existing move of a kept gap report to `<sender>.<n>.md`, and its ordinary payload is overwritten by a later round on purpose. Delivery, the newest-round rule and the F12 scan skip gap reports and the scribe lane. Report seeds and projects' copied reports are not changed.
- F4 (user's pick A): when a sender's older round file is still undelivered as its newer one arrives (common: backend's test hints from round 1 and round 2 both waiting for @test), the receiver gets the newest round in full (inlined at a cold start, or listed in `deliver:` on resume) with its round number in the header, and each older round file from the same sender named by path only, as an earlier round superseded by round n, to read only if round n refers to it. "Newest" is chosen per sender by the round number compared as a number (never as a string, never by mtime, which the stamp rewrites). Older files go through the existing path-delivery record and are retired at the receiver's own stop as a path delivery, so deliver-once, the interrupted-delivery restore, the delivered-after check and the app's log view keep their meaning; no new delivery kind. Check `unretire`/`retire`, which key on the bare file name, with several round files of one sender in the lane and in `.consumed/` at once.
- F5/F10: the app's agent interactions pane builds the lane path from the workflow config with no session, so it shows `<sender>.<round>.md` with `<round>` as a placeholder like `<scope>`, noting that round 1 is `.1.md`.

p018 (a loop-back payload gone when the resumed agent re-reads it): first establish with a test whether per-round names change it. Per the code, the resumed run's own stop retires the files delivered to it whatever their name, so they may not. If they do not fix it, do not widen this task: say in the done report that p018 stays open, and add one line to task 360's note saying so.

Includes code in the core channel, payload, resume-delivery, handback-judge, next-action and plan modules, the inject, resume-target, next-action, set-session-workflow and subagent-log hook scripts, the orchestrator template, the renderer pane, tests, the maestro-architecture channels sub-concept doc, a plugin patch bump, rebuilt plugin libs and the refresh of this repo's .claude/scripts mirrors and rendered orchestrator (a Docker worker hands the user `! pnpm --dir <worktree> refresh:runtime`).

## Acceptance criteria

- [ ] A test drives a backend -> test -> backend -> test loop through the hooks with the backend resumed (not cold) on the loop-back: round 1 writes `backend.1.md`, the later round writes a different numbered file named by the `write:` part, and neither overwrites the other.
- [ ] The orchestrator template tells the orchestrator to pass every `write:` path in the resume SendMessage (both the `NEXT:` line and the resume-target fallback); the rendered orchestrator's STEPS carry it.
- [ ] A session with no plan or no loop-back count writes and reads `<sender>.1.md` exactly as today; existing channel tests keep their `.1.md` names unchanged.
- [ ] A receiver with two undelivered rounds from one sender gets the newest (by number, including a round 10 beside a round 2) inline (cold) or in `deliver:` (resume) with its round in the header, and each older one by path only; the older ones are retired at the receiver's stop as path deliveries (test).
- [ ] No false missing payload: the stop hook's check and the loop-back missing-payload check both accept the round's file, matched by sender, `.<n>.md` and the F9 rule, never an exact computed name (test across a loop-back count bump); a sender resumed after an interim stop with no loop-back keeps its round and its earlier file still counts (test).
- [ ] A recorded `missing_payload` issue is dropped by `handoff-issues` once the sender writes its round's file after a loop-back count bump, and the post-mortem's delivered-after check finds it (test).
- [ ] Negative test (F9): a resumed sender that skips its new round's write while its older round file is still in the lane gets `missing_payload`.
- [ ] After a workflow switch in the same scope with undelivered or consumed round files up to n, the next round file is numbered above n, the newest-round rule delivers it and not the stale one, and the review stop's round is unchanged (test).
- [ ] Two kept scribe-lane gap reports from one sender survive a round-2 hand-off, the scribe lane still writes to `.1.md`, and a round-2 ordinary payload to the scribe overwrites the round-1 one there as designed (test).
- [ ] The app's interactions pane shows `<sender>.<round>.md` with `<round>` as a placeholder, noting round 1 is `.1.md`.
- [ ] The done report says whether p018 is fixed (naming the test) or stays open; if open, task 360's note says so in one line.
- [ ] The maestro-architecture channels sub-concept describes per-round names, `round_base`, the recorded given round, the `write:` part and the newest-inline / older-by-path rule, and the scribe-lane exception.
- [ ] Plugin version patch-bumped, plugin libs rebuilt, .claude/scripts mirrors and the rendered orchestrator refreshed, parity test green; full verification green at the landing.

## Touched surfaces

- apps/maestro/src/core/handoff-channels.ts, handoff-payload.ts, resume-delivery.ts, handback-judge.ts, next-action.ts, plan.ts (`round_base`)
- apps/maestro/src/core/plugin-entries/maestro-session.ts (re-exports only)
- plugins/maestro/scripts/maestro-inject-agent-context.js, maestro-resume-target.cjs, maestro-next-action.js, maestro-subagent-log.js, maestro-set-session-workflow.cjs
- plugins/maestro/templates/maestro/SKILL.md (orchestrator template: commit approval goes to the user) and the rendered orchestrator via refresh:runtime
- apps/maestro/src/renderer/src/components/agents/interactions-pane.tsx
- .claude/skills/maestro-architecture/sub-concepts/channels.md (skill change: commit approval goes to the user)
- tests under apps/maestro/test/core/
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- no other task of the epic is open; blockers 350 and 359 are merged

## Blocked by

- `350-a-renamed-fork-keeps-its-template-s-role-handoff-templates-and-report-format-and-a-project-agent-such-as-test-or-scribe-can-be-forked.md`
- `359-re-recording-a-plan-with-plan-keeps-the-steps-already-finished.md`
