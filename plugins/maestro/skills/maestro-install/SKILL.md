---
name: maestro-install
description: "Installs the Maestro orchestrator into this project from the terminal, with no desktop app required. Asks first whether Maestro is committed to the repo or kept ignored on this clone (.git/info/exclude). Detects the implementation agent(s) from the repo, scaffolds the maestro skill + runtime scripts + settings (hooks) + gitignore, seeds .claude/maestro.json, and renders the orchestrator's handoff table. Use when the user runs /maestro-install, or asks to set up / scaffold / install the Maestro subagents workflow for this project. To edit the workflow graph visually afterwards, open the project in the Maestro desktop app (apps/maestro)."
disable-model-invocation: true
---

# Maestro Install

One-time setup of Maestro for a project from a Claude session: scaffold the orchestrator, seed the config, render the handoff table. No desktop app, browser or Docker needed.

```
maestro-install:  committed or ignored? → analyze repo → confirm project tags → offer local skills → offer sandbox allow-list → scaffold + seed → render → offer herdr → report
                  (git check-ignore)     (impl agents)    (catalog + consent)     (best-fit + consent)  (maestro-sandbox-allow.cjs) (maestro-install.js)  (maestro-render-orchestrator.cjs)  (command -v herdr)
```

The desktop app (`apps/maestro`, `/install` route) does the same install without a session, and its `/workflows` canvas is where the graph is edited: this skill only seeds a starting graph. Use this skill when there is no desktop app, or the user wants to stay in the terminal.

## User's intention

$ARGUMENTS

## Workflow

1. **Ask whether Maestro is committed or ignored in this project.** Run:

   ```bash
   git check-ignore -q -- .claude/
   ```

   - **Exit 0** (`.claude` is already git-ignored): don't ask; the answer is `ignored`.
   - **Exit 128** (not a git repo): don't ask; the answer is `committed` (omit the flag).
   - **The exclude file (`git rev-parse --git-path info/exclude`) already holds a `# Maestro begin` line:** don't ask; the answer is `maestro-only`.
   - Otherwise ask **one `AskUserQuestion`**: *"Install Maestro committed (shared with everyone who clones this repo, the default), ignored (only on this clone; `.claude/` is added to `.git/info/exclude`, which is never committed), or with only Maestro's own files ignored (the project's own `.claude/` rules, skills, agents and `settings.json` stay committable; only Maestro's paths go in `.git/info/exclude`)?"* Options: `Committed (Recommended)`, `Ignored — keep Maestro out of the repo`, `Maestro's files only — the team commits its own .claude/`. A non-interactive install means `committed`.

   Record the answer as `ignoreMode` (`committed`, `ignored` or `maestro-only`) for step 6.

