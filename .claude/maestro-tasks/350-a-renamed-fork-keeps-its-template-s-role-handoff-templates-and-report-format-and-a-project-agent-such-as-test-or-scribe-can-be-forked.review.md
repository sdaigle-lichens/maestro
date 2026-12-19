## Goal

Task 350 is the first block of 349's option A. A renamed fork takes its template's role: test hints, report format, scribe skill-gap lane, unrouted hand-back, drift core role. Handoff pairs fall back to the template's pair at resolve time. A project agent that has its own fork record (test, scribe) can be forked under a new name.

## Deviations

- Pair fallback order is: the fork's own pair, then template sender with the real receiver, then the real sender with the receiver's template, then both templates. Each candidate goes through project, global and seed before the next is tried. The note says only "the template's pair"; this order makes the fork's own project file win and keeps reviewer-cold unchanged.
- The report fallback is in code (`collectReportContext`), with no config write, as the ticket says (not the note's `reports` entry).
- The app and the terminal fork both go through `forkAgent`, so no separate terminal change was needed.
- The picker's fork block still shows only when every agent is already placed, as before. The named-steps picker is 351.

## Decisions

- `roleOf` / `roleResolver(roleRoots(...))` in fork-template.ts reads the project dir, then the main checkout's fork records.
- The forked record copies every field of the base's record; only agentName and forkedAt change.
- Handoff sync skips any pair with a fork at either end, in the app and in maestro-install.js.

## Touches

- core: fork-template.ts, channel-write-guard.ts, handoff-routes.ts, handoff-payload.ts, handback-judge.ts, handback-gate.ts, handoff-sync.ts, agent-fork.ts, plugin-entries/maestro-session.ts
- plugin scripts: maestro-inject-agent-context.js, maestro-subagent-log.js, maestro-resume-target.cjs, maestro-handback-gate.js, maestro-workflow-drift.cjs, maestro-install.js; libs rebuilt; plugin.json bumped to 0.16.124 (patch)
- renderer: utils/forkable-agents.ts (new), workflows.tsx, instance-picker.tsx (comment only), agents.tsx, agent-card.tsx
- tests: test/core/fork-role-350.test.ts, test/renderer/fork-project-agent-350.test.ts, isolation.test.ts adjusted

## Sibling impact

- 351 builds on roleOf and the pair fallback.
- The .claude/scripts mirrors and the rendered orchestrator need `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-350 refresh:runtime` on the host before the commit. Parity fails until then, which is expected.

## Questions

None.

## Verified

- No commit yet (the work is uncommitted).
- Run: type check, the new tests and 48 affected test files. All pass, except parity, which fails only because the refresh is pending.
- Full verification left to the landing.

## Since the manager review

- @test added apps/maestro/test/core/fork-role-350-hooks.test.ts, which spawns the real hook scripts. 15 tests pass, and 211 pass across the affected set. It found no product defect.
- @reviewer: SUCCESS. Type check, 9 affected files (333 passed, 5 skipped, parity included), Prettier and lint all pass. Non-blocking warning: `forkProjectAgent` reads fork records only from the project root, so forking from inside a worker worktree is refused. The app and the main checkout are unaffected.
- @scribe updated the developer skills: maestro-architecture, installing-maestro, agent-fork-sync, agents-view and workflow-view, plus their scribe-output stamps.
- The user ran `pnpm refresh:runtime` on the host. The .claude/scripts mirrors and .claude/maestro.json runtimeVersion were refreshed, and the parity test passes (44/44).

## Verified (commit stop)

- Base: 37cb1d56 (HEAD). The commit stop is for the working tree on top of it.
- Run: type check, the affected tests and parity. All are green.
- Full verification left to the landing (the merge turn's `tested` run).

## Proposed commit

All of `git status` in the worktree, staged by path (task files only):

```
feat(maestro): forks keep their template's role, pairs and report; project agents with a record can be forked (350)

Renamed forks resolve their role through their fork record (project and main-checkout roots): test hints,
report format, the scribe gap lane, unrouted hand-backs and drift's core role. A fork's handoff pair falls back
to its template's pair at resolve time; handoff sync writes no file for a fork pair. forkAgent now forks a
project agent that has its own fork record, copying the record field for field. Plugin 0.16.124.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge plan

- Commit c124623de8c22b259b741dc13ce906dccc0c50ca on task-350. Merging the handed base 37cb1d56 changed nothing ("Already up to date").
- Full verification: `pnpm verify` exited 0 on c124623d, which contains 37cb1d56. Recorded GREEN by `tested`. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261219T000720.log
- full verification green on it.
- The host merges task-350 into the default branch with --no-ff (`maestro-task-status.cjs excluded merge`). The branch changes files the host runs (.claude/scripts/**, .claude/skills/**, .claude/maestro.json, apps/maestro/.claude/skills/**), so this needs the user's recorded answer.
