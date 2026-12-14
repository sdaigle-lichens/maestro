# The user settings file list has one definition that the sandbox-allow script and the user-settings check both use

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Run this task with the "Backend - Simple" workflow (the user's choice).

Task 309 left two copies of the list of user Claude Code settings files (settings.json then settings.local.json, under ~/.claude, then the same pair under CLAUDE_CONFIG_DIR when it is set and resolves to a different folder, with a leading ~ expanded): one in the maestro plugin's sandbox-allow script (the `--user-settings` opt-in writes these paths into sandbox.filesystem.allowRead) and one in the task-status script (its read-only `user-settings` command reports these files, in this order). The copies are identical today (verified), but the task-queue concept skill, section "User settings visibility (309)", says callers must not keep their own copy, so the code contradicts its documentation and the two can drift: the opt-in could grant read access to one set of files while the check inspects another.

Make the list have exactly one definition that both scripts use. Where it lives is the builder's choice, within these limits: it is code in the published maestro plugin's scripts (hand-written scripts, or a generated lib whose TypeScript source under apps/maestro/src/core/plugin-entries is edited and rebuilt, never a hand-edited generated lib); a hook or CLI script must not run its command when another script requires it; a script copied into a project's .claude/scripts must still find what it requires there (keep the .claude/scripts mirrors and the parity test green; the user runs `pnpm refresh:runtime`). The `user-settings` JSON output contract (keys, order of `files`, the three states) does not change: host-workers task 310 builds on it.

Align the task-queue concept skill's "User settings visibility (309)" section with the code: it names where the one list lives and which callers use it. Add tests covering: both scripts produce the same list from the one definition; the CLAUDE_CONFIG_DIR case (set to a different folder, set to ~/.claude itself, set with a leading ~) both in the sandbox-allow opt-in entries and in the `user-settings` output, which 309 left untested. Bump the maestro plugin's patch version.

## Acceptance criteria

- [ ] The list of user settings files is defined once in the maestro plugin's scripts; the sandbox-allow script's `--user-settings` entries and the task-status `user-settings` command both take it from that definition (no second copy of the paths or their order)
- [ ] The `user-settings` command's JSON output is unchanged for the same environment (keys, `files` order, `read`/`absent`/`hidden` states)
- [ ] Tests cover CLAUDE_CONFIG_DIR unset, set to a different folder, set to ~/.claude, and set with a leading ~, for both the opt-in entries and the `user-settings` output
- [ ] The task-queue concept skill's "User settings visibility (309)" section states where the one list lives and matches the code
- [ ] Any generated lib touched is rebuilt from its TypeScript source, and the parity test is green after `pnpm refresh:runtime`
- [ ] The maestro plugin.json version is bumped one patch
- [ ] The full verification is green at the landing

## Touched surfaces

- plugins/maestro/scripts/maestro-sandbox-allow.cjs
- plugins/maestro/scripts/maestro-task-status.cjs (userSettingsFiles / userConfigDirs; also edited by host-workers 310: writeWorktreeGrant, advanceHelperFor)
- possibly apps/maestro/src/core/plugin-entries/*.ts and its generated plugins/maestro/scripts/lib/*.cjs (generated: rebuild, never hand-edit)
- .claude/scripts mirrors (refreshed by the user with pnpm refresh:runtime)
- .claude/skills/task-queue/SKILL.md (section User settings visibility (309)) and its scribe-output extract
- apps/maestro/test/core (new or extended tests)
- plugins/maestro/.claude-plugin/plugin.json (version; shared with every open plugin task, whoever merges later rebases)
- parallel OK with host-workers 310 (running, other epic): different functions in maestro-task-status.cjs and maestro-sandbox-allow.cjs; merge order: whichever lands first, the later one rebases plugin.json and the mirrors

## Blocked by

None — can start immediately
