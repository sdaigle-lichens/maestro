---
name: updating-maestro
description: "How a Maestro runtime change reaches a project: project-local hook copies stay stale until a re-install; plugin hooks update only when plugin.json's version changes. Use when a hook change isn't taking effect, a hook doesn't fire or fires twice, picking a version bump, or before shipping a plugin."
metadata:
  type: concept-skill
  version: "2.38"
  last-update: 927c91a91a3aa562c77d39279ebe687408741923
---

# Getting a Maestro runtime change to actually land

There are **two** ways a project ends up with Maestro's hooks, they have different staleness
rules, and the first thing to establish is which one you are looking at.

```
project-local (wins per hook)                 plugin-global (fallback / no-install)
  <project>/.claude/settings.json                ~/.claude/plugins/cache/maestro/
    hooks → $CLAUDE_PROJECT_DIR/                    maestro/<version>/hooks/hooks.json
            .claude/scripts/*.cjs                 scripts run from that cache dir
  written by: the desktop app's /install,        written by: installing the plugin
              or /maestro-install
  refreshed by: re-running either                refreshed by: a plugin.json VERSION bump
```

**Both being live is no longer a bug — it is a precedence rule.** The plugin's copy of a hook
stands down when the project registers that same hook itself, arbitrated at runtime in
`apps/maestro/src/core/hook-arbitration.ts`. Plugin hook scripts that have a project twin
(`HOOK_SCRIPTS`) stand down through `projectOwnsHook`, including `maestro-session-cleanup.sh` (`321`,
`SessionEnd`), `maestro-worker-question-gate.js` (`250`), `maestro-manager-question-gate.js` (`266`),
`maestro-handback-gate.js` (`275`) and `maestro-next-action.js` (`348`, `UserPromptSubmit`), which fail
open by design. `maestro-session-name.js` calls
`pluginCopyStandsDown` (`185`), which also requires the project copy's file to exist, because its
session record can sit outside the payload's `cwd` checkout. The three guards,
`maestro-channel-write-guard.js` (`122`), `maestro-approval-guard.js` (`194`) and
`maestro-secret-guard.js` (`233`) never stand down, on the host or in a Docker worker (`406`): a guard
must fail closed, and a mounted settings file does not prove the managed copy runs. A host session with both an
old project-local copy and the plugin therefore still double-fires the three guards: a known, accepted limit.
`maestro-agent-step-guard.js` (`351`) calls neither helper and always runs in both copies. A new guard script
never calls `projectOwnsHook` and never stands down, and is added to `HOOK_SCRIPTS`
in both installers like any other hook. So the left column wins per hook, the
right column covers any hook the project did not register, and neither the app nor this repo touches
the user's global configuration to make that happen. `InstallStatus.pluginHooksActive` and its
warnings are gone.

**The guard reaches a machine only through path 2's version bump**, because it lives in the plugin's
copy of the scripts. It shipped in `plugin.json` `0.3.3`; a project still on an older cached version
keeps double-firing until it re-pulls. The fix for the version trap is itself subject to the version
trap.

## Path 1 — project-local copies

`installRuntime()` (desktop app) and `maestro-install.js` (terminal) both **copy** scripts into
`<project>/.claude/scripts/` and register them in the project's own `settings.json`. That is why
this path exists at all: `${CLAUDE_PLUGIN_ROOT}` resolves into the version-keyed cache below, so
runtime fixes shipped without a version bump never reached an installed project.

The trade is that a copy is a snapshot. A project picks up a newer runtime only when someone
re-runs the install:

- desktop app → `/maestro` route → **Update** (the badge is driven by
  `installedRuntimeId` vs `shippedRuntimeId`, both sha-256 over the runtime manifest — **content,
  never mtime**, because a `git clone` rewrites every mtime and an mtime comparison would report a
  fresh checkout as stale),
- terminal → `/maestro-update`, which re-copies the scripts and then re-renders the orchestrator.

