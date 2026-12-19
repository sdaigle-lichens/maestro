# A sender's later round writes its own numbered message file, so an earlier round's file is never overwritten

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today every sender writes its payload for a receiver to one fixed channel file name, `<sender>.1.md`, so round 2 of a loop-back replaces round 1's file (post-mortem p031; task 360's note .claude/maestro-tasks/notes/360-agent-message-files-missing-or-overwritten.md, user's pick option 1). Make the name per round: `<sender>.<round>.md`, the round taken from the session plan's loop-back count; round 1 stays `.1.md`, and a session with no plan, a meeting or a skill step behaves exactly as today.

Decisions settled in the plan review (F1-F5, user's answer on F4):
- F1: a resumed sender never sees the inject hook's route text (SubagentStart additionalContext is dropped on a SendMessage resume), so the new round's write path must travel in the orchestrator's resume message: a `write: <file>` line beside the existing `deliver:` and `missing:` lines (from resume-target or the next-action command). A cold sender gets it in its route text as today.
- F2: the loop-back count is raised after the sender has already written its file, so no reader computes an exact expected name from the current count. Every reader and checker (the stop hook's payload check, the loop-back missing-payload check, resume-target) matches by sender + any `.<n>.md` + written since the run's start, as the stop hook's check already does. Numbers may skip (the count is plan-wide).
- F3: the scribe lane stays outside per-round naming: it keeps the `.1.md` write slot and the existing move of a kept gap report to `<sender>.<n>.md`. Delivery and the newest-round rule skip gap reports. Report seeds and projects' copied reports are not changed.
- F4 (user's pick A): when a sender's older round file is still undelivered as its newer one arrives (common: backend's test hints from round 1 and round 2 both waiting for @test), the receiver gets the newest round in full (inlined at a cold start, or listed in `deliver:` on resume) with its round number in the header, and each older round file from the same sender named by path only, as an earlier round superseded by round n, to read only if round n refers to it. Older files go through the existing path-delivery record and are retired at the receiver's own stop as a path delivery, so deliver-once, the interrupted-delivery restore, the delivered-after check and the app's log view keep their meaning; no new delivery kind.
- F5: the app's agent interactions pane, which builds the `.1.md` path itself, shows the round's file name.

p018 (a loop-back payload gone when the resumed agent re-reads it): first establish with a test whether per-round names change it. Per the code, the resumed run's own stop retires the files delivered to it whatever their name, so they may not. If they do not fix it, do not widen this task: say in the done report that p018 stays open, and add one line to task 360's note saying so.

Includes code in the core channel, payload and resume-delivery modules and the inject, resume-target and subagent-log hooks, the renderer pane, tests, the maestro-architecture channels sub-concept doc, a plugin patch bump, rebuilt plugin libs and the refresh of this repo's .claude/scripts mirrors (a Docker worker hands the user `! pnpm --dir <worktree> refresh:runtime`).

## Acceptance criteria

- [ ] A test drives a backend -> test -> backend -> test loop through the hooks with the backend resumed (not cold) on the loop-back: round 1 writes `backend.1.md`, the later round writes a different numbered file named by the `write:` line, and neither overwrites the other.
- [ ] A session with no plan or no loop-back count writes and reads `<sender>.1.md` exactly as today; existing channel tests keep their `.1.md` names unchanged.
- [ ] A receiver with two undelivered rounds from one sender gets the newest inline (cold) or in `deliver:` (resume) with its round in the header, and each older one by path only; the older ones are retired at the receiver's stop as path deliveries (test).
- [ ] No false missing payload: the stop hook's check and the loop-back missing-payload check both accept the round's file, matched by sender, `.<n>.md` and written-since, never an exact computed name (test across a loop-back count bump).
- [ ] Two kept scribe-lane gap reports from one sender survive a round-2 hand-off, and the scribe lane still writes to `.1.md` (test).
- [ ] The app's interactions pane shows the round's file name, not a hard-coded `.1.md`.
- [ ] The done report says whether p018 is fixed (naming the test) or stays open; if open, task 360's note says so in one line.
- [ ] The maestro-architecture channels sub-concept describes per-round names, the `write:` line and the newest-inline / older-by-path rule.
- [ ] Plugin version patch-bumped, plugin libs rebuilt, .claude/scripts mirrors refreshed, parity test green; full verification green at the landing.

## Touched surfaces

- apps/maestro/src/core/handoff-channels.ts, handoff-payload.ts, resume-delivery.ts (plan.ts read only); also touched by 350
- apps/maestro/src/core/plugin-entries for inject, resume-target, next-action and the subagent log
- plugins/maestro/scripts/maestro-inject-agent-context.js, maestro-resume-target.cjs, maestro-subagent-log.js (also touched by 350)
- apps/maestro/src/renderer/src/components/agents/interactions-pane.tsx
- .claude/skills/maestro-architecture/sub-concepts/channels.md (skill change: commit approval goes to the user)
- tests under apps/maestro/test/core/
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- blocked by 350 (same resolver and scripts) and 359 (keeps the loop-back count across a re-record); shares version and libs with 358 and 359: merges after both, merges main, re-bumps the patch and reruns refresh:runtime

## Blocked by

- `350-a-renamed-fork-keeps-its-template-s-role-handoff-templates-and-report-format-and-a-project-agent-such-as-test-or-scribe-can-be-forked.md`
- `359-re-recording-a-plan-with-plan-keeps-the-steps-already-finished.md`
