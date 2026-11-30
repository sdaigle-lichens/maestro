Round 2

# Review 197: direction brief (round 2)

Redirect note quoted: "the user picked option (b) ... The absolute rule Edit(//<main checkout>/.claude/channels/**) goes in the gitignored .claude/settings.local.json; the committed .claude/settings.json keeps only the portable Edit(/.claude/channels/**) rule; uninstall and the old-rule migration cover both files."

How each point was addressed:

- **Absolute rule in gitignored `settings.local.json`:** done in both installers (app `install.ts`, plugin `maestro-install.js`). The file is created if missing and written only when something changed.
- **Committed `settings.json` keeps only the portable rule:** done. A test asserts the absolute path never appears in `settings.json`.
- **Uninstall covers both files:** done (`uninstall.ts`, `maestro-uninstall.js`). It removes the legacy `Write(...)`, portable and absolute rules from both files. `--purge` deletes a `settings.local.json` that held only our rule; otherwise the file stays and user entries are kept.
- **Old-rule migration covers both files:** done, idempotent.

## Goal

Same as round 1: stop worktree subagents' channel payload writes from being left to the permission classifier.

## Deviations

- The installers also append `**/.claude/settings.local.json` to the repo-root `.gitignore` `# Maestro` block (not in `ignored` mode, where `.claude/` is already excluded). A project that already tracks `settings.local.json` is not untracked; that is left to the user.
- A plugin-uninstaller purge-deletion bug and a test-stub bug (a docker stub in `worker-runtime-cli.test.ts` wrote a stray file into the cwd) were found and fixed.

## Decisions

- Nothing new beyond the manager's option (b). The plugin version stays at 0.15.27 here; task 196 landed as 0.15.27, so the landing step rebases and takes 0.15.28.

## Touches

- `apps/maestro/src/core/install.ts`, `uninstall.ts`
- `plugins/maestro/scripts/maestro-install.js`, `maestro-uninstall.js`
- the two install skills, the orchestrator template line 106, `.gitignore`
- tests: `channel-allow-rule.test.ts`, `install.test.ts`, `install-ignore-mode.test.ts`, `worker-runtime-cli.test.ts`

## Sibling impact

- Task 196 merged into main as f761427 (plugin 0.15.27) and changed the orchestrator template too; the landing step rebases, runs `pnpm refresh:runtime` and takes 0.15.28.

## Questions

- None.
