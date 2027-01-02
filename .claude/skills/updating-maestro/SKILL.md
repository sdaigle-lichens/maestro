---
name: updating-maestro
description: "How a Maestro runtime change reaches a project: project-local hook copies stay stale until a re-install; plugin hooks update only when plugin.json's version changes. Use when a hook change isn't taking effect, a hook doesn't fire or fires twice, picking a version bump, or before shipping a plugin."
metadata:
  type: concept-skill
  version: "2.40"
  last-update: 90f2cae88cad69125c0b9f2f91f50d55090f69a4
  cleaned-size: 15642
  cleaned-sub-size: 11133
---

# Getting a Maestro runtime change to actually land

A project gets Maestro's hooks in one of **two** ways, with different staleness rules. First establish
which one you are looking at.

```
project-local (wins per hook)                 plugin-global (protected plugin, or no local install)
  <project>/.claude/settings.json                ~/.claude/plugins/cache/maestro/
    hooks → .claude/scripts/*.cjs                   maestro/<version>/hooks/hooks.json
                                                  scripts run from that cache dir
  written by: the desktop app's /install,        written by: installing the plugin
              or /maestro-install
  refreshed by: re-running either                refreshed by: a plugin.json VERSION bump
```

**Both being live is a precedence rule, not a bug.** The plugin's copy of a hook stands down when the
session's own project registers that hook and the project copy exists; the plugin covers any hook the
project did not register. Exceptions: `maestro-channel-write-guard.js`, `maestro-approval-guard.js`,
`maestro-secret-guard.js` and `maestro-agent-step-guard.js` always run in both copies, so a host session
with an old project-local copy double-fires them: a known, accepted limit. **A new guard script never
calls `projectOwnsHook`** (a guard must fail closed), and is added to `HOOK_SCRIPTS` in both installers
like any other hook. Full rule: `installing-maestro`'s hook-arbitration sub-concept.

The stand-down code itself lives in the plugin's copy (since `0.3.3`), so a fix to it needs path 2's
version bump.

## Path 1: project-local copies

`installRuntime()` (desktop app) and `maestro-install.js` (terminal) both **copy** scripts into
`<project>/.claude/scripts/`; in the project form they also register them in the project's settings. A
copy is a snapshot: a project picks up a newer runtime only when someone re-runs the install:

- desktop app → `/maestro` route → **Update** (the Runtime line on `/maestro` compares `installedRuntimeId` with
  `shippedRuntimeId`, both sha-256 over the runtime manifest: **content, never mtime**, because a
  `git clone` rewrites every mtime),
- terminal → `/maestro-update`, which re-copies the scripts, then re-renders the orchestrator. It copies
  from the **currently installed plugin**, so a stale plugin cache propagates: fix the cache first.

The same snapshot rule covers the sandbox entries both installers merge into the gitignored
`settings.local.json` (worker folders; since `327` the launch records, `allowRead` only): a project
installed before an entry existed lacks it until a re-install.

**The secret scan's git hook needs both paths (`432`).** With `secret_scan: true`, each install or update
copies the scan from the protected plugin copy (never the project or a checkout) into the shared git hooks
folder. So a scan edit reaches commits only after a version bump, a plugin update **and** a re-install. A
plugin older than the installed scan never replaces it.

**Neither path refreshes a project down (`087`).** A project stamped newer than the plugin or the app is
reported as the *plugin/app* being behind (`pluginBehind` at Step 0, `appBehind` in the app), and
`maestro-install.js` refuses with `refused:"downgrade"` unless re-run with `--allow-downgrade` on the
user's explicit request. In this repo the project is often ahead of the installed plugin cache, so
"update the plugin" is the usual fix. See `installing-maestro`'s staleness sub-concept.

**Copied scripts are `.cjs`, never `.js`.** The plugin's directory has no `package.json` declaring a
module type; a project's may say `"type": "module"`, and node then parses `require()` as ESM: the hook
fails on _every tool call_ with "require is not defined in ES module scope".

Which copied files fail loudly or silently when missing, and the tests that keep the two mirrored
manifests in step: [the copied set](sub-concepts/copied-asset-manifest.md).

