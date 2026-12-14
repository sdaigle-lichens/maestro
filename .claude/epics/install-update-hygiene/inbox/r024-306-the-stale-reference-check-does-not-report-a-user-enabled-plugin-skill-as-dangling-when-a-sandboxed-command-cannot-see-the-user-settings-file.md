# Report r024: 306-the-stale-reference-check-does-not-report-a-user-enabled-plugin-skill-as-dangling-when-a-sandboxed-command-cannot-see-the-user-settings-file.md

- Task: 306-the-stale-reference-check-does-not-report-a-user-enabled-plugin-skill-as-dangling-when-a-sandboxed-command-cannot-see-the-user-settings-file.md
- Written: 2026-12-14T01:57:01.768Z
- From session: install-update-hygiene-306

# 306 done report

**Outcome:** done. The stale-reference check no longer reports a user-enabled plugin skill as dangling when a sandboxed command cannot see `~/.claude/settings.json`. Those skills now go to `unconfirmed`, and the note gives a `!` re-check command.

**Commit:** f237c732485d on task-306, rebased onto main 95587cf906ef.
- Rebase conflicts were resolved with the user's approval:
  - plugin.json and maestro.json `runtimeVersion` set to 0.16.71, the next patch above main's 0.16.70.
  - `scribe-output/maestro-architecture.ast.json` regenerated with `code-graph extract --all`.
- The commit message still says 0.16.69, which is now out of date.

**Verified:** `maestro-task-status tested --base 95587cf9` ran `pnpm verify` on f237c732 and it exited 0, recorded GREEN. **Full verification green on it.** Log: `.claude/logs/verify-20261214T015645.log`.
- Before that, on the rebased tree: parity plus the affected tests, 156 passed.
- Earlier rounds:
  - @test: 54 tests in the 306 and 226 files, passing with SANDBOX_RUNTIME set and with it cleared.
  - @reviewer: 187 tests, typecheck, lint and prettier, all clean.

**Sandbox signal:** `SANDBOX_RUNTIME === "1"`.
- It is set in a sandboxed Bash command (observed).
- It is absent in a `!` command: the user ran `! env | grep SANDBOX_RUNTIME` and it printed nothing.
- A missing user settings file counts as hidden only when that signal is set AND `installed_plugins.json` records the plugin at `"scope": "user"`.
- The install-record half keeps two cases dangling: a plugin with no install record, and a plugin installed only at project scope.

**Real sandboxed run:** `node plugins/maestro/scripts/maestro-stale-refs.cjs /home/superadmin/gits/code-graph` gives `dangling: []`; `maestro:land-the-task` and `git:create-pr` are in `unconfirmed`.

**Findings and limits:**
- The reader never reads a user-scope `settings.local.json`. That criterion does not apply.
- Reviewer warnings, none blocking:
  - The paths in the `!` note are not escaped for `"`, `$` or backticks.
  - In the sandbox, a user-scope plugin that no longer ships the referenced skill shows as `unconfirmed`. This is the same leniency task 226 already gives an unreadable file.
  - No negative control was run.

**Follow-ups:** these read the user settings file directly and treat ENOENT as "not configured". They don't use the shared reader, so they were not fixed here. The manager will ask the user whether they become tickets.
1. `plugins/maestro/scripts/maestro-task-status.cjs`, around line 1158: `settingsList` / `workerWritableRoots` reads the user `settings.json` and `settings.local.json`. A writable root set only at user scope is missed in the sandbox. This is a safety check that can pass when it should not, and it matters most.
2. `plugins/maestro/scripts/maestro-sandbox-allow.cjs`, `effectiveBool` / `herdrSettingsEntries` (around lines 145-191).
3. worker-runtime `gatherImageSpec`: user-enabled plugins for the worker image. @test found the read at line ~599 of `maestro-worker-runtime.cjs` is project-only in the snippet it checked, so this one is unconfirmed.

**Post-mortem:** p013 (subagents kept handing back without the handoff payload; @test sent its payload to the wrong agent), p014 (the approval guard blocked /maestro-update at the start of the session).

**Suggested ticket changes:** none.
