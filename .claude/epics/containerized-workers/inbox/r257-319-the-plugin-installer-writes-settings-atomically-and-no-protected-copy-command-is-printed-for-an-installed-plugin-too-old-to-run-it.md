# Report r257: 319-the-plugin-installer-writes-settings-atomically-and-no-protected-copy-command-is-printed-for-an-installed-plugin-too-old-to-run-it.md

- Task: 319-the-plugin-installer-writes-settings-atomically-and-no-protected-copy-command-is-printed-for-an-installed-plugin-too-old-to-run-it.md
- Written: 2026-12-17T01:43:43.640Z
- From session: containerized-workers-319

# Task 319 — done report

**Outcome:** done; all acceptance criteria met. Landing in the merge turn.

**Commit:** dba7349c41d4e3697ac66f7507f9388b5fa38d79 on task-319 (merge of main fe64cfde into the task commit 08eb3f7a; plugin.json 0.16.96; scribe-output/task-queue.ast.json regenerated with code-graph extract, not hand-merged; libs and mirrors refreshed by the user with `pnpm --dir <worktree> refresh:runtime`).

**Run on it:** `maestro-task-status.cjs tested --base fe64cfde` ran `pnpm verify` on dba7349c: exit 0. Full verification green on it. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261217T014333.log. Before the merge: parity, protected-copy-floor-319 and install-writes-atomic-319 (91/91) green.

**Floor form chosen:** one named floor, `PINNED_COMMANDS_MIN_VERSION = "0.16.92"`, next to ENTRY_SHAPE, with a comment that every new or changed pinned entry raises it. A missing or unparseable record version is not refused (manager-approved, m069).

**Confirmed cause of the repo-path `!` line (part c):** the plugin is installed from a `directory` marketplace pointing at this repository, so Claude Code expands `${CLAUDE_PLUGIN_ROOT}` in skill text to that sandbox-writable source folder rather than the installed copy in installed_plugins.json; maestro-sandbox-allow.cjs also built its apply/remove/decline commands from its own path. Fixed with protectedScriptOr in the script and skills that take every `!` line from script output (`--print uninstall` added). The same flaw was fixed in maestro-stale-refs.cjs's re-check line (now also single-quoted).

**Optional host check (one, possible only before the plugin is updated):** run `maestro-epic.cjs ready` against an installed maestro copy older than 0.16.92 and confirm the prepare line is the project copy with `!` plus the update-the-plugin reason. This does not re-own 290's owed host checks.

**Findings / reviewer warnings (non-blocking):** the no-copy `!` line keeps a literal `${CLAUDE_PLUGIN_ROOT}` (pre-existing install form); `--print uninstall` prints no reason on the no-copy path.

**Post-mortem:** p045 (test round 1 found two printed-command defects, one backend fix round), p046 (handoff-issues reported a false missing backend payload after the loop-back).

**Suggested ticket changes:** none.
