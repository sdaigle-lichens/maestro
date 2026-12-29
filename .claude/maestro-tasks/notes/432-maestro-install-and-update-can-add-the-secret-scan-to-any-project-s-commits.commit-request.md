# Commit request: task 432

Commit on task-432 (parent 9f7e50ccd398964c460dae788455180d6092e804), message:

    feat(maestro): install and update can add the secret scan to a project's commits (task 432)

## Files (staged by path, no git add -A)
Everything `git status` lists in the worktree (51 paths), which are only the task's files:
- the scan and hook installer moved into plugins/maestro/scripts (maestro-secret-scan.mjs, maestro-secret-scan-hook.cjs); .githooks installer removed, allowlist kept
- core: secret-scan-hook.ts (new), install, uninstall, contracts, types, protected-plugin, maestro-skill-availability entry; renderer: maestro.tsx, install-report-card.tsx
- plugin: install and uninstall scripts, check-runtime, step0, regenerated lib, the install/update/uninstall skills and a new secret-scan reference, plugin.json 0.16.180 -> 0.16.182
- repo: scripts/secret-scan-verify.mjs, verify-base.mjs, default-branch.mjs (new), justfile, turbo.json, the guarded-files list, the installing-maestro skill, the config-model skill, use-just-commands.md
- tests: seven new secret-scan-432 files; the 424 tests and helper moved to the new paths
- .claude/scripts mirrors from the host refresh: maestro-step0.cjs, maestro-check-runtime.cjs, lib/maestro-skill-availability.cjs
- .claude/maestro.json: only `runtimeVersion` 0.16.180 -> 0.16.182. .claude/agent-forks.json: only the reviewer--cold-review fork's `pluginVersion` and `acknowledgedFrom.pluginVersion` 0.16.180 -> 0.16.182. Both are stamps written by the refresh, so they belong in this commit (otherwise the runtime reads as stale). maestro.json is a host-run file, so the merge needs the user's recorded answer (host-run-change).

## Reviews
- manager review m001: on-track (uninstall preview and unversioned-hook direction carried out)
- cold review (guarded files): SUCCESS twice, the second after the round 3 fixes
- @reviewer: FAIL in round 2 (the app's uninstall messaging and install lines), fixed by @backend, then SUCCESS
- @scribe: docs updated; post-mortem p002-p006 recorded

## Verified (uncommitted tree, after the host refresh)
- vitest, 12 files: parity, the 432 and 424 secret-scan files, plugin-version-424, uninstall, uninstall-plugin-script, and the renderer secret-scan-432-ui file: 204 passed, 0 failed
- earlier: just typecheck, just check, just lint (ESLint, auto-lint scope, secret scan tree and range, plugin version): ok
- full verification left to the landing (the tested run in the merge turn)

## Untested or open
- the uninstall/purge dialogs and the removal card were not run in a window (no display); pinned at source level only
- the versioned-source skip branch, the first scan's "could not run" wording, and the verify CI failure on a missing base
- if the uninstall plan fetch fails, plain Uninstall runs without the preview and shows no error
- protected-plugin.ts changed: the landing needs the sandbox-skipped test line from the user
- version rule: plugin.json is already bumped; if main moved past 0.16.181 (e.g. task 429), the merge turn bumps again and rebuilds the libs
- after the merge the user updates the plugin, then runs the Maestro update here once (secret_scan is unset, so it asks)