2. **Pick the implementation agent(s)** that build application code in the seeded workflows' happy path. Match `detect.ts`'s `detectImplAgents()` exactly, so this install and the desktop app reach the same chain. Read `package.json`, framework configs and the layout (`src/components`, `src/routes`, `server/`, `api/`, `requirements.txt`, `go.mod`, `Cargo.toml`, …):

   - **Infrastructure first, and exclusive.** Look for declarative infrastructure anywhere in the repo root or its packages/workspace members: a directory named `terraform`, `infrastructure`, `iac` or `infra`; any `*.tf` or `*.tfvars`; `Pulumi.yaml`/`Pulumi.yml`; `cdk.json`; `serverless.yml`/`.yaml`/`.json`/`.js`/`.cjs`/`.mjs`/`.ts`; `Chart.yaml`/`.yml`; `ansible.cfg`. **If any is present, the chain is `infra` alone**, however strong another signal is (an `express` or `react-dom` `package.json` beside a `main.tf` is usually the tool's own scripting). Name in your evidence the application signals you set aside, so the user sees what was overruled.
   - Otherwise classify:
     - **Backend** (APIs, services, DB access, no UI framework) → `backend`
     - **Frontend** (React/Vue/Svelte/Angular/Next/etc.) → `frontend`
     - **Mobile** (`expo` or `react-native` in `package.json` dependencies, an `app.json`/`app.config.{js,ts}` with an `expo` key, or an `App.tsx`/`app/` tree with no web bundler) → `mobile`
     - **Fullstack** (a web or mobile UI framework *and* server/API code) → `backend,frontend` or `backend,mobile` (the happy path becomes `@backend → @frontend` or `@backend → @mobile`)
     - **Other non-web** (CLI, library, data pipeline, …) → **ask the user** which agent(s) implement code. If none fits, suggest `/create-subagent`, then re-running `/maestro-install`.

   The result is a comma-separated `implAgents` list (e.g. `backend`, `backend,mobile`, `infra`). It only sets the starting graph.

3. **Confirm the project tags** (multi-select throughout: a project can carry several). They are the categories the desktop app's `/templates` → Project Tags tab edits. **Skip this step on a re-install** (`.claude/maestro.json` exists): an existing config's `project_tags` is the user's.

   - **Read the global catalog.** Never fail the install on it; an older `node` without `node:sqlite` yields `[]`:

     ```bash
     node -e "
       try {
         const { readAllProjectTags } = require('${CLAUDE_SKILL_DIR}/../../scripts/lib/maestro-project-tags.cjs');
         console.log(JSON.stringify(readAllProjectTags()));
       } catch { console.log('[]'); }
     "
     ```

   - **Split step 2's `implAgents` against the catalog** (never read the catalog to decide what the repo is): `detectedInCatalog` (the recommended answer, named in the question) and `detectedNotInCatalog` (a category the catalog has never held, e.g. a detection category newer than this machine's seed).

   - **Confirm with one `AskUserQuestion`**; the detected set and any add-offer go in the same question.
     - **Catalog ≤4 entries** → one **multiSelect** where what the user checks is exactly what is recorded (`AskUserQuestion` cannot pre-tick, so never word an option as "included unless removed"): *"Which tags should this project carry? Detection found `backend, frontend` — check those to keep them, and check any other that applies. A project can carry more than one."* List every catalog entry, described `(detected)` or `(not detected)`. An empty answer means no tags. For each `detectedNotInCatalog` category add the option `Add "<category>" to the catalog and tag this project with it` (described as detected but never in the catalog); declining leaves the catalog untouched.
     - **Catalog >4 entries** → coarse consent: `Use the detected tags (backend, frontend) as-is (Recommended)`, `Customize — add or remove tags`, `Skip — I'll tag it on /maestro afterward`. Mention any `detectedNotInCatalog` category in Customize's description. On Customize, ask for a plain-text, comma-separated **full list** of the tags to record ("e.g. `backend, frontend, data` — more than one is expected"): it replaces the detected set.
     - **Empty catalog** → skip the question (reading it self-seeds it, so this is theoretical).

   - **On an accepted add-offer**, add the category **before** step 6, so the installer's catalog intersection keeps it:

     ```bash
     node -e "
       try {
         const { addProjectTag } = require('${CLAUDE_SKILL_DIR}/../../scripts/lib/maestro-project-tags.cjs');
         addProjectTag('<category>');
       } catch { /* no node:sqlite — nothing recorded; the intersection then drops it, same as a decline */ }
     "
     ```

     A decline, or a non-interactive install, skips this call; the installer then drops the category.

   `confirmedTags` = exactly what the user checked (or, above 4 entries, the accepted detected set or the typed list), comma-separated. `maestro-install.js` intersects it with the live catalog again, so an invented name is dropped.

