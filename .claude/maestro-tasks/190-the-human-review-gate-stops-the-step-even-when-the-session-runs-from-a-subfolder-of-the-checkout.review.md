## Goal

Task 190: the human-review gate prompts from the checkout root, a task worktree, and any subfolder of either, and asks when it cannot tell whether a stop applies. First implementation round, uncommitted in worktree `maestro-task-190`.

Cause confirmed by a reproduction before the fix (5 failed, 3 passed): the gate read `<cwd>/.claude`, so a subfolder cwd passed the stop silently.

## Deviations

- The same assumption is also fixed in `maestro-channel-write-guard.js` (failed open on meeting and worktree checks, wrong lanes) and `maestro-step0.js` (false block from a subfolder).
- Non-gate hooks that use the payload cwd are left unfixed: session-log, session-name, session-heartbeat, enable-task-routing, session-cleanup. Their subfolder behaviour is untested.
- The channel guard keeps its earlier policy on unreadable state (not fail-closed).
- The builder ran `pnpm refresh:runtime` inside the worktree (the ticket leaves that to the user): `.claude/scripts` mirrors and `.claude/maestro.json` runtimeVersion are updated there.
- Three existing tests had expectations updated.
- Full suite is not yet green: last run 3731 passed, 1 timeout in `epics-cli.test.ts` (that file alone passed 62/62; judged load flakiness, not run on main). The test and review steps own this.

## Decisions

- The gate allows (not a Maestro run) when the project is not a Maestro project, when there is no `session.json` for the session, or when the state records none of `workflow`, `active_task`, `plan`.
- It asks on unreadable state, a dangling worktree pointer, a missing or bad plan in a run, a stop without `active_task`, an unknown manager on SendMessage, or a thrown error inside a Maestro project.
- Known cost: a run with a workflow but no plan yet makes AskUserQuestion ask. A broken lib in a Maestro project asks even outside a run.
- A finished plan from an earlier request in the same session still allows until a new plan is recorded.
- "Ask" behaviour in bypass-permissions or container sessions was not verified live.
- Writes to a `.claude/channels/` under a subfolder are now refused.
- From a subfolder, both plugin and project copies of a hook may run; arbitration is unchanged.

## Touches

- New: `apps/maestro/src/core/gate-project.ts`, `apps/maestro/test/core/human-review-gate-subfolder-190.test.ts`
- `apps/maestro/src/core/`: `human-review-gate.ts`, `channel-write-guard.ts`, `plugin-entries/maestro-session.ts`
- `plugins/maestro/scripts/`: `maestro-human-review-gate.js`, `maestro-channel-write-guard.js`, `maestro-step0.js`, `lib/maestro-session.cjs` (generated)
- Existing tests: `human-review-gate-e2e.test.ts`, `human-review-gate.test.ts`, `manager-review-protocol.test.ts`
- `.claude/scripts/` mirrors, `.claude/maestro.json`, `plugin.json` (0.15.22)

## Sibling impact

- Task 185 also bumps `plugin.json` and merges first: 190 rebases, re-bumps, rebuilds libs and refreshes mirrors.
- Any task editing `maestro-session.cjs` or these three hooks will conflict on generated bundles.

## Questions

- Is leaving the non-gate hooks' cwd assumption unfixed acceptable, or should it be a follow-up ticket?
- Is asking in a run that has no recorded plan yet acceptable friction?
