# Direction review: task 464

## Goal

Post-mortem notes are no longer lost when a task file has the `## Post-Mortem` heading twice. The past-fix search prints less. The team meeting runs /maestro-update after any change to `.claude/maestro.json`.

## Changed

12 files, not committed, in `/Users/samuel-d/Documents/gits/maestro-task-464` (branch `task-464`):

- Core: `tasks.ts`, `runtime-instructions.ts`
- Scripts: `maestro-tasks.cjs`, `maestro-task-status.cjs`, `maestro-post-mortem-context.js`, `maestro-team-meeting.cjs`
- Skill texts: `fix-placement.md`, team meeting `SKILL.md`
- Rebuilt libs: `maestro-epic.cjs`, `maestro-session.cjs`, `maestro-stop-instructions.cjs`
- `plugin.json`: version 0.16.197

## Did

- @backend: built all three parts. Past-fix search: 18,116 bytes before, 11,816 after. All 38 fix and task items are still found, with no file path.

## Deviations from the ticket

- An empty bullets file is now refused too. Before, it added an empty section. The ticket names only the heading-only file.

## Decisions

- None beyond the ticket.

## Sibling impact

- Tasks 437 and 462 share the version and the generated files. Whichever merges later rebases and sets the next version.

## Questions and limits

- A second `## Post-Mortem` placed after a different `## ` heading is still not read. This follows the ticket's rule.
- On Linux, `cut -c` counts bytes, so lines with accents may be cut a little earlier.

## Verified

- Commit b1e8ebb6 plus uncommitted changes (tree 263827bcacf1ef017f5c303a0fdcd91ea398b671).
- Formatting, lint and type checks pass.
- `just affected-tests`: 4345 passed, 2 failed, 14 skipped (SANDBOX SKIPS 1). The run is not green.
- Expected failures, both in `test/core/parity.test.ts`, listed by the builder: the `.claude/scripts` copies are stale until the runtime refresh.
  - `plugin-lib project mirror parity (066)`
  - `hand-written plugin script mirror parity (087)`
- New tests for this change are not written yet. That is the next step.
- full verification left to the landing

## Needed from you

Claude may not edit `.claude/scripts`, so the refresh is yours to run, before the code review:

`! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-464 refresh:runtime`

## Fallback to human review

The task is in no epic (`maestro-epic.cjs of` printed nothing, exit 0), so no manager can do this check.
