# Task 319 — manager review brief (round 1)

## Goal

(a) maestro-install.js writes settings.json, settings.local.json, maestro.json and the git exclude file atomically through the shared writeAtomic. (b) An installed maestro copy older than the pinned commands' minimum version counts as no protected copy, and every consumer takes the no-copy path. (c) Every `!` line in the install/update/uninstall skills names the protected installed copy, or takes the no-copy path.

## Deviations

- writeAtomic now removes its temp file and rethrows when the write or rename fails (needed for the acceptance test "no temp file left behind").
- ensureGitExclude rewrites the whole exclude file atomically instead of appending.
- Beyond maestro-sandbox-allow.cjs, the same repo-path flaw was fixed in maestro-stale-refs.cjs (its re-check command) and in the uninstall skill's `${CLAUDE_SKILL_DIR}/../../scripts/maestro-uninstall.js` line; a new `--print uninstall` gives the protected uninstaller line.
- A recorded version that is missing or unparseable is NOT refused (the ticket says "older than"; existing records carry no version).

## Decisions

- Floor form: one named floor, `PINNED_COMMANDS_MIN_VERSION = "0.16.92"`, next to ENTRY_SHAPE, with a comment that every new or changed pinned entry raises it.
- Confirmed cause of (c): the plugin is installed from a `directory` marketplace pointing at this repository; Claude Code expands `${CLAUDE_PLUGIN_ROOT}` to that source folder, and maestro-sandbox-allow.cjs built its apply/remove/decline commands from its own path. Its `--print install|render` lines were already right because they go through protectedPluginCopy.
- New helper protectedScriptOr: the protected copy's script path, or the running script's path plus a `why` when there is none. Skills take `!` lines from script output, never `${CLAUDE_PLUGIN_ROOT}`.
- Plugin version 0.16.94 -> 0.16.95 (320 has since landed 0.16.95 on main; re-bump to 0.16.96 at the landing, per the manager).

## Touches

apps/maestro/src/core/protected-plugin.ts, runtime-helpers.ts, plugin-entries/maestro-skill-availability.ts; plugins/maestro/scripts/maestro-install.js, maestro-sandbox-allow.cjs, maestro-stale-refs.cjs; plugins/maestro/skills/maestro-{install,update,uninstall}/SKILL.md; plugin.json; generated libs and .claude/scripts mirrors (refreshed by the user); tests protected-copy-floor-319, install-writes-atomic-319, runtime-helpers, helpers/protected-copy.

## Sibling impact

292 and the autonomous-decisions task also edit plugin skill text and the version: whichever merges after this rebases and re-bumps. The skill-text changes touch the same three SKILL.md files.

## Questions

None.

## Proposed commit (commit stop, on task-319, parent b2b4cc43)

Status after review: test round 2 SUCCESS (round 1 found two defects, fixed by backend), reviewer SUCCESS, scribe updated installing-maestro, updating-maestro and task-queue skills. Typecheck, affected tests (267 + 26) and parity (44/44, after the user's `pnpm refresh:runtime`) green on the uncommitted tree; full verification left to the landing (the `tested` run of the merge turn).

Files: the 32 modified paths of `git status` (core TS, plugin scripts and three plugin SKILL.md, generated libs and their .claude/scripts mirrors, plugin.json 0.16.95, .claude/maestro.json runtimeVersion, three developer skills, three scribe-output ast files, tests) plus the two new tests install-writes-atomic-319.test.ts and protected-copy-floor-319.test.ts.

Message:

```
fix(maestro): atomic installer writes; no protected copy below the pinned-commands floor

- maestro-install.js writes settings.json, settings.local.json, maestro.json and the git exclude through the shared writeAtomic (which now removes its temp file on failure)
- protectedPluginCopy treats an installed copy older than PINNED_COMMANDS_MIN_VERSION (0.16.92) as no protected copy, with an update-the-plugin reason; ready prints it (prepareWhy)
- every `!` line of maestro-sandbox-allow.cjs, maestro-stale-refs.cjs and the install/update/uninstall skills names the protected copy (protectedScriptOr, --print uninstall) or the no-copy path
- plugin 0.16.95; libs rebuilt, mirrors refreshed; developer skills updated

Task 319.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Proposed commit (merge turn, on 08eb3f7a)

Committed as 08eb3f7a (approval r255). Merge turn: detach, `git merge fe64cfde6b872fd0ae6a263ba691f22d4f288ebb` (main), resolve the one conflict (scribe-output/task-queue.ast.json, regenerated not hand-merged), bump plugins/maestro/.claude-plugin/plugin.json to 0.16.96 and rebuild libs and mirrors (user runs `pnpm --dir <worktree> refresh:runtime`), in the merge commit: "Merge main (fe64cfde) into task-319; plugin 0.16.96". Then advance-branch, `tested --base fe64cfde`, merge approval.

## Merge plan (merge stop, task-319 at dba7349c)

dba7349c = merge of main fe64cfde into 08eb3f7a, plugin 0.16.96, ast regenerated. `tested --base fe64cfde`: `pnpm verify` exit 0 on dba7349c, full verification green on it (log .claude/logs/verify-20261217T014333.log). Done report r257.

merge-plan (BEHIND 0, merges clean):
1. set-aside: `git -C <main> stash push -m maestro-merge-task-319 -- .claude/maestro.json` (the main checkout's local maestro.json differs from task-319's copy)
2. merge (SANDBOX-BLOCKED, the user runs it with `!`): `node ~/.claude/plugins/cache/maestro/maestro/0.16.94/scripts/maestro-task-status.cjs --project <main> merge 319-...md` (--no-ff, removes the worktree, deletes task-319, records the landing; skips the verify when the merged code matches dba7349c)
3. restore-stash: pop `maestro-merge-task-319` back onto .claude/maestro.json
Bookkeeping files (inbox, status.json, review files, state.json, post-mortem.json) are committed by the merge itself.

Version note: plugin.json is re-bumped to 0.16.96 in the merge turn, after main (which has 0.16.95 from 320) is merged in.