4. **Offer to attach the repo's local skills to the seeded agents.** **Skip this step on a re-install** (`.claude/maestro.json` exists): the config owns the skill assignments.

   - **Discover project skills across the whole tree**, as `maestro-install.js` does for `skills_available` (in a monorepo most live under `apps/<app>/.claude/skills/`):

     ```bash
     find . \
       \( -name node_modules -o -name .git -o -name dist -o -name out -o -name build \) -prune -o \
       -path "*/.claude/skills/*/SKILL.md" -print 2>/dev/null
     ```

     A skill's id is its directory name unless its frontmatter has `name:`. If one id appears in two directories the installer warns and keeps the first; mention it. Ignore user (`~/.claude`) and plugin skills. **Skills with no frontmatter are normal: keep them.** Take the description from `description:`, else the first heading or sentence. **Never pipe the listing through `grep` for `name:`/`description:`**: it drops every skill without frontmatter. List paths, then `Read` the ones you need.

   - **Drop skills already tagged.** The installer reads `~/.claude/maestro-skill-tags.sqlite` and wires a tagged skill to its matching agent(s) itself, whatever `--skill-map` says:

     ```bash
     node -e "
       try {
         const { readAllSkillTags } = require('${CLAUDE_SKILL_DIR}/../../scripts/lib/maestro-skill-tags.cjs');
         console.log(JSON.stringify(readAllSkillTags()));
       } catch { console.log('{}'); }
     "
     ```

     `{}` means every skill goes to best-fit. A skill is covered only if a tag matches a **seeded** agent (`seededAgentNames()`): the `implAgents` plus `test`/`reviewer`/`refactor`/`scribe` for an application chain, but plus only `reviewer`/`scribe` for the `infra`-only chain. So a `mobile` tag on a backend-only repo, or a `test`/`refactor` tag on an infra-only repo, routes nowhere.

   - **Best-fit map the rest** to the one seeded agent each most helps (e.g. `react`/`styling` → `frontend`, `react-testing-library` → `test`, `changelog` → `scribe`). Drop anything not clearly relevant.

   - **Confirm.** Print the mapping by agent with a short why per skill, including the already-tagged ones marked as needing no consent:

     ```
     @frontend ← react, styling, gantt-render, shift-logic, workorder-store
     @test     ← react-testing-library
     @backend  ← db-migrations (already tagged; nothing to confirm)
     ```

     Then ask **one `AskUserQuestion`** about the best-fit guesses, with coarse options (never one option per skill: it needs 2–4 options): `Attach all (Recommended)`, `Let me drop some`, `Skip — I'll assign on the canvas`. On "drop some", take a plain-text list of skill ids (or skill→agent pairs). If every skill was already tagged, or none of the rest is relevant, skip the question.

   - **Skill map** = `{ "<agent>": ["<skillId>", …] }` from the confirmed best-fit only (omit tagged skills and agents with none). They seed as **referenced**, never loaded.

