# 312 — direction brief (manager review, round 1)

## Goal
Make the list of user settings files have exactly one definition, and have the sandbox-allow `--user-settings` opt-in and the task-status `user-settings` command both take it from there. The `user-settings` output contract stays the same.

## Deviations
- None from the ticket's scope.
- One behaviour change, made on purpose: `maestro-task-status.cjs` now needs `lib/maestro-skill-availability.cjs` for `user-settings` and `advanceHelperFor`. Before, it had its own inline copy. There is no fallback, because a fallback would be a second copy of the list. The lib ships with the plugin and is already mirrored next to the script.

## Decisions
- The one list is `apps/maestro/src/core/user-settings-files.ts`. It exports `userConfigDirs(env)` and `userSettingsFiles(env)`.
- `plugin-entries/maestro-skill-availability.ts` re-exports both, and the lib is rebuilt from that source with `just plugin-libs`. Both scripts already required that lib, so a project's `.claude/scripts` copy finds it without any new mirror.
- Both scripts call the lib only when the function runs, never at load time, so requiring a script still does not run its command.
- Patch version bump: 0.16.72 → 0.16.73.

## Touches
- apps/maestro/src/core/user-settings-files.ts (new)
- apps/maestro/src/core/plugin-entries/maestro-skill-availability.ts, and its generated lib plugins/maestro/scripts/lib/maestro-skill-availability.cjs
- plugins/maestro/scripts/maestro-sandbox-allow.cjs, plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/.claude-plugin/plugin.json
- Still to come: tests (@test), task-queue SKILL.md section 309 (@scribe), `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`)

## Sibling impact
- Host-workers task 310 (other epic) edits other functions in the same two scripts. The output contract it builds on is unchanged.
- Whichever task lands later rebases plugin.json and the mirrors.

## Questions
- None.

## Proposed commit (on task-312, base 51694589)

Message:

    refactor(plugin): one definition of the user settings file list (312)

    The list now lives in apps/maestro/src/core/user-settings-files.ts. It is
    re-exported through the generated maestro-skill-availability lib, and both
    maestro-sandbox-allow.cjs (--user-settings) and maestro-task-status.cjs
    (user-settings, advanceHelperFor) take it from there. Adds tests for
    CLAUDE_CONFIG_DIR unset, set to another folder, set to ~/.claude and set
    with a leading ~. Aligns the task-queue skill's section 309 with the code.
    Bumps the maestro plugin to 0.16.73.

Files staged by path:
- apps/maestro/src/core/user-settings-files.ts (new)
- apps/maestro/src/core/plugin-entries/maestro-skill-availability.ts
- plugins/maestro/scripts/lib/maestro-skill-availability.cjs (generated)
- plugins/maestro/scripts/maestro-sandbox-allow.cjs
- plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/.claude-plugin/plugin.json (0.16.72 → 0.16.73)
- apps/maestro/test/core/user-settings-hidden-309.test.ts
- apps/maestro/test/core/sandbox-allow-user-settings-309.test.ts
- apps/maestro/test/helpers/user-settings-cases.ts (new)
- .claude/skills/task-queue/SKILL.md, scribe-output/task-queue.ast.json
- .claude/scripts/maestro-task-status.cjs, .claude/scripts/lib/maestro-skill-availability.cjs, .claude/maestro.json (runtimeVersion; written by pnpm refresh:runtime)

## Proposed merge (task-312 @ 460f712c into main)

- Committed as 460f712c. It is on top of main 51694589 (BEHIND 0, merges=clean).
- Full verification green on it: `tested --base 51694589` ran `pnpm verify`, VERIFY PASSED, recorded.
- Merge plan: READY. One step, `maestro-task-status.cjs merge 312-…`, which is SANDBOX-BLOCKED: the user runs it with `!`. The plan's BOOKKEEPING paths (epic inboxes, state.json, review files, status.json) are committed by the merge itself.
- The merge uses --no-ff, removes the worktree, deletes task-312 and records the landing. VERIFY is expected to be SKIPPED, because the merged code is identical to 460f712c.

## Verified (before commit)
- Uncommitted work on base 51694589.
- `just typecheck`: passed.
- vitest, run after `pnpm refresh:runtime`: parity, user-settings-hidden-309 and sandbox-allow-user-settings-309 all pass (115/115).
- vitest on the affected test/core files: green apart from the 2 parity checks that were stale before the refresh and pass since.
- Full verification left to the landing.
