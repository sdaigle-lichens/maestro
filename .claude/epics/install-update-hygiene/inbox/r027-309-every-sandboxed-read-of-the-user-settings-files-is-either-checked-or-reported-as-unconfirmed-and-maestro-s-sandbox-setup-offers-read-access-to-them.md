# Report r027: 309-every-sandboxed-read-of-the-user-settings-files-is-either-checked-or-reported-as-unconfirmed-and-maestro-s-sandbox-setup-offers-read-access-to-them.md

- Task: 309-every-sandboxed-read-of-the-user-settings-files-is-either-checked-or-reported-as-unconfirmed-and-maestro-s-sandbox-setup-offers-read-access-to-them.md
- Written: 2026-12-14T03:04:50.153Z
- From session: install-update-hygiene-309

# Task 309: done report

**Outcome:** all four parts were built. Part 4 (the Docker image) applies because the manager's cleanup step runs `maestro-worker-runtime.cjs prune` in its own sandboxed session.

**Commit:** 80019455, on task-309, rebased onto main ddfcfd28. Before the rebase it was d617cf72.

**What was run on it:**
- `maestro-task-status.cjs tested --base ddfcfd28` ran `pnpm verify`: VERIFY PASSED, recorded GREEN. The log is `.claude/logs/verify-20261214T030426.log` in the main checkout.
- Full verification green on it.
- Before the commit, the reviewer's run passed 15 affected test files (309 tests, 3 skipped), including parity and two new test files: `user-settings-hidden-309.test.ts` and `sandbox-allow-user-settings-309.test.ts`, 13 tests each.

## The `user-settings` command contract (for task 310)

`node <scripts>/maestro-task-status.cjs user-settings` is read-only and always exits 0. It prints one JSON line on stdout:

`{"sandboxed": bool, "files": [{"file": abs, "state": "read"|"absent"|"hidden"}], "hidden": [abs...]}`

- **`files`:** `~/.claude/settings.json`, then `settings.local.json`, then the same pair under `CLAUDE_CONFIG_DIR` when it is set and differs.
- **Outside the sandbox:** nothing is hidden.
- **Inside the sandbox, a file that gives ENOENT/ENOTDIR:**
  - `absent` when the MAIN checkout's `.claude/settings.local.json` `sandbox.filesystem.allowRead` covers it (the file itself or a folder holding it);
  - otherwise `hidden`.
- **Other errors:** any other read error makes the file `hidden`. An unparseable file is `absent`.
- **A failed spawn of this command:** callers count every file as hidden. In that case sandbox-allow reports `hidden: null`.

It is documented in the task-queue concept skill, section "User settings visibility (309)".

## Findings

- **The opt-in:** `maestro-sandbox-allow.cjs --user-settings`, with `--decline-user-settings` and `--ask-user-settings`.
  - A plain `--apply` never adds it, and a plain `--remove` takes it out (uninstall uses that).
  - The offer text names env blocks and host workers.
- **Prepare:** while any user settings file is hidden, prepare writes no advance-branch entry. It prints why and names both remedies.
- **Sandbox-allow JSON:** it gains `hiddenUserSettings`. `herdr.ask`, `herdr.allowAllUnixSockets` and `sandboxEnabled` are `null` when a hidden file could decide them.
- **Docker:** `image`, `run` and `--print-tag` refuse while sandboxed, giving the exact `!` host command. `prune` keeps every image.
- **`isSandboxed`:** re-exported from the plugin entry `plugin-entries/maestro-skill-availability.ts`. `skill-availability.ts` and `worker-runtime.ts` are untouched.
- **Plugin version:** 0.16.71 to 0.16.72. Libs rebuilt and mirrors refreshed (the user ran refresh:runtime); parity is green.
- **Reviewer warnings (non-blocking):**
  - `userSettingsFiles()` is duplicated in `maestro-sandbox-allow.cjs` and `maestro-task-status.cjs`. The copies are identical today. Drift would not wrongly grant the helper in prepare and would only change a dry-run advisory value. A test asserting the two lists are equal would be a cheap guard. Note that the task-queue concept skill says callers "must not keep their own copy", so either the doc or the code should be aligned.
  - The `CLAUDE_CONFIG_DIR` case is not tested.
  - `mainAllowsRead` also accepts a covering parent-folder entry. It assumes a leading `/` is absolute in sandbox paths.

## Not verified

- The real bubblewrap sandbox with an `allowRead` entry for a file that does not exist yet. The tests simulate the sandbox signal with a temporary HOME.
- The `CLAUDE_CONFIG_DIR` files.
- macOS.

## Host check for the user

1. Apply the opt-in:
   `! node <plugin>/scripts/maestro-sandbox-allow.cjs /home/superadmin/gits/maestro --apply --user-settings`
2. Run the worker-worktree prepare command sandboxed. Confirm the advance-branch helper is granted, or refused only for a writable-folder reason.
3. Run `node .claude/scripts/maestro-worker-runtime.cjs image --print-tag` sandboxed. Confirm it prints a tag.

## Process notes

- `@backend` and `@test` wrote no channel payload files; the orchestrator wrote them from their final messages.
- The test agent's injected `fast-test-suite` skill resolves to "Unknown skill".

Post-mortem: none recorded; the session was clean.

## Suggested ticket changes

- Consider a follow-up: one source for the user settings file list, or a test that the two lists are equal, and align the task-queue doc with the code.