The same snapshot rule covers the sandbox entries both installers merge into the gitignored
`settings.local.json` (the worker folders, read and write; since `327` the host launch records
`~/.config/maestro/launches` or `MAESTRO_LAUNCHES_DIR`, `allowRead` only, from
`launchesAllowReadEntries`): a project installed before a new entry lacks it until a re-install.

**Neither path refreshes a project down (`087`).** A project stamped newer than the plugin or the
app is reported as the *plugin/app* being behind (`pluginBehind` notice at Step 0, `appBehind` in
the app), and `maestro-install.js` refuses with `refused:"downgrade"` unless re-run with
`--allow-downgrade` on the user's explicit request. In this repo the project is often ahead of the
installed plugin cache, so "update the plugin" is the usual fix. See `installing-maestro`'s
staleness sub-concept.

**Copied scripts are `.cjs`, never `.js`.** The plugin can run them as `.js` because its directory
has no `package.json` declaring a module type; a project's does, and `"type": "module"` makes node
parse their `require()` as ESM — the hook then fails on _every tool call_ with "require is not
defined in ES module scope".

Which files ride this path, and what the recent changes did to that set (including the ~23 handoff
templates `033` removed, the two mirrored manifests, and how Step 0 now reaches a project):
[what recent changes did to the copied set](sub-concepts/copied-asset-manifest.md).

## Path 2 — the plugin's own hooks, and the version trap

The `maestro` marketplace installs the plugin into a **per-version cache** at
`~/.claude/plugins/cache/maestro/maestro/<version>/`. `autoUpdate` compares the cached
version against `plugin.json` `version` — **if the version string is unchanged, nothing is
re-pulled, even for a `directory`-source marketplace pointed straight at this repo.**

So every edit to `hooks/`, `scripts/`, `agents/`, `skills/` or `templates/` that ships **without a
version bump is invisible to every project running the plugin's hooks.**

### Why it's easy to miss

Skills and commands are copied into the same cache, so a stale cache **still resolves skills
normally** — `/maestro-install`, `/create-skill` all work. But a snapshot taken before `hooks/` and
`scripts/` existed has no `hooks/hooks.json` and no hook scripts at all, so `SubagentStart` (skill
injection + handoff routing), `PreToolUse`/`SubagentStop` logging, the `TaskCreate` validator, and
(since `0.4.0`) the `maestro-step0` readiness check **silently never fire** — no error, the files
just aren't there. **Step 0 is the worst of these**, because `0.4.0` deleted its prose from
`templates/maestro/SKILL.md` outright: there is no fallback left in the orchestrator, so a stale
project gets no readiness check, no fork check, and nothing telling it either was skipped.

This exact gap froze `lichens-ordonnancement-ui` at a May-2026 snapshot — the plugin had been edited
dozens of times, but `version` stayed `0.1.0`, so autoUpdate never re-pulled.

### The rule

**Any change under `plugins/<plugin>/` must bump that plugin's `plugin.json` `version`.** That is
the only signal autoUpdate watches.

1. Bump `plugins/<plugin>/.claude-plugin/plugin.json` `version`. The repo `marketplace.json` reads
   each plugin's version from its own `plugin.json` — nothing to update there.
2. Commit **and push** — the gate only helps teammates once the new version is in the repo they pull.
3. Refresh locally: `/plugin` → update, or clear the stale cache dir and restart Claude Code:
   ```bash
   rm -rf ~/.claude/plugins/cache/maestro/<plugin>/<old-version>
   ```

Verify the refresh landed:

```bash
P=~/.claude/plugins/cache/maestro/maestro/<new-version>
ls "$P/hooks/hooks.json"                          # exists
ls "$P/scripts/maestro-inject-agent-context.js"   # exists
```

Then `/hooks` should list **SubagentStart → maestro-inject-agent-context.js**.

### The version floor for pinned commands (`319`)

