# Direction brief: task 200

## Goal

Close the limits accepted from task 191: a containerized worker notices any stale task body, a git-rewritten epic `state.json`, and a `git merge` of main inside the container; plus a shared vitest `testTimeout` and the fail-open approval-guard fix from the manager direction.

## Deviations

- Hand edits are covered by host-side stamping, not by showing the worker current content. The host stamps every task body (`NNN-*.md` with `## Acceptance criteria`) whenever it writes the tracker (`sync` included), after `merge`, `switch-back`, `rebase`, `mark-merged` and `land-result`, and at container launch. A container refuses when a task body matches no stamp. `## Blocked by` stays as a fallback for hosts that never stamped.
- Epic `state.json` is re-stamped by the same host-side step after those git commands.
- `testTimeout` is 60 s for the unit project. The four per-test 30000 ms overrides in `landing-192-r7` and `landing-192-review3` are removed, as the manager direction asked.
- A container's own Maestro writes of a task file re-stamp it: the new `maestro-task-status.cjs post-mortem <task> --file <bullets.md>` (the orchestrator's Step 5 post-mortem, replacing an `Edit`) and `maestro-write-tasks.cjs` stamp the file they wrote, so the worker is not locked out. Any other edit made in a container (by hand or an unknown writer) stays refused until the host runs `sync`. An edit made by rename is invisible to a stale container until the host re-stamps.

## Decisions

- Merge-of-main exclusion reads `git merge <default branch>` entries from the branch reflog and excludes the merged-in tip, so both a true merge and a fast-forward are covered. A merge of any other name is not excluded.
- Approval guard: if `lib/maestro-epic.cjs` cannot load, `git commit` and `git merge` through Bash, Monitor or REPL return "ask". Other calls, including a Write that only mentions `git commit`, stay allowed.
- `maestro-manager/SKILL.md` now says to run `maestro-task-status.cjs sync` on the host after hand-editing a task file.
- Orchestrator template Step 5 now appends the post-mortem with `maestro-task-status.cjs post-mortem`, not `Edit`; `appendPostMortem` exists in both `tasks.ts` and `lib/maestro-tasks.cjs`.
- Plugin patch bump to 0.15.37.

## Touches

- `apps/maestro/src/core/shared-stamp.ts`, `tasks.ts`, `landing-guards.ts`, `epics.ts` area
- `plugins/maestro/scripts/maestro-task-status.cjs`, `lib/maestro-tasks.cjs` (hand-written twin), `maestro-approval-guard.js`
- `apps/maestro/vitest.config.ts`, the `landing-192-r7` and `landing-192-review3` tests
- `plugins/maestro/skills/maestro-manager/SKILL.md`, orchestrator template wording
- `plugins/maestro/.claude-plugin/plugin.json`, generated libs
- New tests: `stale-body-and-epic-state-200`, `landing-guards-200`, `approval-guard-fail-closed-200`

## Sibling impact

- Task 187 and the live-verification task also touch worker-runtime/epics, libs and `plugin.json`. 187 is already merged, so no rebase is owed.
- The stamp now covers task bodies, so manager hand edits of task files need a host `sync` to be seen as current. The manager skill says so.
