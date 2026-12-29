---
name: maestro-uninstall
description: "Uninstalls the Maestro orchestrator for this project — removes every Maestro hook registered against .claude/scripts/ from .claude/settings.json and deletes the ephemeral session state (the whole .claude/maestro_sessions/ directory, plus any legacy flat maestro_session*.json / .jsonl files an older runtime left). By default keeps maestro.json and the orchestrator skill. Pass --purge to also remove the installed orchestrator skill, runtime scripts, and the maestro.json config — everything the install pipeline produced; purge additionally reports any Maestro tasks (in Claude Code's task list and in the file-based queue at .claude/maestro-tasks/), any materialized report overrides (.claude/reports/), and any materialized handoff protocols (.claude/handoffs/), and, only with explicit user permission asked separately for each, deletes them. Use when the user wants to turn off Maestro, undo /maestro-install, or uninstall the subagents workflow."
disable-model-invocation: true
---

# Maestro Uninstall

The inverse of `/maestro-install`. By default it removes the Maestro hooks and the ephemeral session
state (`.claude/maestro_sessions/`: each session's log, active workflow and step-label ledger) and keeps `maestro.json` and the orchestrator skill.

Four things are the user's own content and are deleted only in purge mode, each after its own explicit
yes (never one all-or-nothing question; dropping stale handoffs while keeping a large task queue is
the normal case):

- the task queue `.claude/maestro-tasks/` (`NNN-*.md` prompts + `status.json`, from `/to-maestro-tasks`);
- report overrides `.claude/reports/` (each agent's output-format protocol);
- handoff protocols `.claude/handoffs/` (each route's `handoff_details`);
- **Claude Code's own task list** (`TaskList`/`TaskGet`/`TaskUpdate`, tagged `metadata.maestro_step`),
  which no script flag reaches (step 3).

The script deletes none of the three directories unless a follow-up run passes its `--delete-*` flag.

## Workflow

1. **Decide the scope** (ask, or infer from the request):
   - default: remove the Maestro hooks and the session files; keep `maestro.json` and the orchestrator skill.
   - `--purge`: also delete `.claude/skills/maestro/SKILL.md`, the copied runtime scripts (the
     `maestro-*.cjs` hook and helper scripts, `bash-validation.sh`, `lib/*.cjs`, and any
     `templates/handoffs/` left by an install before 0.4.2 — never `.claude/handoffs/`) **and**
     `.claude/maestro.json`. Only when the user wants Maestro fully gone; a tracked `maestro.json`'s
     deletion shows up as a working-tree change to commit. Purge also *reports* on the three
     directories (step 3).

2. **Run the uninstaller** from the project root, with `--purge` appended for a purge:

   ```bash
   node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-uninstall.js" .
   ```

   It prints `removedAgentSetting`, `removedHooks`, `removedSession`, `purged`, `removedGitExclude`,
   `maestroTasks`, `materializedReports`, `materializedHandoffs`, `keptConfig`, `secretScanRemoved`,
   `secretScanLines`. At every level the secret scan's git hook and scan copy are removed when they are
   Maestro's, for the whole repository (every worktree of the clone); a hook of the user's own and
   `.githooks/secret-scan-allowlist.json` are kept. Relay `secretScanLines` as printed. With `--purge`:
   - `removedGitExclude` is `true` when it removed the `.claude/` line an `ignored` install added to the
     clone-local exclude file (`git rev-parse --git-path info/exclude`), with its
     `# Maestro (added by maestro-install)` marker, or, for a `maestro-only` install, the whole
     `# Maestro begin` … `# Maestro end` block. A user's own `.claude/` line, or one from an install
     older than the marker, is left alone. Always `false` without `--purge` (the kept files need the entry).
   - `maestroTasks`: `{ dir, fileCount, files, hasStatusJson, deleted: false }`;
     `materializedReports` and `materializedHandoffs`: `{ dir, fileCount, files, deleted: false }`.
     Nothing is deleted on this pass; all three are `null` in default mode.

   **Under the sandbox this step always fails** (`EPERM` / "Operation not permitted" on
   `.claude/settings.json`): no sandboxed command can write a settings file, and the uninstaller is not
   excluded. Don't retry. Get the `!` line, which names the protected installed copy (never this
   skill's folder, which can be sandbox-writable):

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --print uninstall
   ```

   Give the user the printed line with the same trailing arguments (`--purge`, any `--delete-*`)
   appended, and continue from its output. Step 3's follow-up run works the same way.

   **Then check for sandbox entries Maestro added** (writes nothing):

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --remove --dry-run
   ```

   If `removed` is non-empty, tell the user `/maestro-install` or `/maestro-update` added those entries
   to `.claude/settings.local.json` (see
   [`../maestro-install/references/sandbox.md`](../maestro-install/references/sandbox.md)) and give
   them `! <removeCommand>`, the printed command verbatim (it names the protected installed copy when
   `commandsProtected` is `true`; otherwise tell them `commandsWhy`). It takes out every Maestro entry,
   both the older relative `node .claude/scripts/...` exclusions and the absolute ones, the herdr opt-in
   and the user-settings read access (`--user-settings`: `allowRead` for `~/.claude/settings.json` and
   `settings.local.json`) included; name those two when `removed` lists them. If `staleWorktrees` is
   non-empty, name each task worktree's settings file: its copies go only when the worktree is removed
   or the user deletes the lines. Never run `--remove` yourself: it writes a settings file. If `removed`
   is empty, say nothing.

3. **Purge mode only: ask about EACH directory separately, then delete only those the user accepts.**
   Skip a directory whose `fileCount` is 0 (and, for the task queue, with no `hasStatusJson`). For each
   other one, show its `files` (`maestroTasks`, `materializedReports`, `materializedHandoffs` from
   step 2) and ask whether to delete the whole directory. Then re-run the script **once** with
   `--purge` and only the flags the user agreed to:

   ```bash
   node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-uninstall.js" . --purge \
     --delete-maestro-tasks --delete-materialized-reports --delete-materialized-handoffs
   ```

   A deleted directory reports `deleted: true` and appears in `purged`. Never delete them yourself with
   `rm`: go through the script so the purge stays consistent.

   Then ask separately whether to delete the Maestro tasks in **Claude Code's task list**. If yes:
   - `TaskList`, then `TaskGet` on candidates: a Maestro task carries `metadata.maestro_step`. Without
     metadata (older tasks), match tasks whose subject or description names a workflow agent instance or
     step, and confirm that list with the user.
   - Delete each confirmed task with `TaskUpdate` `status: "deleted"`. When unsure, show the list and
     let the user choose. Never delete non-Maestro tasks.

4. **Report**: whether the hooks were removed from `settings.json`, whether session files were
   cleared, the secret scan lines, step 2's sandbox-entries command if any, and with `--purge` which files were deleted, and
   for each of the three directories whether it was deleted, kept (declined) or not asked (empty), plus
   how many tasks were removed from Claude Code's task list.
   - Without `--purge`: `maestro.json` and the orchestrator skill were kept; re-enable with
     `/maestro-install` (or `/maestro-update` if the skill is still there).
   - With `--purge`: the config is gone too; re-enabling means `/maestro-install` again.
   - After a purge with `removedGitExclude` `true`: the kept `.claude/settings.json`, `reports/` and
     `handoffs/` now show as untracked in `git status`.

## Notes

- **The desktop app** (`apps/maestro`, `/maestro` route) does both levels without a session —
  **Uninstall** and **Delete everything**, which names every file before deleting — and is preferred:
  it also removes files an older release left in `.claude/scripts/`, and it refuses to run on a
  `settings.json` that does not parse, where this script silently skips the hook removal. Of step 3's
  four, only Claude Code's task list needs a session.
- **Hooks registered elsewhere.** Unprotected projects have Maestro's hooks in `.claude/settings.json`
  or `settings.local.json`, pointing at `.claude/scripts/`: this script removes them from both. With
  the protected plugin there are none there. The **plugin's** own `hooks.json` fires in every project
  and cannot be edited by an uninstall; it no-ops without `maestro.json`. To stop it too, disable or
  uninstall the plugin with `/plugin`.