`PINNED_COMMANDS_MIN_VERSION` in `apps/maestro/src/core/protected-plugin.ts` (`0.16.118`) is the oldest installed
plugin that runs every command the protected copy is asked for. An installed copy recorded below it is no
protected copy, so every consumer takes the no-copy path. **A change that adds or changes a pinned entry**
(a new id, a new flag or subcommand in its pinned shape, a new script) **raises the floor** to the version that
first ships it, in the same change (`344` raised it to `0.16.118` for the `report-reconcile` entry). A missing version is not refused.

### Which component to bump

**Nothing reads the magnitude.** autoUpdate compares the cached version string against
`plugin.json`'s for *inequality* only, so `0.3.2 → 0.3.3` re-pulls exactly as `0.3.2 → 0.4.0` does.
There is never a delivery reason to inflate a bump. The component is free to be honest, and the
thing it should be honest about is **the plugin's published surface** — what a consumer of the
plugin can name and call:

| Bump | When | Because |
| --- | --- | --- |
| **major** | The published surface **breaks**: a skill, agent or command removed or renamed; a hook event dropped; a config file's shape changed incompatibly. | Someone's `/command` or `@agent` stops resolving, or their config stops loading. Not used yet — the plugin is still `0.x`. |
| **minor** | The published surface **grows**: a new skill, agent, command, or a hook registered on a new event. | There is something new to invoke that was not there before. |
| **patch** | Everything else: the behaviour of existing scripts, bug fixes, prose edits inside a skill, and bumps that exist only to force a re-pull. | The same surface, doing what it already claimed to do — only correctly, or better. |

A new file under `scripts/` is **not** a published surface; a new directory under `skills/` or
`agents/` is. A `feat:` commit is **not** automatically a minor.

**Open question: a plugin's `.mcp.json`.** It is not in the table. It starts an MCP server, which the version cache delivers exactly as it delivers hooks, so the trap above applies to it. `246` (`0.16.19`) bumped it as a patch; the reviewer noted that a new tool could make it a minor. This skill does not settle that: decide it in the ticket and record the reason next to the bump.

Every bump this repo has argued about, with the reasoning that settled it —
`0.3.3`, `0.3.5`, `0.4.0` (the first legitimate minor), `0.4.1`, `0.4.2`, `0.4.3`, `0.4.4`, `0.5.0`
(the textbook minor), `0.5.2`, `0.5.3`, `0.5.4` — is in
[version bump precedent](sub-concepts/version-bump-examples.md). Read it when a change feels like it
might be a minor.

`130` (`0.12.11 → 0.13.0`) is a recent worked example: a new hook script plus a `hooks.json` entry
(`PreToolUse`, matcher `AskUserQuestion`), shipped as a minor because the ticket named the new hook
registration as published surface. The event itself already existed, so a patch would also have been
defensible; nothing reads the magnitude. A project-local install only gets the gate after a
re-install (`maestro-install.js` / `/maestro-update`), since the project copy lives in
`.claude/scripts/`.

### The frontmatter trap

**`/maestro-update` re-syncs the orchestrator's managed regions and its frontmatter `description`, and nothing else in the frontmatter** — so a template change to the `allowed-tools` grant, or to any other frontmatter key outside a `Maestro:*` region, reaches new installs and nothing else. Since `032` that grant's absence makes `/maestro` abort rather than degrade. A changed `description` reaches an installed project only when its old text is in `PRIOR_ORCHESTRATOR_DESCRIPTIONS` (`278`). The two fixes and the general rule:
[the frontmatter trap](sub-concepts/frontmatter-trap.md).

## Protected projects run hooks only from the plugin (`290`, option A)

When the protected maestro plugin delivers the hooks (`installing-maestro`, "Hook delivery"), the installed
plugin copy is the **only** copy of Maestro's hooks. A project's `.claude/scripts` copies are then not
registered and run nothing. Consequences:

- A hook or script change reaches a project only through a `plugin.json` version bump and a plugin update
  (`/plugin`, then `/reload-plugins`). `pnpm refresh:runtime` does not reach the hooks.
