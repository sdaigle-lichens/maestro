---
name: installing-maestro
description: "How Maestro's runtime gets into and out of a project: installRuntime() and maestro-install.js writing one asset and hook manifest, staleness, plugin vs local hook copies, uninstall vs purge. Use when changing what an install writes, adding a runtime script or hook, or a re-install changes nothing."
metadata:
  type: concept-skill
  version: "3.51"
  last-update: 50649fc9ce64ef43edb0ebc6c34426e53fe7791a
---

# Installing Maestro

Getting Maestro's runtime half into a project is a **deterministic node operation with no Claude
session involved** — which is what separates it from `maestro-architecture`, the runtime that only
exists _inside_ a session. The two meet at the files this pipeline writes.

**Two implementations produce the same result, and a differential test holds them to it.** Neither
is the fallback for the other:

|             | The app                                                  | The terminal                                 |
| ----------- | -------------------------------------------------------- | -------------------------------------------- |
| Entry point | `installRuntime()` in `apps/maestro/src/core/install.ts` | `plugins/maestro/scripts/maestro-install.js` |
| Reached by  | the `/maestro` route                                     | the `/maestro-install` skill                 |
| For         | a machine with the desktop app                           | a machine without it                         |

The manifests are mirrored by hand in both files — **if the two lists diverge, that is a bug in one
of them**. A third rendering, `maestro-install/SKILL.md`'s step 2 (step 1 is now the committed-or-ignored question), restates `detect.ts`'s
classification rules in prose and has **no test at all** (`053`). See the two-implementations
sub-concept for what each test pins and what nothing pins.

## Why the install is project-local

The plugin's `hooks.json` registers the session hooks from `${CLAUDE_PLUGIN_ROOT}`, which resolves
into the **marketplace cache — a copy keyed by `plugin.json`'s version**. Any edit to `hooks/` or
`scripts/` shipped without a version bump is invisible to every installed project. Registering the
same hooks in the _project's_ own `.claude/settings.json`, pointing at
`$CLAUDE_PROJECT_DIR/.claude/scripts/`, makes "update this project's runtime" a file copy the app
can do and the user can see. That is the whole reason the copies exist. `updating-maestro` covers
the consequences when a change doesn't land.

**`290` makes this conditional.** When the protected plugin delivers the hooks (next section), the
project does not register them at all: the plugin's `hooks.json` is the only copy, and the project-local
copies are not written into settings. Without the plugin, the project form stays and is reported as
unprotected.

## Hook delivery (`290`, option A)

`hookDelivery(projectRoot)` (`core/hook-delivery.ts`) decides which form a project's hooks take. The plugin
form is used only when **all** of these hold; any failure gives the project form and a reason (`hooksWhy`):

| Condition | Fails when |
| --- | --- |
| The maestro plugin is installed for this project | no record in `installed_plugins.json` that applies to it (`protectedPluginCopy`, `installAppliesTo`, `356`) |
| The copy is protected: no session-writable folder holds it | it lies in or under a writable root |
| The copy is at or above the version floor (`319`) | recorded version older than `PINNED_COMMANDS_MIN_VERSION` (`0.16.118`); a missing version is not refused |
| The plugin is enabled for the project | `enabledPlugins` does not set `maestro` to `true` |
| Its `hooks/hooks.json` delivers every `HOOK_REGISTRATIONS` entry | an older plugin lacks one (all or nothing) |

- **Protected:** install and update register **no** Maestro hook in `settings.json` or `settings.local.json`,
  and remove any they find (`hooksMigrated`). Output: `hooksProtected: true`, `hooksDelivery: "plugin"`.
- **Not protected:** the `.claude/scripts` form stays. Output: `hooksProtected: false`, `hooksWhy` says why.
  The desktop app's install card says the hooks are unprotected.
- **Uninstall** removes both forms, whichever delivered them.
- **Task worktrees:** `oldFormWorktrees` lists linked worktrees whose own `settings.json` or
  `settings.local.json` still registers the project form. They keep the replaceable copies until updated
  or removed.

**Accepted cost and a trap (reviewer).** A clone without the plugin gets no Maestro hooks from the tracked
`settings.json` until it runs the install, and that install writes the project form back into the tracked
file. Hook changes in this repo reach its own sessions only after a plugin update: see `updating-maestro`.

**`pnpm refresh:runtime` strips them again (`353`).** `scripts/refresh-runtime.mjs` runs the install and then removes every Maestro hook registration from the tracked `settings.json` (the plugin's `removeMaestroHooks`, `stripMaestroHooks`). Only those go; the install's permission rules, retired-hook removal and plugin-hook migration stay, and the strip prints the ids it removed and the install's reason. One live cause makes the install write the project form: an installed plugin older than the branch lacks one hook (all or nothing, above). The strip stays for it; a plugin change to that rule is not made.

Fixed by `356`, no longer a cause: `recordedInstall` (`protected-plugin.ts`) used to keep the first non-scoped `installed_plugins.json` entry, so a project-scope entry for the main checkout listed first made `hookDelivery` refuse every task worktree ("project-scope install for <main>, not this project"). The rule now lives in `installAppliesTo`, shared with `hookDelivery`, and ranks records: (a) the record scoped to this project; (b) the main checkout's **project**-scope record when this folder is a verified linked worktree of it (the worktree's `gitdir` back-pointer; from Claude Code's worktrees docs, the user's choice; a main-checkout `local`-scope record does not count, not confirmed in the docs); (c) the first user-scope record; (d) none. A record scoped to another project never applies. A worktree therefore gets the plugin form and this repo's refresh has no hooks to strip for that reason. Plugin code is not changed by this repo's refresh.

Reproducing the live cause (or the `356` case) in a throwaway HOME: `/tmp/claude-<uid>` and the project's parent folder are always session-writable roots (`sessionWritableRoots`, `protected-plugin.ts`), so a fake plugin cache there is never protected unless the repo copy sits in a sibling folder and `process.getuid` is overridden. The `353` unit test stages its stale copy under the repo's `node_modules/.cache` for this reason.