## Path 2: the plugin's own hooks, and the version trap

The marketplace installs the plugin into a **per-version cache**,
`~/.claude/plugins/cache/maestro/maestro/<version>/`. `autoUpdate` compares the cached version with
`plugin.json` `version`: **if the string is unchanged, nothing is re-pulled, even for a
`directory`-source marketplace pointed straight at this repo.** So any edit to `hooks/`, `scripts/`,
`agents/`, `skills/` or `templates/` shipped without a bump is invisible to every project running the
plugin's hooks.

**Why it's easy to miss:** a stale cache **still resolves skills normally**, while hooks and scripts it
lacks **silently never fire**, with no error. Step 0 is the worst case: since `0.4.0` it exists only as a
hook, with no fallback in the orchestrator template, so a stale project gets no readiness check, no fork
check, and nothing saying so.

### The rule

**Any change under `plugins/<plugin>/` must bump that plugin's `plugin.json` `version`.**

1. Bump `plugins/<plugin>/.claude-plugin/plugin.json` `version`. `marketplace.json` reads it from there;
   nothing to update in it.
2. Commit **and push**: teammates get it only from the repo they pull.
3. Refresh locally: `/plugin` → update, then `/reload-plugins`; or clear the stale cache dir and restart
   Claude Code:
   ```bash
   rm -rf ~/.claude/plugins/cache/maestro/<plugin>/<old-version>
   ```

Verify the refresh landed:

```bash
P=~/.claude/plugins/cache/maestro/maestro/<new-version>
ls "$P/hooks/hooks.json" "$P/scripts/maestro-inject-agent-context.js"
```

Then `/hooks` should list **SubagentStart → maestro-inject-agent-context.js**.

### The version floor for pinned commands (`319`)

`PINNED_COMMANDS_MIN_VERSION` (`apps/maestro/src/core/protected-plugin.ts`) is the oldest installed
plugin that runs every command the protected copy is asked for. A copy recorded below it is no protected
copy, so every consumer takes the no-copy path; a missing version is not refused. **A change that adds or
changes a pinned entry** (a new id, a new flag or subcommand in its pinned shape, a new script) **raises
the floor** to the version that first ships it, in the same change.

### Which component to bump

**Nothing reads the magnitude**: autoUpdate checks for *inequality* only, so there is never a delivery
reason to inflate a bump. The component describes **the plugin's published surface**, what a consumer can
name and call:

| Bump | When |
| --- | --- |
| **major** | The surface **breaks**: a skill, agent or command removed or renamed; a hook event dropped; a config file's shape changed incompatibly. Someone's `/command` or `@agent` stops resolving, or their config stops loading. Not used yet: the plugin is still `0.x`. |
| **minor** | The surface **grows**: a new skill, agent, command, or a hook registered on a new event. |
| **patch** | Everything else: behaviour of existing scripts, bug fixes, prose edits inside a skill, bumps that only force a re-pull. |

A new file under `scripts/` is **not** a published surface; a new directory under `skills/` or `agents/`
is. A `feat:` commit is **not** automatically a minor.

**Open question: a plugin's `.mcp.json`.** It starts an MCP server, delivered by the version cache like
hooks, so the trap above applies. `246` (`0.16.19`) bumped it as a patch; the reviewer noted that a new
tool could make it a minor. Decide it in the ticket and record the reason next to the bump.

When a change feels like it might be a minor, read
[version bump precedent](sub-concepts/version-bump-examples.md): the argued cases and what settled them.

### The frontmatter trap

**`/maestro-update` re-syncs the orchestrator's managed regions and its frontmatter `description`, and
nothing else.** A template change to `allowed-tools`, or to anything else outside a `Maestro:*` region,
reaches new installs only, and a missing grant makes `/maestro` abort rather than degrade. A changed
`description` reaches an installed project only when its old text is in `PRIOR_ORCHESTRATOR_DESCRIPTIONS`
(`278`). Fixes and the general rule: [the frontmatter trap](sub-concepts/frontmatter-trap.md).

## Protected projects run hooks only from the plugin (`290`, option A)