- **Accepted cost (manager q046):** this repo's own sessions are covered too. Testing a hook edit here needs a
  plugin update, not just `pnpm refresh:runtime`.
- **This repo's own tracked `settings.json` (`353`).** `pnpm refresh:runtime` strips every Maestro hook registration from it after the install, so the file never carries them. Permission rules, retired-hook removal and plugin-hook migration still land. Accepted cost: a hook new on a branch does not run in this repo until the installed plugin is updated (`/plugin`, then `/reload-plugins`).
- A project without the plugin keeps the `.claude/scripts` form, which `/maestro-update` refreshes as before,
  and the install reports it unprotected.

### The plugin-behind warning (`290`)

At session start, `maestro-session-heartbeat.js` (the plugin's `.js` copy only) compares the running plugin's
`plugin.json` `version` with the project's `maestro.json` `runtimeVersion`. When the plugin is older it prints
one message that names both versions and says to update with `/plugin`, then `/reload-plugins`. Equal or newer
prints nothing. It warns only and never blocks.

Its limits, which the warning cannot fix:

- an edit without a version bump is not detected;
- running sessions and workers keep their old hooks until `/reload-plugins` or a restart;
- a Docker image keeps its build-time plugin version until it is rebuilt;
- a plugin older than this check cannot warn.

## Generated files that need a build, not just an edit

Every `scripts/lib/*.cjs` except `maestro-tasks.cjs` (`maestro-session`, `maestro-seed`,
`maestro-skill-regions`, `maestro-agent-sync`, `maestro-epic`, `maestro-stop-instructions` (`373`), and so
on — one per file under `apps/maestro/src/core/plugin-entries/`) is **generated** from that directory by
`pnpm --filter maestro build:plugin-libs`. Editing the
`.cjs` directly is overwritten on the next build; edit the TypeScript source and rebuild. They are
committed because a project installs them by file copy, so they must exist in the repo. A rebuilt
lib that is in `STATIC_ASSETS` must also be copied over this repo's own `.claude/scripts/lib/`
mirror — a second place a change can go stale. A new `plugin-entries` source whose lib a copied
script `require`s (`373`: `maestro-task-status.cjs stop <name>` needs `maestro-stop-instructions.cjs`)
also needs its row in `STATIC_ASSETS` of both installers. `pnpm refresh:runtime` does the whole refresh in
order (rebuild libs, `maestro-install.js . --checkout-seeds` for the mirrors, the rendered orchestrator's
STEPS and the settings hooks, then strips those Maestro hook registrations again (`353`, below), then the HANDOFFS render) and is idempotent. `--checkout-seeds` (`171`)
syncs `.claude/handoffs/` and `.claude/reports/` from this checkout's own bundled seeds and never opens
the machine-wide `~/.claude/*.sqlite` stores, which every checkout and worktree shares; `parity.test.ts` names it when anything
is stale, and a sandboxed agent hands the user `! pnpm refresh:runtime`. `maestro-render-orchestrator.cjs`
alone does NOT refresh STEPS (see `.claude/rules/plugin-publishing.md`).

**Not every plugin lib is a project file.** The plugin's own installer and stale-refs CLI `require`
`lib/maestro-seed.cjs` and `lib/maestro-skill-availability.cjs`. `maestro-seed.cjs` is not in
`STATIC_ASSETS`, so no project receives a copy and `refresh:runtime` never updates a repo mirror of it.
`maestro-skill-availability.cjs` is in `STATIC_ASSETS` of both `install.ts` and `maestro-install.js`
(`193`), so projects receive it and parity checks it. A difference from `.claude/scripts/lib/` for
`maestro-seed.cjs` is not staleness, and parity does not check it. A tracked mirror of a lib with no
requirer is an orphan to delete, not to refresh.

**`032` is the worked example of forgetting.** It changed `seed.ts` to emit a `gates` block, but
`seed.ts` is a `plugin-entries` source, so until `build:plugin-libs` was re-run the terminal
installer went on seeding a config with **no `gates` field** from the stale
`lib/maestro-seed.cjs` — which resolves to "both gates off" and therefore looked correct. No test
caught it; installing into a real fixture project did. Anything under `src/core/plugin-entries`'
import graph needs the rebuild **and** a `git diff plugins/maestro/scripts/lib/` afterwards.

## The maestro-manager SKILL.md size caps

`plugins/maestro/skills/maestro-manager/SKILL.md` is a core of at most 14,000 characters (`412`), so a compaction,
which keeps the first 5,000 tokens of each invoked skill (25,000 shared), keeps it whole and the manager needs no
reload. Every procedure lives in `references/`, read when the core's event table names it.
`maestro-manager-core-412.test.ts` checks the limit, the links, the event table and the section-name pointers;
`launch-failed-355.test.ts` and `containerized-merge-wording-189.test.ts` still cap characters and words against the
bases in `apps/maestro/test/core/maestro-manager-size-bases.json` (`381`, `390`). `.claude/rules/maestro-manager-size-caps.md`, which loads when a session or subagent reads
the skill or a reference, has a one-line command that prints the three headrooms before an edit and the command that
runs the tests after it. Too little headroom: move a procedure, edge case or host-only or Docker-only passage to the
matching reference with a row or pointer, keeping every rule (`374`). References never write `${CLAUDE_SKILL_DIR}`
(only SKILL.md gets it substituted); they write `<manager skill dir>`. The base commits and the 14,000 limit move
only with the user's agreement.

## Diagnosing "my hook/script change isn't taking effect"

| Check                                     | Command                                                                                               |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Which path is this project on?            | `cat <project>/.claude/settings.json` — Maestro hooks present ⇒ project-local; absent ⇒ plugin-global |
| Project-local and stale?                  | the `/maestro` route's badge, or just re-run `/maestro-update`                                        |
| What plugin version is installed?         | `cat ~/.claude/plugins/installed_plugins.json` (`installPath` + `version` + `installedAt`)            |
| Does the cached copy even have the files? | `ls ~/.claude/plugins/cache/maestro/<plugin>/<version>/{hooks,scripts}`                  |
| Is the cache older than the change?       | compare `installedAt` / dir mtime against the commit that added the file                              |
| Everything logged twice?                  | the cached plugin version predates `0.3.3` — it has no arbitration guard. Bump/re-pull (above)        |
| Hook fires from **neither** copy?         | a runtime older than `0.4.0` on a project reached through a **symlinked** ancestor. `projectOwnsHook` compared `path.resolve`d paths, so the project's own copy failed to recognise itself (`/tmp/p` vs `/private/tmp/p`), stood down, and the plugin's copy stood down too — no error, no output, nothing in the log. Fixed by `samePath` (realpath both sides). Subject to the same double version trap as `0.3.3`'s guard: re-install (path 1) **and** re-pull (path 2). |
| An agent gets **no** output format, or the shipped handoff protocol instead of the customized one | the project is on a runtime older than `0.4.4`, so its `.claude/scripts/lib/` has no `maestro-report-defaults.cjs` / `maestro-handoff-defaults.cjs` and the global sqlite tier silently does not exist for its copy of the hook. Confirm with `ls <project>/.claude/scripts/lib/`; fix by re-installing (path 1). Note this only shows up where the project's copy **wins** the arbitration — the plugin's copy resolves the tier fine |
| A running Docker worker can still move the default branch, or lacks `MAESTRO_WORKER_BRANCH` and the stamp check (`191`) | It was launched before the change. Its mounts, guard hook and stamps are set when a container starts, so a launcher change reaches only containers started after it. Refresh first (`pnpm refresh:runtime` in this repo, `/maestro-update` elsewhere), then relaunch the worker with `--resume`. A worker launched before `292` has no `launch_dir` in its launch record and resumes in the old repo-root layout. |
| A sandboxed manager's `close-worker` leaves a merged Docker worker's pane open (`327`) | The project's `settings.local.json` lacks the launch-records `allowRead` entry (installed before `327`). Re-install (path 1), then restart the manager session: its sandbox is set at start. |
| `watch_epic` is not offered to a manager session, or the epic channel server is missing after an update (`246`) | The plugin cache predates `plugins/maestro/.mcp.json` or `scripts/maestro-epic-channel.cjs`. Check `ls ~/.claude/plugins/cache/maestro/<plugin>/<version>/scripts/maestro-epic-channel.cjs` and the `.mcp.json` beside `.claude-plugin/`; a missing file means the version was not bumped or the cache was not refreshed (path 2). `Channel flag: OFF` is not a stale cache: that session was launched without the channel flag. |
| A printed `!` line fails with `unknown command`, or the install says the plugin is too old for the pinned commands (`319`) | The installed copy is below `PINNED_COMMANDS_MIN_VERSION`. Update with `/plugin`, then `/reload-plugins`; see "The version floor for pinned commands". |
| `.claude/settings.json` in this repo shows Maestro hook entries after `pnpm refresh:runtime` (`353`) | Refresh strips them after the install. Re-run it and read its `removed N Maestro hook registrations` line; the `because` line names the install's reason (an older plugin; a record of another project no longer applies, `356`). |
| A hook change is not taking effect in a protected project (`290`) | Expected under option A: the hooks come only from the plugin. Bump `plugin.json` `version`, update with `/plugin`, then `/reload-plugins`. `pnpm refresh:runtime` does not reach them. |
| Session start says the plugin is behind the project's `runtimeVersion` (`290`) | Update the plugin with `/plugin`, then `/reload-plugins`. The check warns only; see its limits above. |
| `/maestro` aborts instead of running, right after an update | the orchestrator's frontmatter is missing the `allowed-tools` grant Step 1's injected command needs — an update never rewrites `allowed-tools` (only the `description` moves, `278`). Delete `.claude/skills/maestro/SKILL.md` and re-install, or purge and reinstall (see [the frontmatter trap](sub-concepts/frontmatter-trap.md)) |
| The HANDOFFS region still shows the old table, or `maestro-check-runtime` reports it out of step with `maestro.json`, after the plugin reached 0.16.109 | The project was rendered before 0.16.109, which changed the region from a table to a list. Until `/maestro-update` re-renders it, it stays out of step (accepted). |

If skills work but `hooks/`/`scripts/` are absent from the cache → **stale cache, version was never
bumped.**

## Sub-concepts

- [Version bump precedent](sub-concepts/version-bump-examples.md) — every bump this repo has
  argued about and the reasoning that settled it, for when a change feels like a minor.
- [What recent changes did to the copied set](sub-concepts/copied-asset-manifest.md) — the path-1
  asset manifest: what each new copied file is for, the ~23 `033` removed, the two mirrored
  manifests and the tests that pin them.
- [The frontmatter trap](sub-concepts/frontmatter-trap.md) — why a template change outside a
  managed region is not deliverable by an update, and the two ways to force it through.

## Related

- `[[agent-fork-sync]]` (in `apps/maestro/.claude/skills`) — the other consumer of the
  version-string rule: a forked agent's staleness is a plugin `version` inequality, so a plugin
  edit shipped without a bump correctly reports *no update available*.
- `[[installing-maestro]]` — what an install actually writes into a project, and why the
  project-local copies exist at all. Its **hook arbitration** sub-concept is the full rule for which
  copy of a hook runs, and the three decisions behind it.
- `[[maestro-architecture]]` — what those hooks and scripts do at runtime once they are present.
- `/maestro-update` refreshes the project copies from the **currently installed plugin** — so if the
  plugin cache itself is stale, it faithfully propagates the stale copy. Fix the cache first.
- Config repair rides along with a re-install (`092`): a missing `start_skills`/`end_skills` is
  seeded once and `gates` removed. The stale-refs report suggests `/maestro-install` when authored
  config lacks `start_skills`; `/maestro-update` relays that suggestion and tells the user to adjust
  the seeded lists on the app's `/maestro` page.
