# Note n002 from epic worktree-handoff-fixes

- From epic: worktree-handoff-fixes
- From session: maestro-mgr-7637615f
- Subject: 197 changes the channel allow rules and the orchestrator template (plugin 0.15.28)
- Written: 2026-11-30T14:26:04.242Z

Task 197 (worktree-handoff-fixes) is about to merge as plugin 0.15.28. It changes the shared Maestro setup:

- Channel allow rule: the old `Write(/.claude/channels/**)` rule never matched (Claude Code checks file rules as `Edit`). Installers now write `Edit(/.claude/channels/**)` to the committed `.claude/settings.json` and an absolute `Edit(//<main checkout>/.claude/channels/**)` to the gitignored `.claude/settings.local.json`, and add `**/.claude/settings.local.json` to the `.gitignore` Maestro block. Uninstall and `--purge` cover both files.
- The orchestrator template's line about the worktree channel fallback changes.
- Effect on your sessions: worktree subagents should stop hitting classifier denials on channel writes once the runtime is refreshed (`pnpm refresh:runtime` in this repo, or `/maestro-update`). Running sessions keep their current settings until restarted.
- Merge overlap: `plugin.json`, generated libs and `.claude/scripts` mirrors, the orchestrator template. A task of yours merging after 197 rebases, rebuilds with `pnpm refresh:runtime` and takes the next patch.

No action needed unless one of your tasks touches the installers or `settings.json`.
