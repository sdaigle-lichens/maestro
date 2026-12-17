# What `maestro-install.js` writes

Read this when the user asks what an install or update changed, or a JSON summary field is not
explained in the skill. Both `/maestro-install` (step 6) and `/maestro-update` (step 2) run the same
installer. It is idempotent: a second run adds nothing and rewrites no identical file.

## Files and settings

- **Orchestrator skill** `.claude/skills/maestro/SKILL.md`: copied whole if absent; otherwise only the
  plugin-owned managed regions (`MANAGED_REGIONS` in `lib/maestro-skill-regions.cjs`, e.g.
  `Maestro:STEPS`, `Maestro:PRINCIPLES`) are re-synced from `templates/maestro/SKILL.md`. Everything
  outside them, the frontmatter and the rendered `Maestro:HANDOFFS` table are kept.
- **Runtime scripts** into `.claude/scripts/` (hook scripts renamed `.cjs`, `lib/*.cjs`, and
  `maestro-step1-gates.cjs` and `maestro-end-skills.cjs`, without which `/maestro` cannot run),
  overwriting older copies. The retired `bash-validation.sh` hook and script are removed
  (`hooksRemoved`, `retiredScriptsRemoved`).
- **Hooks, in one of two forms.** Claude Code runs hooks outside the sandbox, so where they run from matters.
  - *Protected* (`hooksProtected: true`, `hooksDelivery: "plugin"`): the maestro plugin is installed
    for this project, enabled, delivers every Maestro hook from its `hooks/hooks.json`, and no folder a
    sandboxed session can write or rename into holds it. No Maestro hook is registered in
    `.claude/settings.json` or `settings.local.json`, and any found there is removed (`hooksMigrated`;
    the project's own hooks are kept). Each hook fires once, from the plugin. No machine path is written.
  - *Not protected* (`hooksProtected: false`, `hooksDelivery: "project"`): the plugin is missing,
    disabled, installed for another project, lacks a hook, or sits where a session can write. Hooks are
    merged into `.claude/settings.json` (other keys kept) and run from `.claude/scripts/`, which a
    sandboxed session can replace. `hooksWhy` says why.
  - `oldFormWorktrees`: task worktrees whose own settings still register the project form; they keep it
    until each is updated or removed. Running sessions and workers keep the hooks they started with
    until `/reload-plugins` or a restart.
- **Channel allow rules**: `Edit(/.claude/channels/**)` in `permissions.allow` of `settings.json`, and
  the machine-specific `Edit(//<main checkout>/.claude/channels/**)` (covers a session started in a
  worktree) in the gitignored `settings.local.json`; `**/.claude/settings.local.json` is added to the
  repo `.gitignore`. The old `Write(...)` rule, which never matched, is removed from both. They keep
  Claude Code's auto-mode classifier from judging subagents' handoff-payload writes. Listed in
  `permissionsAdded` (empty on a re-run).
- **Worker folders and launch records** in `settings.local.json`: `~/.cache/maestro/workers/<project>-<hash8>`
  and `~/.cache/maestro/worker-modules/<project>-<hash8>` in both `allowRead` and `allowWrite`, and
  `~/.config/maestro/launches` (or `MAESTRO_LAUNCHES_DIR`) in `allowRead` only. What each is for and what
  fails without it: [`sandbox.md`](sandbox.md#the-workers-cache-entry-added-by-the-installer). Listed
  in `permissionsAdded`; `/maestro-uninstall` removes exactly them.
- **Ignore mode** (`ignoreMode`), done before anything else:
  - `committed` (default): a `# Maestro` section in the repo-root `.gitignore`
    (`git rev-parse --show-toplevel`) with `**/.claude/maestro_session*`, `**/.claude/maestro_sessions/`,
    `**/.claude/channels/`, `**/.claude/maestro-tasks/claims/`, `**/.claude/maestro-tasks/views/` and
    `**/.claude/maestro-metrics/` (any depth, so no per-project `.gitignore`). A re-run appends only the
    missing lines, so a glob added in a newer version reaches an existing install once.
  - `ignored`: appends `.claude/` under a `# Maestro (added by maestro-install)` marker to the clone-local
    exclude file (`git rev-parse --git-path info/exclude`, right for worktrees and submodules; created if
    missing; nothing added when `.claude/` is already ignored or the line exists). Never committed. Not a
    `.claudeignore`: Claude Code has none.
  - `maestro-only`: a block between `# Maestro begin (…)` and `# Maestro end` in the same exclude file,
    listing only Maestro's paths under `.claude/` (`maestro.json` and its `.*` siblings, `scripts/`,
    `skills/maestro/`, `handoffs/`, `reports/`, `epics/`, `logs/`, `channels/`, `maestro-tasks/`,
    `maestro-metrics/`, `maestro-sandbox/`, `maestro_session*`, `maestro_sessions/`, `agent-forks.json`,
    `settings.local.json`, and each forked agent's `agents/<name>.md`), anchored at the project's path in
    the repo. Rewritten whole on every run, so newer paths and later forks are covered at the next install
    or update; lines outside it are never touched. It replaces an `ignored`-mode line and a hand-made
    layout (the marker, `/.claude/`, `!/.claude/`, then paths; comments and blank lines between are fine),
    keeping lines of that layout the block does not hold. `gitExcludeMigrated`: `"ignored"`,
    `"hand-made"` or `null`.
  - `ignored` and `maestro-only` never write the `.gitignore` block and put hooks and channel allow rules
    in `settings.local.json`, not the tracked `settings.json`. A flagless re-run keeps the mode it finds
    (the marker or the block). Outside a git repo both refuse (`refused: "ignore-mode"`) with nothing
    written.
- **`maestro.json` seed, only when absent.** An application chain gets six workflows (`default`, `tdd`,
  `Refactor`, `Documentation`, `Review`, `Tests`) around `--impl-agents`; exactly `infra` gets three
  (`default`, `Documentation`, `Review`), with no `test`/`refactor` step since the infra agent runs its
  own format/validate/lint/plan-diff. The skill map becomes `referenced_skills` and the
  catalog-intersected tags `project_tags`. A fresh seed sets `landing_skill` to `maestro:land-the-task`.
- **An existing `maestro.json`** gets only what is missing (`skillListsSeeded`): no `start_skills` → the
  fresh defaults (`to_maestro_tasks`: `confidence-check`, plus the design check when the project can
  invoke it); no `end_skills` → the empty default; the `maestro_manager` lists default to empty and are
  not added to an existing `start_skills`/`end_skills` object; a leftover `gates` key is removed. A list
  already present, even empty, is untouched, except that `maestro:land-the-task` in `end_skills.maestro`
  moves to `landing_skill` (`landingSkillMigrated`). A project that never listed it gets no landing skill.
- **`runtimeVersion`** is stamped with the plugin's version: the field Step 0 compares, and the only
  other field written into an existing config. When the plugin is later older than this value, each
  session start prints one warning naming both; the fix is `/plugin`, then `/reload-plugins`.
- **Formatter ignore files**: see [`formatter-ignore.md`](formatter-ignore.md).

## JSON summary fields

`orchestratorSkill`, `installedOrchestratorSkill`, `hooksAdded`, `hooksProtected`, `hooksDelivery`,
`hooksWhy`, `hooksMigrated`, `oldFormWorktrees`, `permissionsAdded`, `hooksRemoved`,
`retiredScriptsRemoved`, `wroteRepoGitignore`, `ignoreMode`, `wroteGitExclude`, `gitExcludePath`,
`gitExcludeMigrated`, `seededConfig`, `skillListsSeeded`, `implAgents`, `projectTags`, `runtimeVersion`,
`runtimeVersionUpdated`, `formatterIgnore`, `formatterIgnoreFailed`, `formatterDetected`, plus
`reportsSync` and `handoffsSync`.

Refusals print `{"ok": false, "refused": ..., "reason": ...}` and write nothing: `"config"` (an
unparseable or non-v3 `maestro.json`), `"ignore-mode"` (not a git repo) and `"downgrade"` (the
project's `runtimeVersion` is newer than the plugin; `--allow-downgrade` overrides).
