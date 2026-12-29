# 429 manager review, round 1: direction brief

## Goal
The session-state copy into a worktree (from the main checkout or a previous worktree) and back out never follows a symlink. A linked file is skipped and named in the output, and the other files are copied. A link at the session folder, or at a folder between it and the checkout/worktree root, refuses the move and the state stays where it was. The same rule applies to the session.json and pointer writes and to clearing the old session folder. Links above the root keep working.

## Deviations
- @backend wrote no new tests. The failing-first test and the coverage matrix (task/freeform, new/adopted worktree, each direction) are left to @test.
- Docs (guard-design, task-claims) are left to @scribe, as the workflow does.

## Decisions
- Extended the core no-follow helpers (apps/maestro/src/core/no-follow-fs.ts) instead of adding a separate guard, exported through the maestro-session plugin entry, with the generated lib rebuilt.
- Copy-back runs in merge, docker-merge and mark-merged. switch-back and finish-worker were assumed in the ticket but do not run it, per @backend.
- The worker runtime's copyDir copies links as links, so it does not leak their content: not changed (reported only, as the ticket asks).

## Touches
- plugins/maestro/scripts/maestro-task-status.cjs (copy function and the steps around it)
- apps/maestro/src/core/no-follow-fs.ts, apps/maestro/src/core/plugin-entries/maestro-session.ts
- plugins/maestro/scripts/lib/maestro-session.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json (patch bump)

## Sibling impact
- Overlaps 427/428 on plugin.json, the generated libs and the mirrors: rebase or version conflicts are possible at the landing.
- 3 tests fail only on stale .claude/scripts copies. They need the host's `pnpm refresh:runtime` and then the parity test.

## Questions
- None blocking. Is treating switch-back and finish-worker as out of scope (they don't copy) acceptable?
