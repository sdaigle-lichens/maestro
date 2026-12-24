# 351 manager review, round 1: direction brief

## Goal
Option A of notes/349-sizing.md (items 1-9). Placing an agent a second time as a named step (for example "cold review") generates `.claude/agents/<base>--<slug>.md` plus a `generated` fork record, from every save path, through the render script. Generated agents are hidden in the app. A PreToolUse guard refuses a generated agent whose file is missing. reviewer-cold is migrated to reviewer--cold-review (paths only).

## Deviations
- The record's `generated` field is `{instance, step}`, not `true`.
- No `reports` entries are written for generated agents; 350's role fallback covers them.
- The pure name helpers live in `step-names.ts`, so the plugin bundles stay free of fs.
- `meeting-mode.ts` and run-metrics are unchanged. `team-meeting.ts` maps a step to its base, and metrics keep one column per step.
- The paths-only overlay text is reworded.
- The generator refuses to write through a symlink or hard link (the render script runs unsandboxed).
- The render script stays synchronous unless named steps or generated records exist.
- Probe 1 was observed in this session: Claude Code picked up the renamed agent mid-session. Probe 2 (whether PreToolUse runs before the unknown-agent check) was not run, because it needs the user's login; its commands are in notes/351-probe.md. The guard is built to be correct either way, and the template's "start a new session" line is kept as the fallback.
- The picker's all-placed fork dead end is replaced by "add as a named step". `forkable-agents.ts` is now used only by its tests.
- The default builder's notes are written onto the saved instance explicitly.

## Decisions
- plugin.json patch bump to 0.16.154 (the new guard registers on PreToolUse, which the plugin already hooks).
- The guard-design SKILL.md lines (:16, :35), maestro-architecture SKILL.md:213 and the guarded-files.txt additions are left for the user. The builder wrote the exact lines.

## Touches
- Core: new `generated-agents.ts`, `step-names.ts` and `plugin-entries/maestro-generated-agents.ts`; changed types, contracts, agent-fork-record, agent-sync, handoff-payload, config-validate, workflow-spec, team-meeting, save, install, hook-registrations; main and shared ipc, preload.
- Plugin: `maestro-render-orchestrator.cjs`, `maestro-install.js`, the new `maestro-agent-step-guard.js`, `hooks.json`, template SKILL.md, libs.
- Renderer: instance-picker, workflow-canvas, workflows, agents, agent-list, the new `named-steps.ts`.
- Data: `.claude/maestro.json`, agents, handoffs and `agent-forks.json` (the migration).

## Sibling impact
- The 395 cold-review route and 348's plan run on the renamed node. The builder's tests (346, 348/395 next-action, 350) pass after the rename.
- 3 parity checks wait for `pnpm refresh:runtime` on the host.
- This session's SubagentStart/Stop hooks recorded nothing, so the orchestrator settled the hand-backs by hand.

## Questions
- Is it acceptable to leave probe 2 to the user, with the guard and the template line covering both outcomes?
- Should the template line soften, now that probe 1 shows mid-session pickup?

## Manager verdict (m051, on-track)
Q1: yes, probe 2 goes to the user; the guard covers both outcomes. Q2: keep the template line. The cold review must also cover generated-agents.ts (it writes files from the unsandboxed render) and the fact that it is not yet in guarded-files.txt.


## Commit request (on top of bba9edfc)

The report: notes/351-report.md (r315). Every file in `git status` is staged by path, the untracked new files included: 9 new files and 64 changed or renamed. No dot-env file and no credentials.

Proposed message:

```
feat(maestro): generated agents for named workflow steps (351)

An agent placed a second time with a step name gets .claude/agents/<base>--<step>.md,
generated from the base and kept in step by the render script. It has a generated fork
record that the fork sync skips, a builder-notes choice per step, named steps in the
canvas, picker and spec, and a PreToolUse step guard on Agent. reviewer-cold is migrated
to reviewer--cold-review. Plugin 0.16.154.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Checks:
- typecheck: green.
- 11 affected test files: 345 passed, 5 skipped.
- parity: 44/44, after the host refresh.
- **full verification left to the landing.**

The branch changes host-run files: .claude/agents, .claude/scripts, .claude/skills, .claude/maestro.json and the plugin hooks. The merge needs the user's recorded answer.


## Merge request: task-351 at 8f3b95f6

- **Commit:** 8f3b95f6, on top of bba9edfc. The handed commit merged as "Already up to date".
- **Full verification:** `tested` ran `pnpm verify` and it passed: GREEN, recorded for 8f3b95f6 containing bba9edfc. Log: .claude/logs/verify-20261224T175431.log. **full verification green on it.**
- **Host-run files the branch changes:** .claude/agents (reviewer-cold renamed to reviewer--cold-review), .claude/handoffs, .claude/scripts (refreshed libs and 2 new mirrors), .claude/skills (the orchestrator render and the user's guard-design and maestro-architecture edits), .claude/maestro.json, .claude/agent-forks.json, the plugin hooks.json and a new PreToolUse guard script. These need the user's recorded answer.
- **Version rule:** every change under plugins/maestro bumps plugin.json. The branch sets 0.16.154 (patch); the host applies the next patch on top of the default branch's version if that has moved.
- **Host command** (from `merge` in the container):

```
Maestro tasks: merge REFUSED — this is a containerized worker, whose view of the main checkout's git state can be stale; merge runs on the host. Nothing was run or changed.
Once the merge is approved, ask the epic manager (or the user) to run this on the host, and report the VERIFY line it prints:
  `node .claude/scripts/maestro-task-status.cjs excluded merge '351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md'` (run in the host's main checkout '/Users/samuel-d/Documents/gits/maestro'; it prints the exact `!` line to run)
[exit 1]
```
