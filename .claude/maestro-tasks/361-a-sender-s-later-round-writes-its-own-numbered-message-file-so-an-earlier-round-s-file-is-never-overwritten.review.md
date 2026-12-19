# 361 — manager review brief (round 1)

## Goal
Each sender writes a numbered file for each round, `<sender>.<round>.md`, where round = round_base + loopbacks + 1. Round 1 stays `.1.md`, so a later round never overwrites an earlier one. The scribe lane is the exception and keeps `.1.md` (F3).

## Deviations
- `write:` parts and the recorded given round (`payload_rounds` in session.json) apply only when the session has a plan. The ticket does not say this. With no plan, everything is round 1 as before (that part matches the ticket).
- `mergeSettledWrite` now also merges `path_deliveries` and `payload_rounds`, so concurrent hook writes don't lose them.
- `maestro-task-status.cjs` (handoff-issues) changed too; the ticket's list of touched scripts leaves it out.

## Decisions
- F1/F6: `resumeHandover` builds a `write:` part for both the NEXT: SendMessage line and the resume-target fallback. The template tells the orchestrator to pass every `deliver:`, `superseded:` and `write:` path.
- F9: the inject hook (on a cold start), next-action and resume-target record the given round in `payload_rounds`, keyed by agent_id. The checkers count only files of that round or later. With no record, the old rule applies.
- F4: for each sender, the newest round (by number) is inlined or listed in `deliver:`. Older rounds are named by path as `superseded`, recorded as path deliveries, and retired at the receiver's stop.
- F12: `round_base` is set from a single scan of the non-scribe lanes and their `.consumed/`, done on a workflow switch or on a plan recorded with no earlier plan. The review round is unchanged.
- p018: still open. A resumed run's stop retires every file delivered to it, whatever its round. One line saying so was added to task 360's note.

## Touches
Core: handoff-channels, handoff-payload, resume-delivery, handback-judge, next-action, plan, types, plugin-entries/maestro-session. Hooks: inject-agent-context, resume-target, next-action, subagent-log, set-session-workflow, task-status. Orchestrator template SKILL.md. Renderer interactions-pane.tsx. plugin.json 0.16.127. The lib maestro-session.cjs was rebuilt. Eight existing tests were updated for the new `write:` lines and `.n.md` names. New test: channel-rounds-361.test.ts. Note 360 was updated.

## Sibling impact
No other task in the epic is open. The rendered orchestrator and `.claude/scripts` mirrors still need `refresh:runtime` on the host before the commit. Five parity/STEPS tests fail until then. The agents-view skill still says `.1.md`; @scribe will update it.

## Questions
1. Ordering: if the orchestrator runs the resume-target fallback before `plan-step` raises the loop-back count, the `write:` part names the round before the bump. F9 still accepts that file because it records the given round, so it is not a false missing payload, but the file then overwrites that sender's earlier file of the same number. Should the template order be tightened in this task, or left as is?

Verification so far: type check, lint, Prettier and the affected tests pass, except the five that need the refresh. full verification left to the landing.


## Proposed commit (stop: commit, on HEAD 4b146110)

Stages every file in `git status` (45 paths, all from this task: core, hooks, template, renderer pane, tests, rebuilt libs and their .claude/scripts mirrors, the rendered orchestrator, maestro.json runtimeVersion, channels/agents-view skills and their scribe-output, note 360). Includes .claude/skills, .claude/scripts and .claude/maestro.json changes.

Verified on the working tree: just typecheck, just check, the affected tests (12 files/270 tests, plus 4 STEPS-check files/64 tests), and the parity test after the host's refresh:runtime, all green. full verification left to the landing.

```
feat(channels): a sender's later round writes its own numbered message file (361)

Message files are now named <sender>.<round>.md, where round is
round_base + loopbacks + 1, so a loop-back's later round never overwrites an
earlier round's file. Round 1 and sessions with no plan stay .1.md. The scribe
lane keeps .1.md (F3).

- A resumed sender gets a write: part from next-action and resume-target. The
  template's fallback raises the loop-back count before it runs resume-target
  (manager direction m022).
- The round each run was given is recorded in session.json payload_rounds.
  Checkers count only files of that round or later (F9) and match by sender,
  any .n.md and mtime (F2/F8).
- The receiver gets each sender's newest round, by number, inline or in
  deliver:. Older rounds are given by path (superseded:) and retired as path
  deliveries (F4).
- round_base is set on a fresh plan from the lane and .consumed/ scan (F12).
- Interactions pane: <sender>.<round>.md placeholder.
- channels and agents-view docs updated. maestro plugin 0.16.127, libs
  rebuilt, .claude/scripts mirrors and orchestrator refreshed.
- p018 stays open (test in channel-rounds-hooks-361.test.ts; note 360).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


## Proposed fix commit (red suite 1, stop: commit, on HEAD 377213ae)

One file: apps/maestro/test/core/context-size-300.test.ts (+17/-2), test-only. It still checks one exact name, computed from the fixture's plan. No second test needed a weaker check.
Run on the working tree: context-size-300 (192 passed), the affected 361 files and parity (112 passed), just typecheck, lint-file. Full verification: tested --base 301b6c42 runs after this commit.

```
test(channels): context-size-300 expects the fixture's round file (361)

The SubagentStart size matrix asserted reviewer/test.1.md, but the fixture
session has a plan with a loop-back count, so 361 names a later round's file.
The test now computes the one exact name from the fixture's own plan
(roundFileName with channelRound: round_base + loopbacks + 1; scribe stays
.1.md) instead of a hard-coded .1.md. Test-only; no pattern loosening.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


## Proposed merge (stop: merge, commit c3758322)

Merge task-361 at c375832289d6479750d7f6c877f740bab7157c5a into the default branch on the host (no-ff), by the host-side merge command. The branch contains the handed base 301b6c42.
Verified: tested --base 301b6c42 on c3758322: pnpm verify exited 0, VERIFY PASSED, recorded GREEN. full verification green on it.
Host-run changes on the branch (.claude/scripts/**, .claude/skills/**, .claude/maestro.json, plugin source) need the user's recorded answer (host-run-change). Version: plugins/maestro 0.16.127, patch bump over the base's 0.16.126.
