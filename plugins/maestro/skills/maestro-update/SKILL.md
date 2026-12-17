---
name: maestro-update
description: "Refreshes the Maestro runtime scripts from the plugin, re-renders the Maestro orchestrator skill (.claude/skills/maestro/SKILL.md) from .claude/maestro.json, and reviews any agent this project forked from a global template that has since fallen behind it. Use after hand-editing maestro.json, when the orchestrator's handoff table looks out of date, to pull script updates from a newer plugin version, or to see which forked agents differ from their template. To edit the config visually, open the project in the Maestro desktop app (apps/maestro) instead — a save there renders the orchestrator itself."
---

# Maestro Update

The Step 0 readiness hook sends the orchestrator here when it reports `"action":"update"` (a
version mismatch, or a handoff table out of step with `maestro.json`), so this file is the single
place the refresh procedure is written down.

## Workflow

1. **Check the sandbox allow-list first**, which writes nothing. It comes before the installer
   because every `excludedCommands` entry carries the plugin's versioned path: right
   after a plugin update the old entry is stale and the installer can fail on a sandbox write
   before the user is ever offered the fix.

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs .
   ```

   It prints JSON with `sandboxEnabled`, `upToDate`, `entries` (each `kind`, `value`, `why`),
   `broadEntries`, `herdr.present`, `herdr.inUse` (with the evidence behind it: `herdr.herdrEnv`,
   `herdr.socketExists`, `herdr.settingsEntries`, and `herdr.binary`), `hiddenUserSettings`, a
   `userSettings` object, `applyCommand` and `removeCommand`. Its installer entry carries the
   plugin's versioned path, so after every plugin update it is no longer up to date.

   **Every `!` line comes from a script's output, never from `${CLAUDE_PLUGIN_ROOT}`.** The
   commands it prints (`applyCommand`, `removeCommand`, `herdr.declineCommand` and the
   `userSettings` ones) name the protected installed plugin copy when `commandsProtected` is `true`.
   `${CLAUDE_PLUGIN_ROOT}` can be a folder a sandboxed session can write (a plugin installed from a
   local directory runs from its source folder), so never build a `!` line from it yourself. When
   `commandsProtected` is `false` they name the script that ran; tell the user `commandsWhy` in one
   line. An installed copy older than the commands Maestro pins to it counts as no protected copy:
   `commandsWhy` and `excludedWhy` then say to update the plugin with `/plugin`, then `/reload-plugins`.

   The Bash sandbox also hides your user settings files (`~/.claude/settings.json`,
   `settings.local.json`, and the same under `CLAUDE_CONFIG_DIR`). `hiddenUserSettings` lists the
   ones this sandboxed run cannot see (empty outside the sandbox, `null` when that could not be
   checked). While one is hidden, a value only it could set reads `null`, meaning **unknown**, never
   false: `sandboxEnabled`, `herdr.allowAllUnixSockets` and `herdr.ask` can all be `null` for that
   reason.

   The Bash sandbox hides the herdr binary unless `allowRead` lists it, so `command -v herdr`
   failing never means herdr is not installed. Read `herdr.inUse` (true when `HERDR_ENV=1`, the
   herdr socket exists, or a herdr entry is already in the project's sandbox settings) instead of
   re-deriving it.

   - **`sandboxEnabled` is `false`:** skip this step silently, the herdr opt-in included.
   - **herdr opt-in: ask only when `herdr.ask` is `true`** and the session is interactive. The
     script already folds in everything that rules the question out: the sandbox is not known to be
     on (`sandboxEnabled` must be `true`: an unset value is Claude Code's default, off, so it counts
     as disabled here), no herdr evidence, every herdr entry already in place (`herdr.present`; a
     hand-written `~` form counts), or an earlier No for this same entry set. Then ask
     **one `AskUserQuestion`**:
     *"Also let /maestro-manager start worker sessions in herdr by itself? This is a sandbox
     escape: any sandboxed command can then run anything unsandboxed through `herdr pane run`.
     Without it the manager prints the `claude -n ...` commands for you to run."* Options:
     `No (Recommended)`, `Yes, add the herdr entries`. No answer means No, without recording
     anything. On **No**, remember it by running `herdr.declineCommand` (it writes only
     `.claude/maestro-sandbox/herdr-decline.json`, a gitignored record, and no setting). On Yes,
     run the dry run again with `--herdr` appended and use its output below: its `applyCommand`
     adds the herdr entries along with the rest.
   - **`herdr.declined` is `true`, while the opt-in would otherwise be asked** (`sandboxEnabled` is
     `true`, herdr is in evidence, and `herdr.present` is `false`): don't ask. When `herdr.present`
     is `true` say nothing about a decline. Add one line to the report: *"The herdr sandbox
     opt-in was declined earlier. To opt in, run `! <applyCommand with --herdr>`, or ask me to
     offer it again."* If the user asks to be offered it again, re-run the dry run with
     `--ask-herdr` appended and ask the question above. A changed entry set (`herdr.declineStale`
     is `true`) is asked again as a fresh question.
   - **`herdr.ask` is `null`:** whether to ask is unknown, because a hidden user settings file could
     set `sandbox.enabled` or `allowAllUnixSockets`. Don't ask the herdr question this run; add one
     line to the report: *"Can't tell whether the herdr opt-in applies: the sandbox hides your user
     settings (`<hiddenUserSettings>`)."* The user-settings opt-in below fixes that.
   - **User-settings opt-in: ask only when `userSettings.ask` is `true`** and the session is
     interactive (the script folds in: this run is sandboxed, a user settings file is hidden, the
     entries are not all in place, no earlier No for this same file set). Ask **one
     `AskUserQuestion`**: *"Let sandboxed commands read your Claude Code user settings files
     (`<userSettings.files>`)? <userSettings.offer>"* — keep the offer's sentence that any `env`
     block in them becomes readable to every sandboxed command in this project, host workers
     included. Options: `No (Recommended)`, `Yes, let the sandbox read them`. No answer means No,
     without recording anything. On **No**, run `userSettings.declineCommand` (it writes only
     `.claude/maestro-sandbox/user-settings-decline.json`, and no setting). On **Yes**, run the dry run
     again with `--user-settings` appended (and `--herdr` too if the user also chose herdr) and use
     its output below: its `applyCommand` adds those entries along with the rest. Without the entry a
     host worker's prepare step grants no advance-branch helper while a file is hidden, and says so.
   - **`userSettings.declined` is `true` while a file is hidden:** don't ask. Add one line to the
     report: *"The sandbox read access to your user settings was declined earlier. To opt in, run
     `! <userSettings.applyCommand>`, or ask me to offer it again."* If asked, re-run the dry run
     with `--ask-user-settings` appended and ask the question above. `userSettings.declineStale`
     `true` (a different file set) is asked as a fresh question.
   - **Not `upToDate` (in the run you are using):** show the user each entry of `entries` as
     `value` with its `why`, point to
     [`../maestro-install/references/sandbox.md`](../maestro-install/references/sandbox.md), and
     ask them to run `! <applyCommand>` themselves, the printed command verbatim. **Never run
     `--apply` yourself**: a sandboxed command can never write a settings file, and what runs
     outside the sandbox is the user's choice. If `broadEntries` is non-empty, say those wide
     patterns can be deleted by hand once the narrow entries are in. Continue with step 2 whether
     or not they run it.
   - **Retired exclusions.** Earlier versions excluded `node .claude/scripts/...` commands by
     relative path, which ran whatever file sat at that path in any folder. `staleEntries` lists the
     ones still in this project's local settings: the `applyCommand` replaces them with absolute
     entries naming the installed plugin, pinned to this project. `staleWorktrees` lists task
     worktrees whose own local settings still carry them (`settingsPath`, `entries`): name each to
     the user; running the host worker's prepare step again drops them, or the user deletes those
     lines by hand.
   - **No protected plugin copy (`needBang` non-empty):** no exclusion is offered, because a folder a
     sandboxed session can write holds the installed plugin (`excludedWhy` says which). Tell the user
     the commands in `needBang` now run only as `!` lines they type themselves.
   - **`writableUserEntries` non-empty:** an `excludedCommands` entry the user wrote runs a file a
     sandboxed session can write. Name each (`value`, `file`) and leave it: only the user changes it.
   - **`herdr.unparseableSettings` is non-empty:** tell the user which settings files do not parse
     and that `allowAllUnixSockets` was read as unset from them.
   - **`upToDate` and no herdr or user-settings opt-in chosen:** say nothing about it.

2. **Refresh the runtime scripts and the orchestrator skill body** by re-running the installer
   (idempotent — leaves settings that are already present alone, and appends only the `.gitignore`
   lines that are missing, so a glob added in a newer version reaches an existing install once):

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --print install
   ```

   That prints the installer's exact command (the installed plugin and this project by absolute
   path). Run the printed text unchanged, alone in its call: the sandbox allow-list's
   `excludedCommands` entry (step 1) matches only that text. A printed line starting `! ` is the
   user's to run. This overwrites the project-copied scripts in `.claude/scripts/` with the plugin's, and stamps
   the plugin's `plugin.json` version into `maestro.json`'s `runtimeVersion` — the field the Step 0
   check compares against. It also adds the `Edit(/.claude/channels/**)` and absolute main-checkout `Edit(//…/.claude/channels/**)` allow rules when missing: the portable `Edit(/.claude/channels/**)` in
   `.claude/settings.json`, and the machine-specific absolute one in the gitignored `.claude/settings.local.json` (the installer
   also adds that file to the repo `.gitignore`); the old `Write(...)` rule is removed from both (`permissionsAdded` in its JSON
   summary), so subagents' channel writes are not judged by the auto-mode classifier; a second run leaves both files unchanged.
   **Hook form.** When the installed maestro plugin is protected, enabled for this project and
   delivers every Maestro hook (`hooksProtected: true`), the update removes the project's
   `.claude/scripts` hook registrations from `settings.json` and `settings.local.json`
   (`hooksMigrated`) and adds none, so each hook fires once, from the plugin. Hooks that are not
   Maestro's are never touched, and a second run changes nothing. Otherwise the hooks stay in the
   project form and `hooksWhy` says why; tell the user in one line. List `oldFormWorktrees` when it
   is not empty: those task worktrees keep the old form until each is updated or removed. Running
   sessions and workers keep the hooks they started with until a `/reload-plugins` or a restart.
   When the plugin is later older than the version this project was installed with, each session
   start prints one warning naming both versions; the fix is to update the plugin with `/plugin`,
   then `/reload-plugins`.
   It also adds `~/.cache/maestro/workers/<project>-<hash8>` (the project folder's name plus a short hash of its path; it holds the kept worker conversations and the worker-image lock) and `~/.cache/maestro/worker-modules/<project>-<hash8>` to BOTH `sandbox.filesystem.allowRead` and `allowWrite` in `.claude/settings.local.json`, so the manager can run `finish-worker` for a finished worker and a real `prune` itself; a project not updated since lacks the read entries, and the manager then hands you one `!` command instead. It also adds `~/.config/maestro/launches` (the host launch records) to `sandbox.filesystem.allowRead` only, never `allowWrite`, so the manager can run `close-worker` and close a merged Docker worker's pane itself; a project not updated since refuses that close with `NOT closed` (the launch record could not be read), and this update is the fix. Uninstall removes exactly those entries. A lock an older running plugin left in `~/.config/maestro/locks` no longer serialises against the new one during the upgrade: accepted.
   A project installed with `--ignore-mode ignored` or `--ignore-mode maestro-only` keeps that mode
   without the flag (the installer finds its marker or its `# Maestro begin` block in `.git/info/exclude`):
   hooks and the allow rule go to `.claude/settings.local.json` and the tracked `settings.json` and
   `.gitignore` are not touched. In `maestro-only` mode the block of Maestro's own paths is rewritten,
   so a path a newer version writes is covered. A hand-made exclude layout (the `ignored` marker
   followed by `/.claude/` and `!/.claude/`, then Maestro's paths; comment and blank lines between
   them are fine) is read as `maestro-only` and
   replaced by the block; when `gitExcludeMigrated` is `"hand-made"`, tell the user so, and that any
   line of theirs the block does not hold was kept below it.

   **It refuses a downgrade.** When `maestro.json`'s `runtimeVersion` is newer than this plugin's
   version, the installer writes nothing, exits 1 and prints
   `{"ok":false,"refused":"downgrade","projectRuntimeVersion":…,"pluginVersion":…,"reason":…}`.
   Stop there and tell the user why, quoting both versions: the installed maestro plugin is older
   than this project's runtime, so the fix is to update the plugin, not this project. Re-run with
   `--allow-downgrade` appended **only if the user explicitly asks** to roll the project back to the
   plugin's version.

   It also rewrites the plugin-owned regions of `.claude/skills/maestro/SKILL.md` (the list is
   `MANAGED_REGIONS` in `lib/maestro-skill-regions.cjs`) from `templates/maestro/SKILL.md`. Content
   **outside** those markers is the user's and is never touched; the rendered
   `<!-- Maestro:HANDOFFS -->` table is carried across.

   If the JSON summary's `skillListsSeeded` is not `null`, the project's `maestro.json` predated the
   start/end skill lists and this run filled in the missing ones with the fresh-seed defaults (and
   removed a leftover `gates` key). Tell the user which (`start_skills`, `end_skills`, `gates`) and that
   they can change them on the Maestro desktop app's `/maestro` page. Lists already present are never touched,
   with one exception: when `skillListsSeeded.landingSkillMigrated` is set, `maestro:land-the-task`
   moved from `end_skills.maestro` to `landing_skill` (the one skill that lands a finished task); say
   so, and that it still runs once, after the end skills. A project that never listed it gets no
   landing skill; it can pick one on the `/maestro` page.

   Report `orchestratorSkill.action` from the JSON summary:
   - `synced` — regions refreshed (`.regions` lists which). Mention if the steps changed.
   - `unchanged` — the body was already current.
   - `installed` — no skill was there; the template was written fresh.
   - `migrated` — the install predates the markers. The old file is at `.backup`
     (`.claude/skills/maestro/SKILL.md.bak`) and the template replaced it. **Say so explicitly** and
     offer to re-apply any custom prose from the `.bak` outside the managed regions before deleting it.

3. **Run the renderer**, after step 2 — a `migrated` sync leaves the handoff table at its
   placeholder, and this restores it from each workflow's derived success path. Run the text this
   prints, alone in its call (a line starting `! ` is the user's to run):

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --print render
   ```

   If it reports `maestro/SKILL.md not found`, the orchestrator was never installed. Stop and ask
   the user to run `/maestro-install` — it is user-only, so you can't invoke it yourself.

4. **List forked agents that have fallen behind their template.** `list` writes nothing; it reports
   one line per forked agent and names the ones that differ:

   ```bash
   node .claude/scripts/maestro-agent-forks.cjs list
   ```

   If it names any, see `references/forked-agents.md` for showing the diff and applying the user's
   `update` / `keep` / `detach` decision.

5. **Check for skill references that no longer resolve.** `maestro.json` names skills by id, and an id
   can dangle when the plugin that supplied it is uninstalled or not enabled for this project, or
   when the skill was deleted. This writes nothing and always exits 0:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro-stale-refs.cjs" .
   ```

   It prints `{"checked", "dangling": [{"id","reason","where"}], "suggestions": [...]}`, plus
   `"unconfirmed"` and `"unconfirmedNote"` when a settings file exists but could not be read (a
   permission error; an unparseable file does not count). A missing file does not count either,
   except inside the Bash sandbox (`SANDBOX_RUNTIME=1`), which hides `~/.claude/settings.json` so it
   looks missing: there a missing user settings file counts as unreadable for every plugin that
   `~/.claude/plugins/installed_plugins.json` records at user scope. Then those plugin skills are not
   reported as dangling, because that file may enable the plugin; relay `unconfirmedNote` as its own
   line ("cannot confirm, settings unreadable"), apart from the dangling references, and do not count
   it as a problem. When the note ends with a `! node …` command, give the user that command to run,
   verbatim (it names the protected installed copy when there is one, never `${CLAUDE_PLUGIN_ROOT}`):
   it re-runs this check outside the sandbox and settles it. A plugin with no install record, or one
   a readable project settings file switches off, is still reported as dangling. When
   `dangling` or `suggestions` is non-empty, show each suggestion to the user as it is written. Do
   not edit `maestro.json` to remove a reference yourself: the references are the user's graph, and
   removing one is a decision for the Maestro app's workflow view. A suggestion saying `maestro.json`
   has no `start_skills` means the project was upgraded by copying files alone: tell the user to run
   `/maestro-install` (it is user-only) so the defaults are written. When both are empty, say nothing
   about it beyond "no dangling skill references".

6. **Check for herdr**, which writes nothing. Use step 1's `herdr` object (rerun the dry run if
   step 1 was skipped); a failed `command -v herdr` alone never means "not installed", because the
   sandbox hides the binary. Add at most one line to the report, never a question, and never more
   than once per run:
   - **`sandboxEnabled` is not `true`, or `herdr.declined` is `true` with `herdr.present` `false`:**
     say nothing here (step 1 already reported the decline). With `herdr.present` `true` the
     entries are in, so the rules below apply as usual.
   - **`herdr.binary` is non-null:** say nothing about it.
   - **`herdr.binary` is null but `herdr.inUse` is `true`:** *"herdr is running, but this project's
     sandbox can't see it. To let it, run `! <applyCommand with --herdr>`"* (step 1's
     `applyCommand` with ` --herdr` appended when it lacks it). Say nothing when `herdr.present` is
     `true` (the entries are in, and the binary is simply outside this sandbox's reach).
   - **No evidence at all** (`herdr.inUse` is `false` and `herdr.binary` is null): *"herdr is not
     installed (optional: it lets /maestro-manager start epic worker sessions); see
     [`../maestro-install/references/herdr.md`](../maestro-install/references/herdr.md), whose
     commands you run yourself with `!`."*

7. **Report the formatter step** from step 2's JSON summary, never as a question. The installer
   appends the managed `.claude/` paths to a `.prettierignore`, `.eslintignore` or `.biomeignore`
   that already exists, so a formatter does not rewrite files whose hash the sync compares
   (see [`../maestro-install/references/formatter-ignore.md`](../maestro-install/references/formatter-ignore.md)).
   - `formatterIgnore` lists added lines: say which file got which lines (a project file to commit).
   - Nothing added and no failure: say nothing, or "formatter ignore already current".
   - **`formatterDetected` is `true` but the ignore file could not be edited** (`formatterIgnoreFailed`
     is non-empty, or `formatterDetected` is `true` while `formatterIgnore` is `{}`, meaning a
     `format` script, a lint-staged glob or another formatter with no ignore file): print one line,
     *"A formatter is configured but its ignore file could not be edited. Exclude
     `<formatterIgnorePaths>` from it, or a reformatted managed file gets a different hash and is
     reported stale-customized on every update."*
   - **`reportsSync.staleCustomized` or `handoffsSync.staleCustomized` is non-empty and
     `formatterDetected` is `true`:** add one hint line: *"Those files may differ only by formatting.
     With the paths above excluded from the formatter, restore the seed text for them and re-run
     the installer; they then stop reporting stale-customized."* Say it only once.

8. **Check how far each workflow has drifted from the seed**, after the steps above. This is
   **read-only**: it writes nothing, never touches `maestro.json`, never re-renders the
   orchestrator, and always exits 0. It needs no sandbox allow-list entry (a read-only script, like
   step 4's `list`), so run it in exactly this form, one per call:

   ```bash
   node .claude/scripts/maestro-workflow-drift.cjs .
   ```

   It prints one JSON line: `{"checked", "summary", "workflows": [{"name","verdict",...}], "report": [...], "apply"}`.
   Each `verdict` is `identical`, `differs`, `missing-in-project` or `project-only`; the last two are
   information, not problems. See `references/workflow-drift.md` for what it compares.
   - **No workflow is `differs`** (every verdict is `identical`, `project-only` or
     `missing-in-project`, or `checked` is `false`): add one line to the report, `summary` as
     printed. Nothing more.
   - **Any workflow `differs`:** put `report` in the report as written, the detail included, ending
     with how to apply. Never apply a change yourself and never offer to overwrite: the workflows
     are the user's graph, changed only through the Maestro app's workflow view or the
     `update-workflow` skill.
   - **Any workflow whose entry carries `offers`** (it has the steps of a seeded route but no condition
     edge between them, whether forked from an older seed or edited by hand): say once per offer that
     the route is available to add through the `update-workflow` skill or the app, naming the two steps
     and the label as the offer prints them. Four routes can be offered:

     | Route | Label | Offered to a workflow with |
     | --- | --- | --- |
     | `scribe` → `test` | `test change needed that scribe cannot make` | a `scribe` and a `test` step |
     | `<builder>` → `test` | `PARTIAL: a test file or test run the <builder> could not write or make` | a builder on its success path, plus `test`, `reviewer` and `scribe` steps |
     | `scribe` → `<builder>` | `PARTIAL: a code change or published plugin doc the scribe may not make` | the same |
     | `<builder>` → `reviewer` | `a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review` | the same |

     With several builders, each gets its own three routes, and the `scribe` → `<builder>` label ends
     with the builder's name in parentheses so the labels stay distinct. A route is never offered to a
     workflow that already has a condition edge between the two steps, whatever its label. The seeded
     `default` and `tdd` workflows carry all four for a new install only (`Tests` carries the first):
     an existing project gets them only through this offer, because an update never rewrites a
     project's workflows. Each route is bounded by its handoff details (resolved like any route:
     project file, global store, bundled seed): the scribe's two routes and `<builder>` → `test` are
     used once per task each, and the re-review runs once per fix asked for. Never add one yourself.

9. **Report**: scripts refreshed, what happened to the skill body (`orchestratorSkill.action`), the
   workflow → success-path rows now in the table, and the decision for each forked agent (or that
   none had diverged), any dangling skill references step 5 found, step 6's herdr line if any,
   step 7's formatter lines if any, step 8's drift summary, and step 1's `! <applyCommand>` if one
   is still to run.

## Notes

- Run each command exactly as written, one per call: sandbox exclude rules match the command text.
- An `EPERM` on `.claude/skills/maestro/SKILL.md` or `.claude/settings.json` is the sandbox. Don't
  retry; give the user a `!` run of the failed command, and point to
  [`../maestro-install/references/sandbox.md`](../maestro-install/references/sandbox.md) for the
  allow-list step 1 offers. Never edit sandbox settings yourself.
- `maestro.json` is the source of truth. The `SubagentStart` hook reads it at runtime, so subagent
  skill injection is current even between updates — only the handoff table needs re-rendering.
- If `/maestro` fails to start on a long-installed project, the cause is usually stale
  orchestrator frontmatter, which an update never rewrites — see `references/frontmatter-trap.md`.
