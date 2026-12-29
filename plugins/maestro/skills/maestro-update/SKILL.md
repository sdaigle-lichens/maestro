---
name: maestro-update
description: "Refreshes the project's Maestro runtime and orchestrator. Use after hand-editing maestro.json, when the runtime or handoff table is outdated, or to check forked agents."
---

# Maestro Update

The Step 0 readiness hook sends the orchestrator here when it reports `"action":"update"` (a version
mismatch, or a handoff table out of step with `maestro.json`). This is the one place the refresh
procedure is written down. To edit the config visually, open the project in the Maestro desktop app
(apps/maestro) instead: a save there renders the orchestrator itself.

## Workflow

1. **Check the sandbox allow-list first** (writes nothing). It runs before the installer because every
   `excludedCommands` entry carries the plugin's versioned path: after a plugin update the old entry is
   stale, and the installer could fail on a sandbox write before the user is offered the fix.

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs .
   ```

   It prints JSON with `sandboxEnabled`, `upToDate`, `entries` (each `kind`, `value`, `why`),
   `broadEntries`, a `herdr` object, `hiddenUserSettings`, a `userSettings` object, `applyCommand` and
   `removeCommand`.

   **Every `!` line comes from a script's output, never from `${CLAUDE_PLUGIN_ROOT}`.** The printed
   commands (`applyCommand`, `removeCommand`, `herdr.declineCommand`, the `userSettings` ones) name the
   protected installed copy when `commandsProtected` is `true`; `${CLAUDE_PLUGIN_ROOT}` can be a
   sandbox-writable source folder. When `commandsProtected` is `false`, tell the user `commandsWhy` in
   one line. An installed copy older than the commands Maestro pins to it counts as no protected copy:
   `commandsWhy` and `excludedWhy` then say to update the plugin with `/plugin`, then `/reload-plugins`.

   The sandbox hides the user settings files (`~/.claude/settings.json`, `settings.local.json`, the same
   under `CLAUDE_CONFIG_DIR`): `hiddenUserSettings` lists them (empty outside the sandbox, `null` when
   unchecked), and while one is hidden `sandboxEnabled`, `herdr.allowAllUnixSockets` and `herdr.ask` can
   read `null`, meaning unknown, never false. It also hides the herdr binary unless `allowRead` lists
   it, so a failed `command -v herdr` never means herdr is absent: read `herdr.inUse` (true on
   `HERDR_ENV=1`, an existing herdr socket, or a herdr entry already in settings; evidence in
   `herdr.herdrEnv`, `herdr.socketExists`, `herdr.settingsEntries`) and `herdr.binary`.

   - **`sandboxEnabled` is `false`:** skip this step silently, herdr opt-in included.
   - **herdr opt-in: ask only when `herdr.ask` is `true`** and the session is interactive (the script
     already rules out: sandbox not known to be on — an unset `sandboxEnabled` is Claude Code's default,
     off — no herdr evidence, every entry in place (`herdr.present`; a hand-written `~` form counts), or
     an earlier No for this same entry set). Ask **one `AskUserQuestion`**: *"Also let /maestro-manager
     start worker sessions in herdr by itself? This is a sandbox escape: any sandboxed command can then
     run anything unsandboxed through `herdr pane run`. Without it the manager prints the
     `claude -n ...` commands for you to run."* Options: `No (Recommended)`, `Yes, add the herdr
     entries`. No answer means No, recording nothing. On **No**, run `herdr.declineCommand` (writes only
     the gitignored `.claude/maestro-sandbox/herdr-decline.json`). On **Yes**, re-run the dry run with
     `--herdr` and use that output.
   - **`herdr.declined` is `true`** while the opt-in would otherwise be asked (`sandboxEnabled` `true`,
     herdr in evidence, `herdr.present` `false`): don't ask; add to the report *"The herdr sandbox
     opt-in was declined earlier. To opt in, run `! <applyCommand with --herdr>`, or ask me to offer it
     again."* If asked, re-run the dry run with `--ask-herdr` and ask the question above. With
     `herdr.present` `true`, say nothing about a decline. `herdr.declineStale` `true` (a changed entry
     set) is asked as a fresh question.
   - **`herdr.ask` is `null`** (a hidden user settings file could set `sandbox.enabled` or
     `allowAllUnixSockets`): don't ask this run; add to the report *"Can't tell whether the herdr
     opt-in applies: the sandbox hides your user settings (`<hiddenUserSettings>`)."* The user-settings
     opt-in below fixes that.
   - **User-settings opt-in: ask only when `userSettings.ask` is `true`** and the session is
     interactive (the script folds in: sandboxed run, a hidden user settings file, entries not all in
     place, no earlier No for this file set). Ask **one `AskUserQuestion`**: *"Let sandboxed commands
     read your Claude Code user settings files (`<userSettings.files>`)? <userSettings.offer>"*, keeping
     the offer's sentence that any `env` block in them becomes readable to every sandboxed command in
     this project, host workers included. Options: `No (Recommended)`, `Yes, let the sandbox read
     them`. No answer means No, recording nothing. On **No**, run `userSettings.declineCommand` (writes
     only `.claude/maestro-sandbox/user-settings-decline.json`). On **Yes**, re-run the dry run with
     `--user-settings` (plus `--herdr` if also chosen) and use that output. Without it a host worker's
     prepare step grants no advance-branch helper while a file is hidden, and says so.
   - **`userSettings.declined` is `true` while a file is hidden:** don't ask; add to the report *"The
     sandbox read access to your user settings was declined earlier. To opt in, run
     `! <userSettings.applyCommand>`, or ask me to offer it again."* If asked, re-run the dry run with
     `--ask-user-settings` and ask the question above. `userSettings.declineStale` `true` (a different
     file set) is asked as a fresh question.
   - **Claude launcher opt-in: only when `.claude/maestro.json` has `"worker_runtime": "docker"`**, and
     then only when `claudeLauncher.ask` is `true` (sandbox on, the `claude` on PATH under your home
     folder, its entry missing, no earlier No). Ask **one `AskUserQuestion`**: *"Let sandboxed commands
     read the claude launcher (`<claudeLauncher.launcher>`)? Without it the manager's `ready` cannot tell
     whether the Docker worker image is current."* Options: `No (Recommended)`, `Yes, add the entry`. No
     and decline are handled as for user settings, with `claudeLauncher.declineCommand`,
     `--ask-claude-launcher` and `--claude-launcher` (record: `claude-launcher-decline.json`).
   - **Not `upToDate` (in the run you are using):** show each entry as `value` with its `why`, point to
     [`../maestro-install/references/sandbox.md`](../maestro-install/references/sandbox.md), and ask the
     user to run `! <applyCommand>` themselves, verbatim: the one `!` line this update needs.
     **Never run `--apply` yourself**: a sandboxed command can never write a settings file, and what
     runs outside the sandbox is the user's choice. If `broadEntries` is non-empty, say those wide patterns
     can be deleted by hand once the narrow entries are in.

     **Wait for it before step 2.** Steps 2 to 4 run the installer, the renderer, a fork update and the
     report reconcile through `excludedCommands` entries, and each entry names the plugin's versioned
     folder: after a plugin update the old entries match nothing, so those steps would fail with
     `EPERM`. Once the user says it ran, re-run the same dry run: `upToDate` `true` means steps 2 to 4
     run as printed, with no further `!` line. If the user declines, or `upToDate` stays `false`,
     continue anyway: each printed line then starts `! ` and is the user's to run.
   - **`staleEntries` non-empty** (retired relative `node .claude/scripts/...` exclusions, which ran
     whatever file sat at that path): the `applyCommand` replaces them with absolute entries naming the
     installed plugin. Name each task worktree in `staleWorktrees` (`settingsPath`, `entries`): re-running
     the host worker's prepare step drops them, or the user deletes the lines by hand.
   - **`needBang` non-empty** (no protected plugin copy; `excludedWhy` says which folder): no exclusion
     is offered; tell the user the commands in `needBang` now run only as `!` lines they type.
   - **`writableUserEntries` non-empty:** an `excludedCommands` entry the user wrote runs a
     sandbox-writable file. Name each (`value`, `file`) and leave it: only the user changes it.
   - **`herdr.unparseableSettings` non-empty:** name the settings files that do not parse, and say
     `allowAllUnixSockets` was read as unset from them.
   - **`upToDate` and no opt-in chosen:** say nothing.

2. **Refresh the runtime scripts and the orchestrator skill body** by re-running the installer:

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --print install
   ```

   Run the printed text unchanged, alone in its call (step 1's `excludedCommands` entry matches only
   that text). A printed line starting `! ` is the user's to run. The installer is idempotent: it
   overwrites `.claude/scripts/`, re-syncs the orchestrator's managed regions (content outside them and
   the rendered `Maestro:HANDOFFS` table are kept), adds missing allow rules, sandbox folder entries and
   `.gitignore` lines, keeps the project's ignore mode without the flag, and stamps `runtimeVersion`.
   Every file, setting and summary field it writes:
   [`../maestro-install/references/installer-writes.md`](../maestro-install/references/installer-writes.md);
   read it when the user asks what changed, or a summary field is not explained here.

   **It refuses a downgrade.** When `maestro.json`'s `runtimeVersion` is newer than the plugin, it
   writes nothing, exits 1 and prints
   `{"ok":false,"refused":"downgrade","projectRuntimeVersion":…,"pluginVersion":…,"reason":…}`. Stop and
   tell the user why, quoting both versions: the fix is to update the plugin, not this project. Re-run
   with `--allow-downgrade` appended **only if the user explicitly asks** to roll the project back.

   **The secret scan** ([`../maestro-install/references/secret-scan.md`](../maestro-install/references/secret-scan.md)):
   when `secretScan.setting` is `null` and the session is interactive, ask its one question (recommended
   yes; it names `--no-verify`, merges and Docker-landing commits made with hooks off as not covered),
   then run the same printed text again with `--secret-scan on` or `--secret-scan off` appended. When
   the user asks to turn the scan on or off, run it with that flag. Non-interactive: never ask, add no flag.

   From its JSON summary, tell the user:
   - **Secret scan:** every line of `secretScan.lines` as printed; on first-scan findings, a real secret
     is replaced by its owner and a harmless one goes in the allowlist only with the user's agreement.
   - **Hook form**, one line: `hooksProtected: true` means the project's `.claude/scripts` hook
     registrations were removed (`hooksMigrated`) and each hook fires once, from the plugin; otherwise
     relay `hooksWhy`. List `oldFormWorktrees` when non-empty (they keep the old form until each is
     updated or removed). Running sessions and workers keep their hooks until `/reload-plugins` or a
     restart.
   - **`gitExcludeMigrated` is `"hand-made"`:** the hand-made exclude layout was replaced by the
     `maestro-only` block, and any of their lines the block does not hold was kept below it.
   - **`skillListsSeeded` not `null`:** which of `start_skills`, `end_skills`, `gates` (removed) it
     filled in, and that they are changed on the desktop app's `/maestro` page. With
     `landingSkillMigrated`, that `maestro:land-the-task` moved from `end_skills.maestro` to
     `landing_skill` and still runs once, after the end skills; a project that never listed it gets no
     landing skill and can pick one on `/maestro`.
   - **`orchestratorSkill.action`:** `synced` (regions refreshed; `.regions` lists which; mention if the
     steps changed), `unchanged`, `installed` (template written fresh), or `migrated` (the install
     predates the markers; the old file is at `.backup`, `.claude/skills/maestro/SKILL.md.bak`): **say so
     explicitly** and offer to re-apply custom prose from the `.bak` outside the managed regions before
     deleting it.

