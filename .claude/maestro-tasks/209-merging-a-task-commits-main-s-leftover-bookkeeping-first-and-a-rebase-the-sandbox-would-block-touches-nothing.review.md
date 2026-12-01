# Task 209 — manager direction brief

## Goal
`merge` commits main's leftover bookkeeping first. `rebase` checks writability up front and restores the tree on a partway failure. Plus the write-tasks mirror decision and the testTimeout doc line.

## Deviations
- None from the ticket's scope. The `.claude/skills/task-queue/**` text is not written yet: the sandbox denies the edit, so the user applies it.
- The new rebase check and the abort-and-restore path have no tests yet. `@test` writes them next, as the ticket requires.

## Decisions
- **Bookkeeping paths:** `.claude/maestro-tasks/status.json`, `.claude/epics/**` and `scribe-output/**`. Each counts whether it is modified, staged or untracked. Paths under `never_commit_paths` are left out.
- **Merge commit:** `chore: bookkeeping before merging task-NNN`, separate from the auto-commit. It is taken back if the merge does not happen. Any other dirty file still refuses and names only that file.
- **Sandbox write check:** `fs.accessSync(W_OK)` on the file and its nearest existing directory. A probe (existing tracked files, `r+` or `a`, nothing written, script in `$TMPDIR`) showed both `access(W_OK)` and an `r+`/`a` open return EPERM for `.claude/scripts/lib/maestro-epic.cjs` and files under `.claude/skills`, and OK under `apps/`. Either check separates blocked from allowed. The same check must also pass when the user runs the command unsandboxed on the host.
- **Part (3):** `maestro-write-tasks.cjs` is documented as plugin-path only, in a comment in `STATIC_ASSETS` in `install.ts`. The `to-maestro-tasks` skill runs it only through `${CLAUDE_PLUGIN_ROOT}`.
- **Plugin version:** patch bump to 0.15.39.

## Touches
`landing-guards.ts`, `landing.ts`, new `rebase-guard.ts`, `plugin-entries/maestro-session.ts`, `install.ts`, `maestro-task-status.cjs`, regenerated `maestro-session.cjs`, `maestro-manager/SKILL.md`, `test-maestro/SKILL.md`, and five landing tests updated for the new bookkeeping commit.

## Sibling impact
- Task 203 shares `plugin.json`, the libs and possibly `maestro-task-status.cjs`; whichever merges second rebases and takes the next patch.
- Mirrors are stale until the user runs `pnpm refresh:runtime`.

## Questions
- None.