5. **Offer the sandbox allow-list.** Claude Code's Bash sandbox always refuses writes to `.claude/settings*.json` and `.claude/skills/`, so steps 6–7, later `/maestro-update` and task worktrees fail there with `EPERM`. Run the dry run (writes nothing):

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs .
   ```

   It prints JSON with `sandboxEnabled`, `upToDate`, `entries` (each `kind`, `value`, `why`), `applyCommand`, `removeCommand`, `hiddenUserSettings`, a `userSettings` object and a `herdr` object. Its `excludedCommands` entries name the installed plugin's scripts by absolute path, pinned to this project, and exist only when no sandbox-writable folder holds that plugin; otherwise tell the user `excludedWhy` and the commands in `needBang`, which they then run with `!`.

   **Every `!` line comes from the script's output, never from `${CLAUDE_PLUGIN_ROOT}`.** The printed commands (`applyCommand`, `removeCommand`, `herdr.declineCommand`, the `userSettings` ones) name the protected installed copy when `commandsProtected` is `true`; `${CLAUDE_PLUGIN_ROOT}` can be a sandbox-writable source folder. When `commandsProtected` is `false`, tell the user `commandsWhy` in one line.

   The sandbox hides the herdr binary unless `allowRead` lists it, so a failed `command -v herdr` never means herdr is absent: read `herdr.inUse` (true on `HERDR_ENV=1`, an existing herdr socket, or a herdr entry already in settings) and `herdr.binary`. It also hides the user settings files (`~/.claude/settings.json`, `settings.local.json`, the same under `CLAUDE_CONFIG_DIR`): `hiddenUserSettings` lists them (empty outside the sandbox, `null` when unchecked), and while one is hidden `sandboxEnabled` and `herdr.allowAllUnixSockets` can read `null`, meaning unknown, never false.

   - **`sandboxEnabled` is `false`:** skip this step silently, herdr opt-in included.
   - **`sandboxEnabled` is `null` and `hiddenUserSettings` is non-empty:** the sandbox is on, its settings unknown; carry on.
   - **User-settings opt-in: ask only when `userSettings.ask` is `true`** and the session is interactive. Ask **one `AskUserQuestion`**: *"Let sandboxed commands read your Claude Code user settings files (`<userSettings.files>`)? <userSettings.offer>"*, keeping the offer's sentence that any `env` block in them becomes readable to every sandboxed command in this project, host workers included. Options: `No (Recommended)`, `Yes, let the sandbox read them`. No answer or a non-interactive install means No, recording nothing. On **No**, run `userSettings.declineCommand` (writes only `.claude/maestro-sandbox/user-settings-decline.json`). On **Yes**, re-run the dry run with `--user-settings` (plus `--herdr` if chosen below) and use that output. Without it, `/maestro-manager`'s host-worker prepare grants no advance-branch helper while a file is hidden, and says why.
   - **herdr opt-in, when `herdr.inUse` is `true` or `herdr.binary` is non-null**, interactive only. If `herdr.present` is `true` (every entry in place; a hand-written `~` form counts), don't ask, whatever `upToDate` says. Otherwise, when `herdr.binary` is null first say *"herdr is running, but this project's sandbox can't see it"*, then ask **one `AskUserQuestion`**: *"Also let /maestro-manager start worker sessions in herdr by itself? This is a sandbox escape: any sandboxed command can then run anything unsandboxed through `herdr pane run`. Without it the manager prints the `claude -n ...` commands for you to run."* Options: `No (Recommended)`, `Yes, add the herdr entries`. No answer, non-interactive, or no herdr evidence means No. On Yes, re-run the dry run with `--herdr` and use that output. Non-interactive with herdr in use but its binary hidden: still print the message with `applyCommand` plus `--herdr` for the user to run with `!`.
   - **Not `upToDate` (in the run you are using):** show each entry as `value` with its `why`, point to [`references/sandbox.md`](references/sandbox.md), and ask the user to run `! <applyCommand>` themselves, verbatim. **Never run `--apply` yourself**: a sandboxed command can never write a settings file, and what runs outside the sandbox is the user's choice. Continue with step 6 either way.
   - **`herdr.unparseableSettings` non-empty:** name the settings files that do not parse, and say `allowAllUnixSockets` was read as unset from them.
   - **`upToDate` and no opt-in chosen:** say nothing.

6. **Scaffold and seed.** Get the installer's exact command (the installed plugin and this project by absolute path; the `excludedCommands` entry matches only that text):

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --print install
   ```

   Run the printed text with the flags appended, on one line, unquoted, alone in its call, e.g.
   `<printed text> --impl-agents "backend,frontend" --project-tags "backend,frontend" --skill-map '{"frontend":["react"],"test":["react-testing-library"]}'`.
   A printed line starting `! ` is the user's: give it to them with the flags appended. An `EPERM` / "Operation not permitted" on `.claude/settings.json` or `.claude/skills/` is the sandbox: don't retry; give the user the printed text with the flags, prefixed with `!`, and continue from its JSON.

   Flags:
   - `--ignore-mode "<committed|ignored|maestro-only>"`: step 1's answer (`committed` may be omitted).
   - `--secret-scan on|off`: the answer to the secret scan question, asked before this step in an
     interactive session only (one `AskUserQuestion`, `Yes (Recommended)` / `No`, naming what the hook
     does not cover: `--no-verify`, merges, and commits a Docker worker's landing makes with hooks off).
     Wording and what each answer does: [`references/secret-scan.md`](references/secret-scan.md). Omit it
     when non-interactive or unanswered: nothing is then recorded or installed.
   - `--impl-agents`, `--project-tags`, `--skill-map`: used only by a **fresh** seed. Omit `--skill-map` when empty, `--project-tags` when step 3 recorded nothing, `--impl-agents` only if step 2 could not decide (the seed then uses `backend`). The installer adds the tags store's skill wiring to the map and intersects the tags with the live catalog itself.

   The installer is idempotent. It copies the runtime into `.claude/scripts/`, installs or re-syncs `.claude/skills/maestro/SKILL.md`, registers the hooks (or leaves them to the protected plugin), adds the channel allow rules and sandbox folder entries, writes the ignore mode, seeds `maestro.json` **only when absent** (six workflows for an application chain, three — no `test`/`refactor` — for exactly `infra`), fills missing `start_skills`/`end_skills` in an existing one, and stamps `runtimeVersion`. Every file and field it writes, and each JSON summary field: [`references/installer-writes.md`](references/installer-writes.md); read it when the user asks what changed, or a summary field is not explained here.

   **Refusals** (exit 1, nothing written):
   - `{"ok": false, "refused": "config", "reason": ...}`: `maestro.json` is not valid JSON or not version 3. Relay `reason` verbatim (the user fixes or moves the file) and stop; never retry or delete the file.
   - `{"ok": false, "refused": "ignore-mode", "reason": ...}`: `ignored` or `maestro-only` outside a git repo. Relay `reason`.
   - `{"ok": false, "refused": "secret-scan", "reason": ...}`: a `--secret-scan` value other than `on` or `off`. Fix the flag.

   **`orchestratorSkill.action`**: `installed` (copied whole), `synced` (managed regions refreshed; `.regions` lists which), `unchanged`, or `migrated` (the installed skill predated the region markers; backed up to `SKILL.md.bak`, path in `.backup`, and replaced). On `migrated`, **tell the user** and offer to re-apply any custom prose from the `.bak` outside the managed regions before deleting it.

   It does not render the handoff table: that is step 7.

7. **Render the orchestrator's handoff table**, after step 6 (on a fresh install step 6 creates the `maestro.json` the renderer reads). Run the text this prints, alone in its call (a line starting `! ` is the user's to run):

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --print render
   ```

   It rewrites the `Maestro:HANDOFFS` region of `.claude/skills/maestro/SKILL.md`. Report the workflow → success-path rows.

8. **Offer herdr, once.** herdr is optional: it lets `/maestro-manager` start an epic's worker sessions in herdr tabs. Use step 5's `herdr` object (if step 5 did not run, use `command -v herdr` and `HERDR_ENV`; a failed `command -v` alone never means "not installed").
   - **In use or found** (`herdr.inUse` or a non-null `herdr.binary`): don't ask (step 5 covered the sandbox opt-in). In step 9, mention it and that `herdr integration install claude` is in the guide. When the binary is hidden, say *"herdr is running, but this project's sandbox can't see it"* and point to step 5's `--herdr` apply command.
   - **No evidence, interactive:** ask **one `AskUserQuestion`**: *"Set up herdr, so /maestro-manager can start epic worker sessions for you? It is optional."* Options: `Show me how`, `Not now`. On `Show me how`, point to [`references/herdr.md`](references/herdr.md) and give its two commands for the user to run themselves with `!` (they change things outside the project; never run them): `! curl -fsSL https://herdr.dev/install.sh | sh` and `! herdr integration install claude`. Under the sandbox, add that once herdr is installed `/maestro-update` offers its sandbox opt-in (the guide's step 3). On `Not now`, say nothing more: `/maestro-update` prints one reminder line and never asks again.
   - **Non-interactive:** don't ask; mention the guide in one line in step 9.

