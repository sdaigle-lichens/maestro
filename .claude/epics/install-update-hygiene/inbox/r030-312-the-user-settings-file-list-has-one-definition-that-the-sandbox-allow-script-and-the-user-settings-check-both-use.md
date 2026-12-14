# Report r030: 312-the-user-settings-file-list-has-one-definition-that-the-sandbox-allow-script-and-the-user-settings-check-both-use.md

- Task: 312-the-user-settings-file-list-has-one-definition-that-the-sandbox-allow-script-and-the-user-settings-check-both-use.md
- Written: 2026-12-14T13:35:00.207Z
- From session: install-update-hygiene-312

Task 312 done: the user settings file list has one definition.

Outcome:
- The list now lives only in apps/maestro/src/core/user-settings-files.ts (`userConfigDirs(env)`, `userSettingsFiles(env)`).
- It is re-exported through the generated lib/maestro-skill-availability.cjs, which is rebuilt from its TS source.
- maestro-sandbox-allow.cjs (`--user-settings`, `effectiveBool`) and maestro-task-status.cjs (`user-settings`, `advanceHelperFor`) both take it from there.
- The task-queue skill's section 309 is aligned with the code.
- The maestro plugin goes from 0.16.72 to 0.16.73.
- The `.claude/scripts` mirrors were refreshed by the user with pnpm refresh:runtime.

advanceHelperFor (the manager asked; 310 edits this function too):
- It behaves as before: it reads plugins/installed_plugins.json from userConfigDirs().configDir, which is CLAUDE_CONFIG_DIR when set and ~/.claude otherwise.
- New tests cover both cases, the file found in the config folder and not found.
- The only difference: the function now loads the shared lib when it runs. If the lib is missing, it throws rather than falling back to an inline copy. This is deliberate, because a fallback would be a second copy of the list.

Commit: 460f712c (task-312), rebased onto main 51694589.
- `maestro-task-status.cjs tested --base 51694589` ran `pnpm verify` on it: exit 0, VERIFY PASSED, recorded green.
- Full verification green on it.

Tests added:
- user-settings-hidden-309 and sandbox-allow-user-settings-309 were extended, with a shared case table in test/helpers/user-settings-cases.ts.
- They cover CLAUDE_CONFIG_DIR unset, set to a different folder, set to ~/.claude, and set with a leading ~, for both the opt-in entries and the `user-settings` output.
- They check that the two scripts' lists agree, and that the JSON contract is unchanged.

Findings / notes for 310:
- 310 also edits maestro-task-status.cjs and maestro-sandbox-allow.cjs.
- Whichever lands later rebases plugin.json and the `.claude/scripts` mirrors (rebuild, refresh, parity test).

Post-mortem: p016 (low). @backend handed back with no payload for @test, and @test's channel write was denied in the worktree. The orchestrator wrote both channel files.

Suggested ticket changes: none.