When the protected maestro plugin delivers the hooks (`installing-maestro`, "Hook delivery"), a project's
`.claude/scripts` hook copies are not registered and run nothing. Consequences:

- A hook change reaches a project only through a version bump and a plugin update (`/plugin`, then
  `/reload-plugins`).
- **Accepted cost (manager q046): this repo's own sessions are covered too.** Testing a hook edit here, or
  running a hook new on a branch, needs a plugin update; `pnpm refresh:runtime` does not reach the hooks.
- `pnpm refresh:runtime` strips every Maestro hook registration from this repo's tracked `settings.json`
  after the install (`353`). Permission rules, retired-hook removal and plugin-hook migration still land.
- A project without the plugin keeps the `.claude/scripts` form, which `/maestro-update` refreshes, and
  the install reports it unprotected.

**The plugin-behind warning.** At session start, `maestro-session-heartbeat.js` (the plugin's `.js` copy
only) compares the running plugin's version with `maestro.json` `runtimeVersion`, and when the plugin is
older prints one message naming both. It never blocks. What it cannot fix:

- an edit without a version bump is not detected;
- running sessions and workers keep their old hooks until `/reload-plugins` or a restart;
- a Docker image keeps its build-time plugin version until it is rebuilt;
- a plugin older than this check cannot warn.

## Generated files that need a build, not just an edit

Every `scripts/lib/*.cjs` except `maestro-tasks.cjs` is **generated** from
`apps/maestro/src/core/plugin-entries/*.ts` by `pnpm --filter maestro build:plugin-libs`; a direct edit is
overwritten. After touching anything in that import graph, rebuild **and** read
`git diff plugins/maestro/scripts/lib/`: a stale lib can look correct (`032`: the terminal installer
seeded a config with no `gates` field, which read as "both gates off", and no test caught it). Details:
`plugin-libs-parity` (in `apps/maestro/.claude/skills`).

- **This repo's `.claude/scripts/` mirrors are a second place to go stale.** `pnpm refresh:runtime` does
  the whole refresh, in order: libs, mirrors, the orchestrator's STEPS, the settings merge, the hook strip
  (`353`), HANDOFFS. It is idempotent. Run it for your own worktree, `pnpm --dir <worktree> refresh:runtime`,
  before the review, and again only if a later fix changes plugin files or the merge turn conflicts in
  generated plugin files (a Docker worker: whenever plugin files or their sources changed on either side).
  A Docker worker runs it itself in its own worktree (`437`: settings skipped, and it asks for that line only when the run says `needs the host`); another session that cannot run it asks for exactly that line, run on the host with `!`:
  a worker whose questions go to its manager files it as a `question` to the manager; any other worker in
  an epic with a manager reports it to the manager first; with no epic or no reachable manager, the user.
  `maestro-render-orchestrator.cjs` alone does NOT refresh STEPS.
- It passes `--checkout-seeds` (`171`): `.claude/handoffs/` and `.claude/reports/` sync from this
  checkout's bundled seeds, never from the machine-wide `~/.claude/*.sqlite` stores that every checkout
  and worktree shares.
- **A new `plugin-entries` lib that a copied script `require`s** also needs its row in `STATIC_ASSETS` of
  both installers (`373`).
- **Not every plugin lib is a project file.** One absent from `STATIC_ASSETS` gets no copy and no parity
  check, so its absence from `.claude/scripts/lib/` is not staleness. A tracked mirror of a lib with no
  requirer is an orphan to delete, not to refresh.

## The maestro-manager SKILL.md size caps

`plugins/maestro/skills/maestro-manager/SKILL.md` is a core of at most 14,000 characters (`412`), so a
compaction, which keeps the first 5,000 tokens of each invoked skill, keeps it whole. Procedures live in
its `references/`. Never raise the limit or move a base commit without the user's agreement. The three
caps, the headroom command, the tests and where new text goes: `.claude/rules/maestro-manager-size-caps.md`.

## Diagnosing "my hook/script change isn't taking effect"

