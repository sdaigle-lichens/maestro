# 383 manager review — direction brief (round 1)

## Goal
Stop a Docker worker's approval-request from refusing with "state.json is out of date in this container" after the manager records a verdict or an answer on the host (p069–p071).

## Deviations
- Also fixed `reportCommandFor` (used by `done`), which is outside the four named loop commands. On a stale view it was strict, and its error was swallowed, so `done` printed no epic report command. It is on the routine loop's path to the report.

## Decisions
- `clearManagerUnreachable` checks with the loose read and returns `none | cleared | kept-stale`. It takes the locked update only when an entry exists and the view is fresh.
- **Stale view with an entry present:** the entry is left for the host and nothing is written. The request routes on the container's view:
  - Under `manager_approval` without `escalated`, it still goes to the manager.
  - Otherwise the worker asks the user in its pane (exit 4), with a reason that names the stale view.
  - A later request from a fresh view clears the entry.
- **Kept strict:**
  - `markManagerUnreachable` (`--unreachable`, a rare failed-send path): a locked write from an old view must refuse.
  - The manager-facing reads `show`, `reports`, `list` and `readyTasks`: 191 wants these to refuse.
  - Every host-only or manager-only command.
  - The full table is in the backend report.
- The shared-stamp module is unchanged. The existing 191 and 221 tests are green and unchanged.

## Touches
- `apps/maestro/src/core/epics.ts` (guarded)
- `plugins/maestro/scripts/maestro-epic.cjs` (guarded)
- `plugins/maestro/scripts/lib/maestro-epic.cjs` (rebuilt)
- `plugins/maestro/.claude-plugin/plugin.json`: 0.16.141 → 0.16.142
- New test `apps/maestro/test/core/stale-approval-request-383.test.ts`: 7 cases. 5 fail on the pre-fix code and all 7 pass after the fix.
- Manager references are not changed.

## Sibling impact
- 380 and 381: none expected. If either of them also changes `plugins/`, whoever merges second re-bumps the plugin version and reruns `refresh:runtime`.
- The `.claude/scripts` mirrors need the host's `! pnpm refresh:runtime` at landing. Until then `parity.test.ts` reports 2 mirror-staleness failures.

## Questions
- Is it acceptable that a stale view with a present unreachable entry, in the escalated or approvals_in_manager-only case, falls back to asking the user in the worker's pane instead of refusing?


## Commit request (stop: commit, HEAD a82be53fa1861ddfe46e7795e4a00bfe8fdbf852)

### Files staged (by path)
- apps/maestro/src/core/epics.ts
- apps/maestro/test/core/stale-approval-request-383.test.ts (new)
- plugins/maestro/scripts/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-epic.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json (0.16.141 → 0.16.142)
- .claude/scripts/maestro-epic.cjs, .claude/scripts/lib/maestro-epic.cjs, .claude/maestro.json (runtimeVersion only): from the host's refresh:runtime
- .claude/skills/task-queue/SKILL.md, .claude/skills/task-queue/sub-concepts/epics.md, scribe-output/task-queue.ast.json (scribe)

Includes host-run paths (.claude/scripts/**, .claude/skills/**, .claude/maestro.json).

### Verified
- On the uncommitted tree over a82be53f, after the host refresh: parity.test.ts and stale-approval-request-383.test.ts, 53/53 pass. Earlier rounds: 418 tests over 24 affected files green; typecheck, lint, Prettier clean.
- Full verification left to the landing (the merge turn's tested run).
- Unconfirmed by a run: the new test failing on the pre-fix code (reported by @backend, confirmed by reviewers from the code only).

### Proposed message
```
fix(maestro): a docker worker's approval-request no longer refuses on a stale epic-state view (383)

clearManagerUnreachable checks state.json with the loose read and takes the
locked update only when an unreachable entry exists on a fresh view; on a stale
view the entry is kept for the host (kept-stale) and the request routes on the
container's view. reportCommandFor reads loosely too, so done prints the epic
report command on a stale view. Adds stale-approval-request-383.test.ts;
rebuilds lib/maestro-epic.cjs and its .claude/scripts mirrors; bumps the
maestro plugin to 0.16.142; documents it in the task-queue skill.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