9. **Confirm the install.** Summarise:
   - `orchestratorSkill.action` (including a `migrated` backup) and any retired hook removed (`hooksRemoved`);
   - hook protection, one line: `hooksProtected: true` means they run from the installed plugin (and, when `hooksMigrated` is non-empty, the old `.claude/scripts` registrations were removed); `false` means they run from `.claude/scripts/`, which a sandboxed session can replace, and `hooksWhy` is the reason to relay. List `oldFormWorktrees` when non-empty: those task worktrees keep the old form until each is updated or removed;
   - whether `maestro.json` was seeded (`seededConfig`) and with which chain, or left alone;
   - when `skillListsSeeded` is not `null`, **what it seeded** (`start_skills`, `end_skills`, removed `gates`) and that the lists are edited on the desktop app's `/maestro` page (so `/to-maestro-tasks` running `confidence-check` is no surprise); with `landingSkillMigrated`, that `maestro:land-the-task` moved from the end skills to `landing_skill` and still runs once, after them;
   - the recorded project tags, **the whole list** (e.g. "tagged as `backend, frontend`"), or that none were recorded (editable on `/maestro`);
   - step 7's success paths;
   - step 5's allow-list in one line: the `! <applyCommand>` still to run, or nothing when up to date or the sandbox is off;
   - the ignore mode (`ignoreMode`): for `ignored`, that `.claude/` is now in the clone-local `gitExcludePath` (`wroteGitExclude` says whether this run added it) under a `# Maestro (added by maestro-install)` marker, which lets `/maestro-uninstall --purge` remove exactly that line (a user's own `.claude/` line is never touched), and nothing went into the committed `.gitignore`; for `maestro-only`, when `gitExcludeMigrated` is `"hand-made"`, that the old hand-made exclude layout was replaced by the block and any of their lines it does not hold was kept;
   - the secret scan: every line of `secretScan.lines` as printed. When the first scan found something,
     say a real secret is replaced by its owner (revoked and reissued), and a harmless match goes in
     `.githooks/secret-scan-allowlist.json` only with the user's agreement
     ([`references/secret-scan.md`](references/secret-scan.md));
   - when `formatterIgnore` lists added lines, which ignore file got them (a project file to commit; see [`references/formatter-ignore.md`](references/formatter-ignore.md));
   - that they run the orchestrator with `/maestro`;
   - herdr from step 8, one line: found, or the guide [`references/herdr.md`](references/herdr.md) for later;
   - that the graph is edited in the **Maestro desktop app** (`/workflows` canvas, `/rules` for rule placement) or by hand-editing `maestro.json` then running `/maestro-update`, and that `/maestro-uninstall` removes Maestro.

   **Rules are not seeded.** `rules` starts empty; `maestro-apply-rules.js` places rule files and the app's `/rules` route authors the assignments. A terminal-only user can hand-write `rules` entries and run that script.

## Notes

- **The seed is deterministic node.** `maestro-install.js` seeds from `lib/maestro-seed.cjs` (`defaultV3Config`, the desktop app's own seeder). Never write the graph out yourself.
- **Skills reach subagents through the `SubagentStart` hook** (matcher `.*`, so custom agents too), which injects the active workflow's instance skills and `HANDOFF:` routes from this session's `maestro_sessions/<session_id>/session.json`. Instances are project-scoped and may appear in several workflows; two instances of one agent in a workflow are merged, so prefer one instance per agent type per workflow. An unplaced instance is harmless.
- Re-running `/maestro-install` is safe (idempotent; an existing `maestro.json` is never re-seeded). To pick up plugin updates, prefer `/maestro-update`.
- **This is not an editor.** It seeds a starting graph and edits nothing past it: adding a workflow, moving a node, promoting a skill to auto-loaded or assigning rules is the canvas, or a hand-edit plus `/maestro-update`.