3. **Run the renderer**, after step 2 (a `migrated` sync leaves the handoff table at its placeholder).
   Run the text this prints, alone in its call (a line starting `! ` is the user's to run):

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --print render
   ```

   If it reports `maestro/SKILL.md not found`, the orchestrator was never installed: stop and ask the
   user to run `/maestro-install` (user-only; you can't invoke it).

4. **List forked agents that have fallen behind their template** (writes nothing):

   ```bash
   node .claude/scripts/maestro-agent-forks.cjs list
   ```

   If it names any, follow `references/forked-agents.md` to show the diff and apply the user's
   `update` / `keep` / `detach` decision (an `update` runs the printed `agent-forks-update` command).

   **Then list edited report copies whose default moved on** (writes nothing), after step 2's sync. The
   reconcile reads the machine-wide report store under `~/.claude`, which the sandbox hides, so it runs
   through its own exclusion. Print its command once:

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --print report-reconcile
   ```

   and run the printed text with ` list` appended, alone in its call. For each copy with
   `defaultAdvanced` `true`, follow `references/report-reconcile.md`: show what changed in the newest
   default, offer a rewrite of the newest default with the project's edits carried over, and apply every
   copy the user said yes to with one `apply --manifest` run. A no writes nothing. The offer
   covers only this project's `.claude/reports/` copies, never the machine-wide report defaults store
   (`~/.claude/maestro-report-defaults.sqlite`): a default edited in the desktop app's `/templates` is
   the user's own and is not touched.

5. **Check for skill references that no longer resolve** (an id whose plugin is uninstalled or not
   enabled here, or whose skill was deleted). Writes nothing, always exits 0:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro-stale-refs.cjs" .
   ```

   It prints `{"checked", "dangling": [{"id","reason","where"}], "suggestions": [...]}`, plus
   `"unconfirmed"` and `"unconfirmedNote"` when a settings file exists but cannot be read (a permission
   error; an unparseable file does not count; inside the Bash sandbox, `SANDBOX_RUNTIME=1`, a missing `~/.claude/settings.json` also counts, for every
   user-scope plugin in `~/.claude/plugins/installed_plugins.json`, since the sandbox hides it). Those
   plugin skills are not reported dangling. A plugin with no install record, or one a readable project
   settings file switches off, still is.
   - Relay `unconfirmedNote` as its own line ("cannot confirm, settings unreadable"), apart from the
     dangling list and not as a problem. When it ends with a `! node …` command, give the user that
     command verbatim (it names the protected copy when there is one): it settles the check outside
     the sandbox.
   - Show each `dangling` entry and each suggestion as written. Never edit `maestro.json` to remove a
     reference: removing one is the user's decision, in the Maestro app's workflow view.
   - A suggestion that `maestro.json` has no `start_skills` means the project was upgraded by copying
     files: tell the user to run `/maestro-install` (user-only) so the defaults are written.
   - Both empty: just "no dangling skill references".

6. **Check for herdr** (writes nothing), from step 1's `herdr` object (re-run the dry run if step 1 was
   skipped). At most one report line, never a question:
   - **`sandboxEnabled` is not `true`, or `herdr.declined` `true` with `herdr.present` `false`:** say
     nothing (step 1 reported the decline).
   - **`herdr.binary` non-null**, or **`herdr.present` `true`**: say nothing.
   - **`herdr.binary` null but `herdr.inUse` `true`:** *"herdr is running, but this project's sandbox
     can't see it. To let it, run `! <applyCommand with --herdr>`"* (` --herdr` appended when missing).
   - **No evidence** (`herdr.inUse` false, `herdr.binary` null): *"herdr is not installed (optional: it
     lets /maestro-manager start epic worker sessions); see
     [`../maestro-install/references/herdr.md`](../maestro-install/references/herdr.md), whose commands
     you run yourself with `!`."*

7. **Report the formatter step** from step 2's JSON summary, never as a question (why:
   [`../maestro-install/references/formatter-ignore.md`](../maestro-install/references/formatter-ignore.md)).
   - `formatterIgnore` lists added lines: which file got which lines (a project file to commit).
   - Nothing added, no failure: say nothing, or "formatter ignore already current".
   - **`formatterDetected` `true` but the ignore file could not be edited** (`formatterIgnoreFailed`
     non-empty, or `formatterIgnore` is `{}`): *"A formatter is configured but its ignore file could not
     be edited. Exclude `<formatterIgnorePaths>` from it, or a reformatted managed file gets a different
     hash and is reported stale-customized on every update."*
   - **`reportsSync.staleCustomized` or `handoffsSync.staleCustomized` non-empty and
     `formatterDetected` `true`:** once, *"Those files may differ only by formatting. With the paths
     above excluded from the formatter, restore the seed text for them and re-run the installer; they
     then stop reporting stale-customized."*

8. **Check how far each workflow has drifted from the seed**, after the steps above. Read-only (writes
   nothing, never re-renders, exits 0) and needs no allow-list entry; run exactly this, alone in its call:

   ```bash
   node .claude/scripts/maestro-workflow-drift.cjs .
   ```

   It prints `{"checked", "summary", "workflows": [{"name","verdict",...}], "report": [...], "apply"}`.
   A `verdict` is `identical`, `differs`, `missing-in-project` or `project-only` (the last two are
   information). What it compares: `references/workflow-drift.md`.
   - **No `differs`** (or `checked` `false`): one report line, `summary` as printed.
   - **Any `differs`:** put `report` in the report as written, ending with how to apply. Never apply a
     change or offer to overwrite: workflows change only through the Maestro app's workflow view or the
     `update-workflow` skill.
   - **An entry with `offers`** (a seeded route's steps without a condition edge between them): once per
     offer, say the route can be added through the `update-workflow` skill or the app, naming the two
     steps and the label as printed. Never add one yourself. The four routes:

     | Route | Label | Offered to a workflow with |
     | --- | --- | --- |
     | `scribe` → `test` | `test change needed that scribe cannot make` | a `scribe` and a `test` step |
     | `<builder>` → `test` | `PARTIAL: a test file or test run the <builder> could not write or make` | a builder on its success path, plus `test`, `reviewer` and `scribe` steps |
     | `scribe` → `<builder>` | `PARTIAL: a code change or published plugin doc the scribe may not make` | the same |
     | `<builder>` → `reviewer` | `a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review` | the same |

     Each builder gets its own three routes; the `scribe` → `<builder>` label then ends with the
     builder's name in parentheses. A workflow with any condition edge between the two steps is never
     offered the route. New installs' `default` and `tdd` carry all four (`Tests` the first); an
     existing project gets them only through this offer. Each route is bounded by its handoff details
     (resolved like any route: project file, global store, bundled seed): the scribe's two routes and
     `<builder>` → `test` are used once per task each, the re-review once per fix asked for.

9. **Report**: scripts refreshed, `orchestratorSkill.action`, the workflow → success-path rows now in
   the table, each forked agent's decision (or that none diverged), each report copy's answer (or that
   none was behind), step 5's dangling references, step
   6's herdr line, step 7's formatter lines, step 8's drift summary, and step 1's `! <applyCommand>` if
   still to run, with every printed `!` line from steps 2 to 4 the user still has to run.

## Notes

- Run each command exactly as written, one per call: sandbox exclude rules match the command text.
- A script given an absolute project folder (`--project <main>`, or the installer's and renderer's first
  argument) never reads the current folder, so a printed `!` line runs even from a shell whose folder
  was deleted.
- An `EPERM` on `.claude/skills/maestro/SKILL.md`, `.claude/settings.json` or `.claude/agents` is the
  sandbox: the step 1 entries are not in place yet. Don't retry; give the user a `!` run of the failed
  command, and point to
  [`../maestro-install/references/sandbox.md`](../maestro-install/references/sandbox.md) for the
  allow-list step 1 offers. Never edit sandbox settings yourself.
- `maestro.json` is the source of truth, read at runtime by the `SubagentStart` hook; only the handoff
  table needs re-rendering.
- If `/maestro` fails to start on a long-installed project, suspect stale orchestrator frontmatter,
  which an update never rewrites: see `references/frontmatter-trap.md`.