**What stays unprotected (not Maestro's to fix):**

- a `settings.json` or `settings.local.json` that the session itself can write (a writable settings file can
  register any command, outside the sandbox);
- the project's own, non-Maestro hooks;
- the herdr opt-in, which is already a full sandbox escape (`--herdr`).

**The flip side used to be double registration**, and it is now arbitrated at runtime rather than
warned about — the plugin's copy of a hook stands down when the project registers that same hook
itself. `InstallStatus.pluginHooksActive` and the warnings it drove are gone; the app still never
writes `~/.claude`, it just no longer needs to ask the user to. See the hook-arbitration sub-concept.

## Three rules the code exists to enforce

1. **Project-local, never global.** Every path written is under `projectRoot`. An installer that
   registered hooks globally would silently change every other repo on the machine.
2. **Merge, never clobber.** `settings.json` is a file users hand-edit. Unknown keys, unrelated
   hooks and other matchers survive. An unparseable file **aborts the install** rather than being
   replaced with `{}` — which is what the legacy script did, losing the user's content.
3. **Idempotent.** A second run adds no hook entry and rewrites no identical file. The presence
   test keys on the script's **basename inside the command string**, not an exact match, so a user
   who re-quoted a path by hand doesn't get a duplicate that fires twice. `hasHook()` delegates to
   `settingsRegisterScript` in `hook-arbitration.ts` so this test and the runtime guard can never
   disagree about what "registered" means.

**Re-install repairs an old config once (`092`).** `seedMissingSkillLists` (`seed.ts`) parses
`maestro.json` raw (not `readConfig`), fills a missing `start_skills`/`end_skills` with the
fresh-install defaults, removes a leftover `gates` key, and rewrites the file only if something
changed. A list already present, even empty, is left alone. `InstallReport.skillListsSeeded`
(`{start_skills, end_skills, gatesRemoved}` or `null`) and the `maestro-install.js` JSON summary
carry it so the skill can tell the user what was seeded. `maestro-seed` is in `STATIC_ASSETS` since
`162` (it backs `maestro-workflow-drift.cjs`), so it needs its `.claude/scripts/lib` mirror.

**Landing skill migration (`192`).** The same repair moves a `maestro:land-the-task` listed in
`end_skills.maestro` into `landing_skill` (`seedMissingSkillLists`, `seed.ts`), so the landing skill runs
once, last. It is reported as `landingSkillMigrated` on the same `skillListsSeeded` report. When
`landing_skill` is already set, the listed copy is only dropped. A config that never listed it gets no
landing skill from this repair. `193` adds a second built-in landing skill, `maestro:land-the-task-with-pr`,
and a `pr_skill` setting (default `git:create-pr`) the `/maestro` route's skill-lists card edits; neither is
seeded or migrated by an install, and the `maestro-skill-availability` lib backing the PR plan is a
`STATIC_ASSET` (below).

**Terminal-only: `--ignore-mode committed|ignored|maestro-only`.** `maestro-only` writes a
`# Maestro begin (…)` / `# Maestro end` block to the same exclude file listing only Maestro's paths
(`MAESTRO_OWNED_PATHS` = `FORMATTER_IGNORE_PATHS` plus the rest, and each `agent-forks.json` key's
`agents/<name>.md`), anchored at the project's path below the git toplevel and rewritten whole on
every run; it shares `ignored`'s settings.local.json routing and skips the `.gitignore` block.
`excludeModeOf` decides a flagless run's mode; it reads the hand-made layout (marker, `/.claude/`,
`!/.claude/`) as `maestro-only`, and `rewriteExcludeForMaestroOnly` migrates it, keeping lines the
block does not hold (`gitExcludeMigrated`). Purge removes the block. `ignored` writes `.claude/` into the
clone-local `git rev-parse --git-path info/exclude` (first write of the run) instead of the
committed `.gitignore` `# Maestro` block. The app's `installRuntime()` has no ignore mode and always
writes the block. The exclude line is preceded by a `# Maestro (added by maestro-install)` marker;
`maestro-uninstall.js --purge` (only purge, since a plain uninstall keeps the `maestro.json` and
orchestrator skill the line hides) removes that marker+line pair, never a user's own `.claude/`
line. Uninstall never removes the `.gitignore` block. The block also holds `**/.claude/maestro-tasks/claims/`
(`066`) and `**/.claude/maestro-tasks/views/` (`172`), and `**/.claude/settings.local.json` (`197`); a re-install appends a missing line to an existing
block. See the manifest, two-implementations and uninstall-and-purge sub-concepts.

**Terminal-only: formatter ignore files.** `maestro-install.js` appends the managed `.claude/` paths to each `.prettierignore`, `.eslintignore` or `.biomeignore` that already exists, and never creates one, so a formatter does not rewrite managed files into a hash no seed matches. `installRuntime()` has no equivalent, and `test/core/install-formatter-ignore.test.ts` covers only the script. The paths, the JSON fields and the decisions are in `plugins/maestro/skills/maestro-install/references/formatter-ignore.md`.

**Terminal-only: `--checkout-seeds` (`171`).** Syncs `.claude/handoffs/` and `.claude/reports/` from
this plugin checkout's own bundled seeds and never opens the machine-wide `~/.claude/*.sqlite` stores
(the first-install tag and catalog reads are skipped too). `pnpm refresh:runtime` passes it, and strips the Maestro hook registrations after the install (`353`, below). The stores
are shared by every checkout on the machine, and opening one moves its rows to that build's seed, so a
store-reading refresh could copy another branch's body into a checkout. The app's `installRuntime()`
has no equivalent flag.

Ordering enforces a fourth: **everything that can refuse is checked before the first byte is
written**, so a rejected install leaves the project exactly as it was. Past that point every step
is a copy or an append that re-running completes.

**An unusable `maestro.json` is refused, never blanked or stamped over (`096`).** An existing file
that is not parseable JSON, or not `version: 3`, is the user's authored graph. Both paths call
`maestroConfigRefusal(raw)` from `apps/maestro/src/core/config-usable.ts` (pure, text in, verdict
out; reaches the plugin through the `maestro-seed` bundle) — the single definition of "unusable" and
of the wording. It returns `{kind: "unparseable" | "unsupported-version", file, problem, message}`
or `null`; a missing file is not its business.

