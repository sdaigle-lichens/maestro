# Uninstall and purge

Uninstall is **deliberately not symmetrical** with install: install writes files the app owns, uninstall
deletes files the _user_ may have hours of work in.

## The two levels are the contract

| | Default | `--purge` adds |
| --- | --- | --- |
| Removes | Maestro's hook registrations, permission and sandbox entries, session state, `maestro-tasks/claims/`, `maestro-tasks/tested/`, a legacy `agent: "maestro"` key, the secret scan's `pre-commit`, runner and scan copy when Maestro's own (`432`, for the whole repository) | the orchestrator skill (and a `SKILL.md.bak`), the copied scripts, `maestro.json`, the git-exclude lines (terminal) |
| Keeps | `maestro.json`, `.claude/scripts/`, `.githooks/secret-scan-allowlist.json`, any `pre-commit` that is not Maestro's | `.claude/handoffs/`, `.claude/reports/`, `.claude/maestro-tasks/`, the `.gitignore` block |

Collapsing the two, or making purge the default, turns "stop the hooks" into silent data loss.

**With the plugin installed, a plain uninstall hands the hooks back to the plugin's copies, which keep
firing.** That is the fallback, not a fault. Disabling the plugin is the way to stop them, not `--purge`.

**Both hook forms come out at every level (`290`)**, from `settings.json` and `settings.local.json`. The
plugin's own `hooks.json` is left alone.

## Session state

- **`SESSION_FILES` and `maestro-session-cleanup` deliberately differ (`064`): do not "restore" parity.**
  Uninstall takes the **whole** `maestro_sessions` directory (so the removal must pass `recursive`, and
  `uninstallPlan` lists a directory among the files). `removeSessionState`, called at `SessionEnd`, takes
  only **the ending session's own** subdirectory. Both still list the three pre-`064` flat names, which
  nothing else clears.
- **`maestro-tasks/claims/` (`066`) goes at every level too**, by its own inline check in both
  implementations: it is ephemeral but nests under user content, so it is no `SESSION_FILES` entry and is
  independent of the tasks opt-in.

## User content that survives a purge

`.claude/maestro-tasks/`, `.claude/reports/` and `.claude/handoffs/` hold user work; a hand-edited handoff
or report is what `syncedFrom` exists to protect. The plan and report list them (`maestroTasks`,
`materializedReports`, `materializedHandoffs` as `{ dir, files }`, `findMaterializedFiles()`) at every
level, informational only.

| Deletes | Terminal flag (each needs `--purge`, refused without it) | App |
| --- | --- | --- |
| tasks | `--delete-maestro-tasks` | `deleteMaestroTasks` |
| reports | `--delete-materialized-reports` | never |
| handoffs | `--delete-materialized-handoffs` | never |

The scripts never prompt. The `maestro-uninstall` skill asks per directory (skipping an empty or absent one,
never folding them into one question) and passes only the agreed flags on a follow-up run.

**Reinstall after a purge (`059`).** Purge deletes every `syncedFrom` entry but not the files, which then
look `untracked` to `decideSync`. The `adopt` verdict retracks and refreshes one whose content matches the
current template or a recorded prior version; without it they would stay frozen forever, silently. See
`agent-fork-sync`'s shared-decision sub-concept.

## Git-exclude lines (terminal, purge only; `removedGitExclude`)

- `ignored` mode: the `# Maestro (added by maestro-install)` marker and the `.claude/` line directly under
  it. A user's own or unmarked `.claude/` line is never touched.
- `maestro-only` mode: the whole `# Maestro begin` … `# Maestro end` block (`stripMaestroOnlyBlock`); a
  BEGIN with no END is left alone.

Purge-only because a plain uninstall keeps the `maestro.json` and orchestrator skill those lines hide. After
a purge the kept `settings.json`, `reports/` and `handoffs/` show as untracked.

## Remove only our own

- A hook command is Maestro's only if it points into `.claude/scripts/` **and** its whole basename is a
  script the install registers or a `RETIRED_HOOK_SCRIPTS` name (`scriptNameIn`). A substring test would
  claim a user's `maestro-session-log-wrapper.cjs`.
- Entries and event lists are pruned **only where the uninstall emptied them** (`removeHooksWhere`). An
  entry the user left empty comes out as it went in.
- Settings are parsed **before the first deletion**, so an unparseable `settings.json` leaves the project
  as it was, not half-uninstalled.

## What a purge targets

Two sources, unioned:

- **The manifest**: what the current release installs.
- **A sweep** of `.claude/scripts/` (including `lib/`) and `.claude/templates/handoffs/`, filtered by
  `looksAppInstalled()`: basenames starting with `maestro-`, plus `RETIRED_HOOK_SCRIPTS`. It catches orphans
  of older releases; anything else there is the user's. Nothing writes `templates/handoffs/` any more: it is
  swept only for projects installed by `0.4.1` or earlier.

`purgeTargets()` returns the list **most consequential first**, and that is functional: the confirmation
renders it, and `maestro.json`, the one file the user cannot get back, must not sit below the fold.

**`maestro-uninstall.js` `require`s `HOOK_REGISTRATIONS` and `runtimeAssets` from `maestro-install.js`
(`060`).** Never re-type either list there: hand-kept copies fell four scripts behind, and a purge then
reported "nothing to purge" for files it had never looked for.
