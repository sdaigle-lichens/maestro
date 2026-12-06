# Review: task 248 (round 1, direction only)

## Goal
Let the manager close a finished worker itself: allow the worker cache folder in the sandbox, and give a single `!` command when it still cannot.

## Deviations
- The allowed write goes in `.claude/settings.local.json` (not `settings.json`), because the path is machine-specific.
- Worktree removal: `merge` and `mark-merged` are the steps that remove it; `.git/worktrees` stays read-only in the sandbox and was not opened. `merge` now prints the exact `! git worktree remove` command, and the manager skill folds it into the one `!` command with finish-worker and prune.

## Decisions
- Entry is `~/.cache/maestro/workers/<basename>-<8 hex of sha256 of path>`, the folder finish-worker deletes.
- Both installers write it in both ignore modes; idempotent; other sandbox keys untouched.
- Uninstall does not remove it and it is not listed in `permissionsAdded` (known gaps, not in the ticket).

## Touches
- apps/maestro/src/core/install.ts (installRuntime), plugins/maestro/scripts/maestro-install.js
- plugins/maestro/scripts/maestro-task-status.cjs (merge cleanup)
- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (0.16.22)
- apps/maestro/test/core/workers-cache-allow-248.test.ts (new)

## Sibling impact
maestro-manager SKILL.md is shared with the channels-setting task and 247; they rebase and bump again. No plugin-entries source changed, so no generated lib changed.

## Questions
- Is leaving the uninstall and install-report gaps out of this ticket acceptable?