| | App | Terminal |
| --- | --- | --- |
| Refusal | `installRuntime()` returns a report with `configRefusal` set (`InstallReport.configRefusal`, `null` otherwise); every other field is the empty/unchanged value | JSON `{ok:false, refused:"config", kind, file, problem, reason}`, exit 1 (a non-`ENOENT` read error gives `refused:"config"` with just `reason`) |
| Shown by | `install-report-card.tsx` renders an alert instead of "What changed on disk"; `maestro.tsx` and `install-context.tsx` skip the tags offer and the auto-refresh follow-ups when it is set | the `maestro-install` skill relays `reason` |

**Known edge:** an *unreadable* `maestro.json` (e.g. a directory at that path) makes the app's
`installRuntime()` **throw** from `readFileSync` rather than return a refusal, while the plugin
refuses cleanly. Both write nothing; only the shape differs.

## Files

| File                                                         | Lines | What it owns                                                                                  |
| ------------------------------------------------------------ | ----- | --------------------------------------------------------------------------------------------- |
| `apps/maestro/src/core/install.ts`                           | —     | The manifest (`STATIC_ASSETS`, `HOOK_SCRIPTS`, `RETIRED_HOOK_SCRIPTS`), `installStatus`, `installRuntime`, `refreshStaleRuntime`. It **re-exports** `HOOK_REGISTRATIONS`, the matcher constants and the `HookEvent`/`HookRegistration` types from `hook-registrations.ts`, so importers are unchanged. Permission-rule edits share `permissionList` / `removePermissionRules` (allow and deny); retired-hook removal is `removeHooksWhere`. |
| `apps/maestro/src/core/hook-delivery.ts`                     | —     | `290`: `hookDelivery` (plugin vs project form, `hooksWhy`), `undeliveredHooks`, `removeMaestroHooks`, `registersMaestroHooks`, `linkedWorktrees`, `oldFormWorktrees`. Bundled into `maestro-skill-availability.cjs`. |
| `apps/maestro/src/core/hook-registrations.ts`                | 114   | The `HOOK_REGISTRATIONS` list itself (and `SESSION_NAME_EXPANSION_MATCHER`, `CHANNEL_GUARD_MATCHER`, `APPROVAL_GUARD_MATCHER`). **Pure on purpose: no imports**, so the renderer's dev-stub install report reads the same ids a real install writes; `test/isolation.test.ts` holds the no-imports rule. Edit the list here, not in `install.ts`. |
| `apps/maestro/src/core/uninstall.ts`                         | —     | The mirror — `uninstallPlan`, `purgeTargets`, `uninstallRuntime`. Hook removal is `removeHooksWhere` over `scriptNameIn(command, HOOK_SCRIPT_NAMES)`; the tasks folder is named by `TASKS_SUBDIR` from `tasks.ts`. |
| `apps/maestro/src/core/hook-arbitration.ts`                  | —     | Which copy of a hook runs when both delivery paths are live. Owns `Settings`/`HookEntry`/`HookCommand`, `samePath`, `projectOwnsHook`, (`185`) the session-name hook's `pluginCopyStandsDown` and (`321`) the three guards' `managedCopyOwnsGuard` with `MANAGED_SETTINGS_PATH` (the worker image's managed-settings file; `worker-runtime.ts`'s `CONTAINER_MANAGED_SETTINGS` is this value). Also the helpers install and uninstall share: `scriptNameIn` (is this command one of our scripts: `.claude/scripts/` path **and** whole-basename match) and `removeHooksWhere` (strip matching hooks, pruning only entries and events WE emptied). `realPathOrResolved` is in `runtime-helpers.ts` since `213`. |
| `apps/maestro/src/core/approval-guard.ts`                    | —     | `194`: the approval guard's decision logic (`ApprovalGuardHit`: `key`, `recorder`, `record`, `command`) behind `maestro-approval-guard.js`. Not a manifest file. |
| `apps/maestro/src/core/shell-commands.ts`                    | —     | `194`: the Bash command matching the approval guard uses to spot a write to the approval records or key. Not a manifest file. |
| `apps/maestro/src/core/installed-plugins.ts` | — | `331`: `maestroInstallEntries`, the one parser of `installed_plugins.json` for maestro entries. The approval guard reads `~/.claude` only, on purpose; `protected-plugin.ts` follows `CLAUDE_CONFIG_DIR`. |
| `apps/maestro/src/core/skill-resolve.ts`                     | 91    | `walkProjectSkillIds`/`resolveProjectSkillPath`/`isRootSkillPath` (`061`) — see the skill-discovery sub-concept. |
| `plugins/maestro/scripts/maestro-install.js`                 | 1255  | The terminal implementation of the same manifest, including `syncProjectHandoffs()` and `syncProjectReports()` (`059`). Its `HOOK_REGISTRATIONS`/`STATIC_ASSETS`/`runtimeAssets` are `module.exports`ed with **no side effect** (`060`) — everything that touches a project sits behind `require.main === module` — so the uninstaller can `require` them instead of keeping a second manifest. |
| `plugins/maestro/scripts/maestro-uninstall.js`               | 351   | The terminal implementation of the same removal — `require`s its hook-script and asset lists from `maestro-install.js` (`060`). |
| `plugins/maestro/scripts/maestro-step0.js`                   | 174   | The orchestrator's Step 0 as a hook (`UserPromptExpansion` on `maestro`, `PreToolUse` on `Skill`). Runs the readiness check and the agent-fork check (the two rows below) and answers in the shape each event accepts; `install` exits 2 and blocks the invocation. `190`: the project checked is resolved from any folder inside it (`projectDirFor`), not assumed to be `cwd`. In a Docker worker the plugin copy stands down for the project copy that the managed settings register (`projectOwnsHook`, `/etc/claude-code/managed-settings.json`), so a fix here reaches containers only after the host's `pnpm refresh:runtime` (`392`). |
| `plugins/maestro/scripts/maestro-enable-task-routing.js`     | 102   | `047`'s addition, dual-registered the same way (`UserPromptExpansion` on `to-maestro-tasks`, `PreToolUse` on `Skill`, sharing that matcher's block with `maestro-step0.js`). Injects nothing — its only effect is flipping `maestro.json`'s `use_maestro_tasks` to `true` on the first `/to-maestro-tasks`. |
| `plugins/maestro/scripts/maestro-check-runtime.cjs`          | 281   | The readiness check itself — `checkRuntime(projectDir)`, which the hook `require`s. Its `require.main` CLI prints the same JSON, for a **person** debugging by hand; nothing in the orchestrator runs it. |
| `plugins/maestro/scripts/maestro-step1-gates.cjs`            | 109   | `032`'s addition, and the first asset invoked by the *harness* rather than by a hook or the model: Step 1 injects it with `!`-prefixed command injection. Prints one line naming the start skills to run (from `start_skills`; `--for to_maestro_tasks` selects the other list); **exits 0 and writes no stderr under every input**, because a non-zero exit aborts the invocation. |
| `plugins/maestro/scripts/maestro-end-skills.cjs`              | 50    | `089`'s addition — same harness-invoked, exit-0 contract, for Step 7: prints the `end_skills.maestro` list as one line. Requires `lib/maestro-skill-lists.cjs`, also a `STATIC_ASSET`. |
| `plugins/maestro/scripts/maestro-step4-gate.cjs`              | 80    | `046`'s addition — same harness-invoked, exit-0-unconditional contract, for Step 4: resolves `use_maestro_tasks` and prints a line naming `/to-maestro-tasks` when on, a neutral line when off. |
| `plugins/maestro/scripts/maestro-agent-forks.cjs`            | 127   | Step 0's *second* check (`031`) — `list`/`diff`/`update`/`keep`/`detach` over forked agents. `list` and `diff` write nothing. The hook calls `computeAgentSync` directly; this CLI is the user-facing half. |
| `plugins/maestro/scripts/maestro-resolve-skill-path.cjs`     | 40    | `061`'s addition — a `STATIC_ASSET`, not a hook. See the skill-discovery sub-concept. |
| `plugins/maestro/scripts/maestro-post-mortem-context.js`, `maestro-session-name.js` | 130, 89 | The other two dual-registered `HOOK_SCRIPTS` (post-mortem context, see `task-queue`; `113`'s deterministic session names, see `maestro-architecture`). Both are in `HOOK_REGISTRATIONS` and renamed `.cjs` on copy. The session-name plugin copy stands down through `pluginCopyStandsDown` (`185`), not `projectOwnsHook`. |
| `plugins/maestro/scripts/maestro-human-review-gate.js` | 244 | `130`'s `PreToolUse` hook, matcher `AskUserQuestion|SendMessage` since `132` (see `task-queue`, `maestro-architecture`); an install moves an entry still on the old `AskUserQuestion` matcher (`updateHookMatchers`). A `HOOK_SCRIPTS` entry renamed `.cjs` on copy and a `HOOK_REGISTRATIONS` entry, dual-registered with the plugin's `hooks.json`; like the other dual-registered hooks the plugin copy stands down (`projectOwnsHook`) when the project registers it. `177` adds a second registration of the same script on `PostToolUse` (`AskUserQuestion`), in `HOOK_REGISTRATIONS` and the plugin's `hooks.json`; `addMissingHooks` keys on event and script, so an install adds the PostToolUse entry beside the PreToolUse one. `190`: it resolves the project from any folder in a checkout or task worktree, and asks the user when it cannot tell whether a review stop applies. |
| `plugins/maestro/scripts/maestro-manager-question-gate.js` | — | `266`'s `PreToolUse` hook, matcher `AskUserQuestion`. A `HOOK_SCRIPTS` entry renamed `.cjs` on copy and a `HOOK_REGISTRATIONS` entry, dual-registered with the plugin's `hooks.json`. Its stand-down is the default (`projectOwnsHook`). Logic is `core/manager-question-gate.ts`. |
| `plugins/maestro/scripts/maestro-worker-question-gate.js` | — | `250`'s `PreToolUse` hook, matcher `AskUserQuestion`. A `HOOK_SCRIPTS` entry renamed `.cjs` on copy and a `HOOK_REGISTRATIONS` entry, dual-registered with the plugin's `hooks.json`. Its stand-down is the default (`projectOwnsHook`), not the guards' exemption. Logic is `core/worker-question-gate.ts`. |
| `plugins/maestro/scripts/maestro-handback-gate.js` | 109 | `275`'s `PreToolUse` hook, matcher `SubagentHandback\|SendMessage`: refuses a workflow subagent's unroutable hand-back, up to 3 refusals a run (`395`; see `maestro-architecture`'s hooks sub-concept). A `HOOK_SCRIPTS` entry renamed `.cjs` on copy and a `HOOK_REGISTRATIONS` entry, dual-registered with the plugin's `hooks.json`. Its stand-down is the default (`projectOwnsHook`); it fails open. Logic is `core/handback-gate.ts`, reached through the `maestro-session` lib. |
| `plugins/maestro/scripts/maestro-next-action.js` | — | `348`'s `UserPromptSubmit` hook (empty matcher, beside `maestro-session-name`): a subagent report arriving as a prompt is judged, its agent run settled once (session.json `settled_runs`, shared with the SubagentStop hook) and the orchestrator's next action printed as one line (see `maestro-architecture`). A `HOOK_SCRIPTS` entry renamed `.cjs` on copy and a `HOOK_REGISTRATIONS` entry, dual-registered with the plugin's `hooks.json`. Its stand-down is the default (`projectOwnsHook`); it fails open. Logic is `core/next-action.ts`, `handback-judge.ts` and `plan.ts`, reached through the `maestro-session` lib. |
| `plugins/maestro/scripts/maestro-approval-guard.js` | — | `194`'s `PreToolUse` hook, matcher `Write\|Edit\|MultiEdit\|NotebookEdit\|Bash\|Monitor\|REPL` (`APPROVAL_GUARD_MATCHER`, `REPL` since `187`). Denies a session any touch of the approval records and signing key, except the manager's own calls. A `HOOK_SCRIPTS` entry renamed `.cjs` on copy and a `HOOK_REGISTRATIONS` entry. Like the channel write guard its plugin copy never stands down on the host (`122`), so both copies run there; in a Docker worker it stands down only on `managedCopyOwnsGuard`'s positive proof (`321`). Its decision logic is `core/approval-guard.ts`. The sandbox allow-list also excludes the manager's `approve`, `approval-escalate` and `approval-check` commands (`maestro-sandbox-allow.cjs`). |
| `plugins/maestro/scripts/maestro-secret-guard.js` | — | `233`'s `PreToolUse` hook, matcher `Read\|Edit\|MultiEdit\|Write\|NotebookEdit\|Bash\|Monitor\|REPL` (`SECRET_GUARD_MATCHER`). Acts only when `MAESTRO_WORKER_RUNTIME=docker`; on the host it exits at once. A `HOOK_SCRIPTS` entry renamed `.cjs` on copy and a `HOOK_REGISTRATIONS` entry, dual-registered with the plugin's `hooks.json`. Like the channel write guard it never calls `projectOwnsHook`; its plugin copy stands down only on `managedCopyOwnsGuard`'s positive proof (`321`), else both copies run. |
| `plugins/maestro/scripts/maestro-agent-step-guard.js` | — | `351`'s `PreToolUse` hook, matcher `Agent\|Task` (`AGENT_STEP_GUARD_MATCHER`). Refuses dispatching a named workflow step whose generated agent file (`<base>--<step slug>`) this checkout lacks. A `HOOK_SCRIPTS` entry renamed `.cjs` on copy and a `HOOK_REGISTRATIONS` entry, dual-registered with the plugin's `hooks.json`. It calls no stand-down helper, so both copies run, also in a Docker worker. The decision is `agentStepDenial` in `lib/maestro-generated-agents.cjs`; with that lib missing it refuses only a plain `a--b` type that has no project or user agent file. |
| `plugins/maestro/scripts/lib/maestro-generated-agents.cjs` | — | Generated `STATIC_ASSET` (`351`, source `core/generated-agents.ts`), required by the step guard and by `maestro-render-orchestrator.cjs`, which writes, refreshes and prunes the named steps' agents before it renders HANDOFFS. A project copy without the lib skips that part. |
| `plugins/maestro/scripts/maestro-session-heartbeat.js` | 156 | `141`'s `SessionStart` hook: spawns a detached watcher that keeps the session's `heartbeat` fresh for claim liveness (see `task-queue`). A `HOOK_SCRIPTS` entry renamed `.cjs` on copy and a `HOOK_REGISTRATIONS` entry beside `maestro-session-name` on `SessionStart`; the plugin copy stands down (`projectOwnsHook`). Re-spawns itself as `process.execPath __filename`, so the `.cjs` copy works unchanged. |
| `plugins/maestro/scripts/maestro-epic.cjs`, `maestro-workflow-spec.cjs`, `maestro-resume-target.cjs` | — | Orchestrator- or skill-invoked `STATIC_ASSETS` (`084`, `063`, `039`), not hooks. |
| `plugins/maestro/scripts/maestro-write-tasks.cjs` | — | **Plugin path only** (`209`): not in `STATIC_ASSETS`, so no `.claude/scripts` copy and parity does not cover it. `to-maestro-tasks` runs it as `${CLAUDE_PLUGIN_ROOT}/scripts/…`. Its `./lib/maestro-tasks.cjs` is a copied asset. |
| `plugins/maestro/scripts/maestro-sandbox-allow.cjs` | 314 | Not part of the install: the sandbox allow-list the `maestro-install`/`maestro-update` skills dry-run (install step 5; update step 1, run before the installer since its versioned `excludedCommands` entry goes stale on a plugin update) and `maestro-uninstall` `--remove`s. Writes only `.claude/settings.local.json`, and only when the **user** runs the printed `applyCommand` — never the session. `--herdr` (`127`) is an explicit opt-in adding herdr's socket (`allowWrite`; `allowUnixSockets` unless `allowAllUnixSockets` is effectively `true`) and a herdr binary under `$HOME` (`allowRead`). The JSON's `herdr.present` is true when every herdr entry is already in settings (a hand-written `~/...` and the absolute `$HOME/...` count as one entry); `maestro-update` decides the opt-in question from `herdr.ask` (which folds `herdr.present` and the decline record in); `maestro-install` decides from `herdr.present` alone and does not read the decline record, so an install still asks after a No. Neither uses `upToDate`, which a plugin update makes false. `herdr.inUse` is true when any of `socketExists` (the socket is visible to the sandboxed script), `herdrEnv` (`HERDR_ENV=1`) or `settingsEntries` (`[{file,kind,value}]`, herdr entries already in settings) holds; the skills read it instead of `command -v herdr`, which fails under the sandbox because the binary is hidden unless `allowRead` lists it, so a failed `command -v` is never "not installed" — they print that herdr is running but the sandbox can't see it, with the `--herdr` apply command. `herdr.unparseableSettings` (`[{file,error}]`) lists settings files that exist but do not parse; `allowAllUnixSockets` reads as unset from them. Plain `--apply` leaves earlier herdr entries alone; plain `--remove` takes them too; `--remove --herdr` takes only them. A No is remembered in `.claude/maestro-sandbox/herdr-decline.json` (`--decline-herdr`; the directory's own `*` `.gitignore`, never a settings file), keyed by a fingerprint of the entries the opt-in would add: while it matches, the dry run's `herdr.ask` is `false` and `herdr.declined` is `true`; a record for a different set shows as `herdr.declineStale`; `--ask-herdr` ignores it for one run; `--apply --herdr` clears it. The installer and a purge-and-reinstall never touch that directory; deleting it is the reset. `--user-settings` (`309`) is a second, read-only opt-in: it adds `allowRead` entries for `settings.json` and `settings.local.json` under `~/.claude` and `CLAUDE_CONFIG_DIR`, so a sandboxed command can see them (an env block in them then becomes readable to every sandboxed command in the project, host workers included; the offer text says so). It follows the herdr pattern: plain `--apply` never adds it, plain `--remove` takes it out, `--remove --user-settings` takes only it, and a No is recorded in `.claude/maestro-sandbox/user-settings-decline.json` (`--decline-user-settings`, `--ask-user-settings` to ask again; `--apply --user-settings` clears it). The JSON gains `hiddenUserSettings` (files the sandbox hides; empty outside it; `null` when the rule could not run) and a `userSettings` block (`optIn`, `files`, `hidden`, `ask`, `declined`, `offer`). While a hidden file could decide a setting, `sandboxEnabled`, `herdr.allowAllUnixSockets` and `herdr.ask` read `null` (unknown), never `false`. `--claude-launcher` (`369`) is a third, read-only opt-in: it adds `allowRead` for the `claude` launcher on PATH (its absolute path, never its folder) when that launcher sits under `$HOME`; outside `$HOME` it adds nothing. The manager's `ready` needs it to run `claude --version` for the Docker worker image check; without it the image state reads unknown. Like `--user-settings`: plain `--apply` never adds it, `--remove --claude-launcher` takes only it, and a No is recorded in `.claude/maestro-sandbox/claude-launcher-decline.json` (`--decline-claude-launcher`, `--ask-claude-launcher` to ask again). The JSON's `claudeLauncher` block (`optIn`, `launcher`, `hidden`, `underHome`, `target`, `targetReadable`, `present`, `ask`, `declined`) reports the file the launcher resolves to and whether it is readable; that target gets no entry. `319`: `--print uninstall` (`USER_RUN_IDS`) prints the uninstaller's `!` line from the protected copy; the dry run's `commandsProtected`/`commandsWhy` say whether the printed commands name it. |
| `plugins/maestro/hooks/hooks.json` | — | **One-for-one with `HOOK_REGISTRATIONS`.** `maestro-channel-write-guard.js` (`PreToolUse`, `Write\|Edit\|MultiEdit\|NotebookEdit\|REPL`, `REPL` since `187`) was plugin-only until `121`; it is now a `HOOK_SCRIPTS` entry and registered by the install too (`CHANNEL_GUARD_MATCHER`). Unlike the other dual-registered hooks its plugin copy does **not** stand down on the host (`122`; fail-closed confinement hook); in a Docker worker only on `managedCopyOwnsGuard`'s positive proof (`321`). |
| `plugins/maestro/.mcp.json`, `plugins/maestro/scripts/maestro-epic-channel.cjs` | — | `246`: the epic doorbell. `.mcp.json` registers the `epic` MCP server; it exposes one tool, `watch_epic`, and declares `claude/channel` (never permission-relay). Plugin-only: not in `HOOK_REGISTRATIONS` or `STATIC_ASSETS`, so no project copy and no stand-down. It reads the inbox through the plugin's `lib/maestro-epic.cjs` (`waitingInboxViews`, `newInboxViews`) and reads the channel flag from its parent `claude` command line. |
| `plugins/maestro/skills/maestro-{install,update,uninstall}/` | 574 | The published skills that drive the terminal path (201 + 249 + 124). |
| `plugins/maestro/skills/maestro-install/references/installer-writes.md` | 92 | The user-facing list of every file and field the terminal installer writes, and each JSON summary field. Linked from install step 6 and update step 2; the rationale stays in this skill. |

Supporting: `config-usable.ts` (`maestroConfigRefusal`, `096`; re-exported by
`plugin-entries/maestro-seed.ts`), `skill-regions.ts` (managed-region sync, and `278`'s `syncOrchestratorDescription` and `PRIOR_ORCHESTRATOR_DESCRIPTIONS`), `render.ts` (the
HANDOFFS list), `seed.ts` (`defaultV3Config`), `detect.ts`, `report-sync.ts`, and — since `033` — `handoff-sync.ts`
(`syncProjectHandoffs`, run right after `syncProjectReports`, and the **third** caller of
`decideSync`). Test: `test/core/install.test.ts`, `test/core/uninstall.test.ts`,
`test/core/hook-arbitration.test.ts`, `test/core/handoffs.test.ts`, `test/core/parity.test.ts`,
`test/core/install-unusable-config.test.ts` (both paths), `test/renderer/install-report-card.test.ts`,
`test/renderer/dev-stub-install-hooks.test.ts` (the stub's hook ids equal `HOOK_REGISTRATIONS`),
`test/core/managed-copy-owns-guard-321.test.ts` and `test/core/guard-once-321.test.ts` (`321`).

## Things that bite

- **The hook scripts are renamed `.js` → `.cjs` on copy**, and it is load-bearing: inside a project
  under `"type": "module"` node parses their `require()` as ESM and **fails the hook on every tool
  call**. Adding a script to `HOOK_SCRIPTS` gets the rename; adding one to `STATIC_ASSETS` does not.
  See the manifest sub-concept.
- **A registration decides which copy of the hook runs**, not just whether the project is installed.
  The plugin's copy stands down for exactly the hooks the project registers (the session-name hook
  also needs the project copy's file on disk, `185`), so removing a
  registration hands that hook back to the plugin rather than turning it off. Read the
  hook-arbitration sub-concept before changing `HOOK_REGISTRATIONS` (in `hook-registrations.ts`) or how `hasHook()` matches. A
  hook the plugin registers that is not in `HOOK_REGISTRATIONS` would have no project copy to
  arbitrate and always run from the plugin; none exists today — `maestro-channel-write-guard.js` was
  the last, closed by `121`. (It is also registered by the install, but with the approval and secret
  guards never stands down on the host — `122`; in a Docker worker only through `managedCopyOwnsGuard`,
  `321`, so any error makes a guard fire twice, never zero times.) Keep `hooks.json` and
  `HOOK_REGISTRATIONS` identical.
- **Do not add an import to `hook-registrations.ts`.** The renderer imports it (the dev-stub install
  report builds its hook ids from `HOOK_REGISTRATIONS`), and an import of node `fs` through it breaks
  the renderer bundle; `test/isolation.test.ts` fails first.
- **The install writes HOOKS into `settings.json` (not when the protected plugin delivers them, `290`), the channel allow rules, three deny rules, and sandbox allowed reads and writes for the workers cache and the worker-modules folder (`248`, `271`; in `settings.local.json`), and a read-only `allowRead` entry for the host launch-record folder (`327`, see the manifest sub-concept).** `032` kept its
  grant out of settings (the orchestrator template's `allowed-tools`). The allow exception is the channel
  pair (`197`): `Edit(/.claude/channels/**)` in `settings.json` and `Edit(//<main checkout>/.claude/channels/**)`
  in the gitignored `settings.local.json` (`addChannelAllowRules`, both installers, idempotent). The old `139`
  `Write(...)` rule never matched and is removed from both files. Installers also add `**/.claude/settings.local.json`
  to the `.gitignore` `# Maestro` block. The grant exists because a skill's `allowed-tools` cannot cover a subagent's
  writes. Do not add another allow rule without the same argument. `194` adds `APPROVAL_DENY_RULES` (`core/install.ts`)
  to `permissions.deny`: `Read` and `Edit` on `~/.config/maestro/keys/**`, and `Edit` on
  `~/.config/maestro/approvals/**`. Both installers merge them and both uninstallers remove them. See the manifest sub-concept. The rule stays unscoped
  even though lanes are per-scope since `144`: confining reviewer/refactor to their OWN
  `.claude/channels/<scope>/` is the channel write guard's job (it denies other scopes and the
  legacy root), not the allow rule's.
- **`--herdr` is a full sandbox escape, not a narrow exception.** Once herdr's socket is reachable, `herdr pane run` runs any command outside the sandbox, so every sandboxed command can escape. Opt in only if you accept that (`maestro-install/references/sandbox.md`, "The herdr opt-in").
- **Every sandbox exclusion runs the protected installed-plugin copy (`289`).** `protectedPluginCopy`
  (`protected-plugin.ts`) reads the installed-plugins record under `CLAUDE_CONFIG_DIR` (else `~/.claude`, `331`), and takes the record that applies (`installAppliesTo`, `356`: scoped to this project, then the main checkout's project-scope record for a verified worktree, then user-scope; never another project's), and refuses a copy that lies in or contains a session-writable root. The roots come from `sandboxWritableRoots`, the one list `protectedPluginCopy` and `sessionWritableRoots` share (`331`). The printed command is
  `maestro-sandbox-allow.cjs --print <id>` (or `maestro-task-status.cjs excluded <id>`), with the JSON fields
  `needBang`, `excludedWhy`, `staleEntries` and `staleWorktrees`. Only the Docker-worker merge stays
  excluded; the host merge, rebase and switch-back are printed with `!` (`HOST_ONLY_IDS`). The excluded ids are
  in `EXCLUDED_IDS`. `report-reconcile` (`344`) is one: its apply writes `.claude/reports/<id>.md` and `.claude/maestro.json` outside the sandbox, because the global report store under `~/.claude` is hidden from it. Update and uninstall migrate the retired relative entries (`RETIRED_EXCLUDED`,
  `OURS_ABSOLUTE`). The three gates read `maestro.json` only through `gateProjectConfig` (`gate-project.ts`), which
  returns `{ config }` or `{ refused }`: a confirmed worktree reads main's file at the same relative path, and anything unconfirmable is refused.
- **The protected copy's version floor (`319`).** `PINNED_COMMANDS_MIN_VERSION` (`protected-plugin.ts`, `0.16.118`)
  is the oldest plugin that runs every command pinned to it. An installed copy recorded below it counts as no
  protected copy (`protectedPluginCopy` returns the `why`), so the hooks are reported unprotected and the printed
  lines fall back to the no-copy form. Every new or changed pinned entry raises the floor (`updating-maestro`).
- **The printed `!` line names the protected copy, never the script's own folder (`319`).** Confirmed cause of
  the old repo-path `!` line: the plugin was installed from a `directory` marketplace pointing at this repo, so
  `${CLAUDE_PLUGIN_ROOT}` resolved to the sandbox-writable source folder. `protectedScriptOr(projectDir, script,
  fallback)` names the protected copy's file, and falls back to the script's own path only when there is no copy.
  `maestro-sandbox-allow.cjs`'s dry run gains `commandsProtected` and `commandsWhy` (why the fallback was used);
  `maestro-stale-refs.cjs` single-quotes its re-check line (`shellWord`).
- **`--print uninstall` (`319`).** `USER_RUN_IDS` (`['uninstall']`) is printed as a `!` line from the protected
  copy: `maestro-sandbox-allow.cjs . --print uninstall`. With no copy it is `! node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-uninstall.js <dir>`, the same form as install.
- **Skills never build a `!` line from `${CLAUDE_PLUGIN_ROOT}` (`319`).** The install, update and uninstall skills
  run the script's printer and hand its line over verbatim, appending only the trailing flags.
- **The skills must run `maestro-install.js` unquoted, on one line:**
  `node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-install.js . …` (`127`). The allow-list's
  `excludedCommands` entry (`node <plugin>/scripts/maestro-install.js *`) matches the literal command
  text, so the old quoted `"${CLAUDE_SKILL_DIR}/../../scripts/…"` form, or a `\` line break, runs
  sandboxed and fails with `EPERM` on `.claude/settings.json` / `.claude/skills/`.
- **A script dropped from the manifest must be listed in `RETIRED_HOOK_SCRIPTS`.** Removing it from
  `HOOK_REGISTRATIONS`/`runtimeAssets` only stops new installs getting it; an already-installed
  project keeps the `settings.json` entry and the file, firing at a script nothing refreshes. Install
  removes both (`hooksRemoved`, `retiredScriptsRemoved`) and uninstall still recognises the name.
  `bash-validation.sh` (the old secrets-file read guard) is the first entry. The matching is now
  uniform: install and uninstall both go through `scriptNameIn` + `removeHooksWhere`, so a retired
  script is matched by whole basename under `.claude/scripts/`, exactly like a live one.
- **No handoff file for a pair with a renamed fork at either end (`350`).** `isForkPair` (`handoff-sync.ts`) and its mirror in `maestro-install.js` leave such a pair out of the sync, because the hooks resolve it through its template's pair (`handoffCandidates`). Nothing is created or refreshed for that pair.
- **Handoff templates are no longer copied assets at all (`033`).** `handoffAssets()` is gone;
  `.claude/templates/handoffs/` is dead. What an install produces is
  `.claude/handoffs/<sender>/<receiver>.md` via `syncProjectHandoffs()` — a sync, not a blind copy,
  so a hand-edit is detected and preserved. Uninstall still sweeps the old directory purely to clear
  pre-`0.4.2` orphans. See the manifest sub-concept.
- **Rendering is a separate step from scaffolding**, always. The renderer _consumes_ `maestro.json`
  and writes into `maestro/SKILL.md`, so both must already exist — hence
  `maestro-render-orchestrator.cjs` runs afterwards, and `/maestro-update` is just those two steps
  standalone.
- **The seed is guarded on absence.** An existing `maestro.json` is the user's authored graph and is
  never overwritten — by install, re-install, or refresh. An existing but corrupt or non-v3 one is
  *refused* (`096`), not treated as absent: do not "fix" that by falling back to the seed.
- **A lib a copied script `require`s must be in `STATIC_ASSETS`, and forgetting one fails silently
  (`035`).** Every sqlite `require` sits inside a try/catch, so a missing lib is swallowed and the
  tier it backed stops existing — for projects on their own copy only, while the plugin's copy keeps
  answering from the marketplace cache. `install.test.ts` now scans for this. See the manifest
  sub-concept.
- **Changing the asset list makes every installed project stale exactly once.** `031` added two,
  `032` one, `033` **removed ~23**, `035` two, `046` one, and more since (`063`, `084`, `089`, `113`;
  the manifest was 37 files at `175`, 14 scripts + 11 libs + the cleanup + 11 hook scripts; `121` added the channel guard, `130` the review gate, `141` the heartbeat, `162` the drift script and seed lib, `175` the worker launcher script and lib, `193` the `maestro-skill-availability` lib that backs `maestro-task-status.cjs pr-plan`, `275` the hand-back gate, `340` the report reconcile script and lib, `348` the next-action hook, `373` the stop-instructions lib (`maestro-task-status.cjs stop`); count from `STATIC_ASSETS`) — `shippedRuntimeId` moved each time and
  every project reported stale on its next check and re-copied. Expected, and the only way a runtime
  file ever arrives or leaves, but worth saying out loud because "everything went stale after my
  change" reads like a bug. The digest is over the **manifest**, so this fires whether or not any
  *existing* file changed.
- **A plugin MCP server is delivered like a plugin hook (`246`).** `plugins/maestro/.mcp.json` starts `maestro-epic-channel.cjs` from `${CLAUDE_PLUGIN_ROOT}`, so an edit reaches a project only through a plugin version bump (`updating-maestro`). No install step writes it, and it has no `HOOK_REGISTRATIONS` entry, so there is no project copy to arbitrate with.
- **The orchestrator's frontmatter `description` moves on install; `allowed-tools` does not (`278`).** `installOrchestratorSkill` (both installers) moves a `description` that still equals a known earlier template text in `PRIOR_ORCHESTRATOR_DESCRIPTIONS` (`skill-regions.ts`). Changing the template's description means adding the old text to that list. See `updating-maestro`'s frontmatter trap.
- **`refreshStaleRuntime` never installs fresh**, because it fires on project _selection_ —
  auto-installing would put Maestro into every repo the user happens to open. See the staleness
  sub-concept for that and the other two answers to "is this project current".
- **A `--purge` used to freeze `.claude/reports/` and `.claude/handoffs/` forever, silently
  (`059`).** Purge deletes `maestro.json` and with it every tracking entry, but never those two
  directories, so their files looked `untracked` to `decideSync` and stayed `unchanged` on every
  reinstall after that. Fixed with a sixth verdict, `adopt`. See the uninstall-and-purge sub-concept.
- **A skill id an install discovers is not necessarily one the Skill tool can invoke (`061`)**, and
  before `056` a monorepo could be seeded with no skills at all and never know it. See the
  skill-discovery sub-concept.

## Relationships

- `[[agent-fork-sync]]` (in `apps/maestro/.claude/skills`) — what the two runtime assets
  `031` added to the manifest actually do, and why they are copied into the project rather
  than run from `${CLAUDE_PLUGIN_ROOT}`.
- `maestro-architecture` — what the installed files then _do_ inside a session. It links here for
  the pipeline rather than describing it.
- `updating-maestro` — the debugging companion: why a change to a script or hook isn't reaching a
  project. This skill is what an install writes; that one is why a copy is stale.
- `task-queue` — `.claude/maestro-tasks/` is user-authored content that a purge reports on and
  **never deletes** without its own second opt-in.
- [`maestro-config-model`](../../../apps/maestro/.claude/skills/maestro-config-model/SKILL.md) —
  `defaultV3Config` is what a first install seeds, and `runtimeVersion` is the field it stamps.

## Sub-concepts

- [The manifest](sub-concepts/manifest.md) — every file and hook an install writes, and why each is
  where it is.
- [Two implementations](sub-concepts/two-implementations.md) — what the app and the terminal path
  each do that the other doesn't, and what the differential and parity tests pin.
- [Staleness and refresh](sub-concepts/staleness.md) — three different answers to "is this project
  current", and which one runs where.
- [Uninstall and purge](sub-concepts/uninstall-and-purge.md) — the two levels, and why the
  asymmetry with install is deliberate.
- [Hook arbitration](sub-concepts/hook-arbitration.md) — which copy of a hook runs when both
  delivery paths are live, and the three decisions behind the rule.
- [Skill discovery and resolution](sub-concepts/skill-discovery.md) — which skill ids a fresh seed
  finds, and why a discovered id can still get "Unknown skill" from the Skill tool.
