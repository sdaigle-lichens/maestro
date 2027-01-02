# What `maestro-install.js` writes

Read when the user asks what an install or update changed, or a summary field is not explained in
install step 6 or update step 2 (both run this installer). Idempotent: a re-run rewrites no identical file.

## Files and settings

- **Orchestrator skill** `.claude/skills/maestro/SKILL.md`: copied whole if absent; otherwise only the
  managed regions (`MANAGED_REGIONS` in `lib/maestro-skill-regions.cjs`, e.g. `Maestro:STEPS`) are
  re-synced from `templates/maestro/SKILL.md`; the frontmatter, the rendered `Maestro:HANDOFFS` table and
  everything outside the regions are kept.
- **Runtime scripts** into `.claude/scripts/`, overwriting older copies: hook scripts (renamed `.cjs`),
  `lib/*.cjs`, `maestro-step1-gates.cjs` and `maestro-end-skills.cjs`. The retired `bash-validation.sh`
  hook and script are removed (`hooksRemoved`, `retiredScriptsRemoved`).
  `maestro-report-reconcile.cjs` and its lib are copied the same way. The install never runs them and
  changes no report copy: only `/maestro-update`'s reconcile offer writes one, and only on a yes.
- **Hooks** run outside the sandbox, in one of two forms:
  - *Protected* (`hooksProtected: true`, `hooksDelivery: "plugin"`) when the maestro plugin is installed
    for this project, enabled, delivers every Maestro hook from its `hooks/hooks.json`, and sits in no
    folder a sandboxed session can write. No Maestro hook stays in `.claude/settings.json` or
    `settings.local.json` (removed ones: `hooksMigrated`; the project's own hooks are kept).
  - *Not protected* (`hooksProtected: false`, `hooksDelivery: "project"`) otherwise, with the reason in
    `hooksWhy`: hooks are merged into `.claude/settings.json` and run from `.claude/scripts/`, which a
    sandboxed session can replace.
- **Channel allow rules** (`permissionsAdded`; empty on a re-run): `Edit(/.claude/channels/**)` in
  `settings.json`, and `Edit(//<main checkout>/.claude/channels/**)`, for a session started in a worktree,
  in the gitignored `settings.local.json` (`**/.claude/settings.local.json` is added to the repo
  `.gitignore`). They keep auto mode from judging subagents' handoff-payload writes. The old `Write(...)`
  rule, which never matched, is removed.
- **Worker folders and launch records** in `settings.local.json` (also in `permissionsAdded`; removed
  exactly by `/maestro-uninstall`): [`sandbox.md`](sandbox.md#the-workers-cache-entry-added-by-the-installer).
- **Ignore mode** (`ignoreMode`), written first:
  - `committed` (default): a `# Maestro` section in the repo-root `.gitignore` with `**/.claude/maestro_session*`,
    `**/.claude/maestro_sessions/`, `**/.claude/channels/`, `**/.claude/maestro-tasks/claims/`,
    `**/.claude/maestro-tasks/views/` and `**/.claude/maestro-metrics/`. A re-run appends missing lines only.
  - `ignored`: `.claude/` under a `# Maestro (added by maestro-install)` marker in the clone-local exclude
    file (`git rev-parse --git-path info/exclude`, created if missing; skipped when `.claude/` is already
    ignored).
  - `maestro-only`: a `# Maestro begin (…)` … `# Maestro end` block in the same file, anchored at the
    project's path, listing only Maestro's paths under `.claude/`: `maestro.json` and its `.*` siblings,
    `scripts/`, `skills/maestro/`, `handoffs/`, `reports/`, `epics/`, `logs/`, `channels/`, `maestro-tasks/`,
    `maestro-metrics/`, `maestro-sandbox/`, `maestro_session*`, `maestro_sessions/`, `agent-forks.json`,
    `settings.local.json` and each forked agent's `agents/<name>.md`. Rewritten whole on every run; lines
    outside it are never touched. It replaces an `ignored` line or a hand-made layout (the marker,
    `/.claude/`, `!/.claude/`, then paths), keeping that layout's lines the block does not hold
    (`gitExcludeMigrated`: `"ignored"`, `"hand-made"` or `null`).
  - `ignored` and `maestro-only` skip the `.gitignore` section and put hooks and channel rules in
    `settings.local.json`. A flagless re-run keeps the mode it finds.
- **`maestro.json`, only when absent**: the seed install step 6 describes, with the skill map as
  `referenced_skills`, the catalog-intersected tags as `project_tags` and `landing_skill`
  `maestro:land-the-task`.
- **An existing `maestro.json`** gets only what is missing (`skillListsSeeded`): no `start_skills` → the
  fresh defaults (`to_maestro_tasks`: `confidence-check`, plus the design check when the project can
  invoke it); no `end_skills` → empty; the `maestro_manager` lists are not added to an existing object; a
  leftover `gates` key is removed. A list already present, even empty, is untouched, except that
  `maestro:land-the-task` in `end_skills.maestro` moves to `landing_skill` (`landingSkillMigrated`).
- **`runtimeVersion`** is stamped with the plugin's version (the field Step 0 compares). When the plugin is
  later older, each session start warns; the fix is `/plugin`, then `/reload-plugins`.
- **`secret_scan`** in `maestro.json`, only from `--secret-scan on|off`; on, the git hook files in
  `<git common dir>/hooks` (`pre-commit`, `maestro-secret-scan.sh`, `maestro-secret-scan.mjs`):
  [`secret-scan.md`](secret-scan.md).
- **Formatter ignore files**: [`formatter-ignore.md`](formatter-ignore.md).
- **`--skip-settings`** (`437`, for a run that must not touch them, such as Maestro's own repository
  refresh in a Docker worker): writes neither `.claude/settings.json` nor `.claude/settings.local.json`,
  nor the git exclude file or the git hooks folder (`secretScan` is `null`); every other write above runs
  as usual, in the same order. Without the flag nothing changes.

## JSON summary fields

`orchestratorSkill`, `installedOrchestratorSkill`, `hooksAdded`, `hooksProtected`, `hooksDelivery`,
`hooksWhy`, `hooksMigrated`, `oldFormWorktrees`, `permissionsAdded`, `hooksRemoved`,
`retiredScriptsRemoved`, `wroteRepoGitignore`, `ignoreMode`, `wroteGitExclude`, `gitExcludePath`,
`gitExcludeMigrated`, `seededConfig`, `skillListsSeeded`, `implAgents`, `projectTags`, `runtimeVersion`,
`runtimeVersionUpdated`, `formatterIgnore`, `formatterIgnoreFailed`, `formatterDetected`, `reportsSync`,
`handoffsSync`, `secretScan`, `settingsSkipped`.

A refusal exits 1, writes nothing and prints `{"ok": false, "refused": ..., "reason": ...}`:
`"config"`, `"ignore-mode"` and `"secret-scan"` (install step 6), or `"downgrade"`, which adds `projectRuntimeVersion` and
`pluginVersion` (update step 2; `--allow-downgrade` only on the user's explicit request).