| Check | Command |
| --- | --- |
| Which path is this project on? | `cat <project>/.claude/settings.json`: Maestro hooks present ⇒ project-local; absent ⇒ plugin-global (`settings.local.json` can hold them too) |
| Project-local and stale? | the Runtime line on `/maestro` (Update available), or just re-run `/maestro-update` |
| What plugin version is installed? | `cat ~/.claude/plugins/installed_plugins.json` (`installPath`, `version`, `installedAt`) |
| Does the cached copy have the files? | `ls ~/.claude/plugins/cache/maestro/<plugin>/<version>/{hooks,scripts}`. Skills work but these are absent ⇒ stale cache, version never bumped |
| Is the cache older than the change? | compare `installedAt` / dir mtime with the commit that added the file |

| Symptom | Cause and fix |
| --- | --- |
| A hook change is not taking effect in a protected project (`290`) | Expected: bump the version, update the plugin, `/reload-plugins`. |
| Session start says the plugin is behind `runtimeVersion` (`290`) | Update the plugin, then `/reload-plugins`. |
| Everything logged twice | The cached plugin predates `0.3.3`, so it has no arbitration. Bump/re-pull. |
| Hook fires from **neither** copy, no error | A runtime older than `0.4.0` on a project behind a **symlinked** ancestor (`/tmp/p` vs `/private/tmp/p`): both copies stood down. Fixed by comparing real paths. Re-install (path 1) **and** re-pull (path 2). |
| An agent gets **no** output format, or the shipped handoff protocol instead of the customized one | The project's runtime predates `0.4.4`: `ls <project>/.claude/scripts/lib/` lacks `maestro-report-defaults.cjs` / `maestro-handoff-defaults.cjs`, so the global sqlite tier silently does not exist for its copy of the hook. Re-install (path 1). Shows only where the project's copy **wins** the arbitration. |
| `/maestro` aborts right after an update | The orchestrator's frontmatter lacks an `allowed-tools` grant. Delete `.claude/skills/maestro/SKILL.md` and re-install ([the frontmatter trap](sub-concepts/frontmatter-trap.md)). |
| The HANDOFFS region shows a table, or `maestro-check-runtime` reports it out of step with `maestro.json` | Rendered before `0.16.109`, which changed the table to a list. Run `/maestro-update` (accepted). |
| A printed `!` line fails with `unknown command`, or the install says the plugin is too old for the pinned commands (`319`) | The installed copy is below `PINNED_COMMANDS_MIN_VERSION`. Update the plugin, then `/reload-plugins`. |
| This repo's `.claude/settings.json` shows Maestro hook entries after `pnpm refresh:runtime` (`353`) | Re-run it and read its `removed N Maestro hook registrations` line; the `because` line names the install's reason (an older plugin; a record of another project no longer applies, `356`). |
| A running Docker worker can still move the default branch, or lacks `MAESTRO_WORKER_BRANCH` and the stamp check (`191`) | Mounts, guard hook and stamps are set when a container starts. Refresh first (`pnpm refresh:runtime` here, `/maestro-update` elsewhere), then relaunch with `--resume`. A worker launched before `292` has no `launch_dir` in its launch record and resumes in the old repo-root layout. |
| A sandboxed manager's `close-worker` leaves a merged Docker worker's pane open (`327`) | `settings.local.json` lacks the launch-records `allowRead` entry. Re-install (path 1), then restart the manager session: its sandbox is set at start. |
| `watch_epic` is not offered, or the epic channel server is missing after an update (`246`) | The cache lacks `.mcp.json` (beside `.claude-plugin/`) or `scripts/maestro-epic-channel.cjs`: not bumped or not refreshed (path 2). `Channel flag: OFF` is not a stale cache: that session was launched without the channel flag. |

## Related

- `agent-fork-sync` (in `apps/maestro/.claude/skills`): the other consumer of the version-string rule. A
  plugin edit shipped without a bump correctly reports *no update available* for a forked agent.
- `installing-maestro`: what an install writes into a project, including the config repairs that ride
  along with a re-install (`092`). The stale-refs report suggests `/maestro-install` when authored config
  lacks `start_skills`; `/maestro-update` relays that and tells the user to adjust the seeded lists on
  the app's `/maestro` page.
- `maestro-architecture`: what those hooks and scripts do at runtime.
