---
name: installing-maestro
description: "How Maestro's runtime gets into and out of a project: installRuntime() and maestro-install.js writing one asset and hook manifest, staleness, plugin vs local hook copies, uninstall vs purge. Use when changing what an install writes, adding a runtime script or hook, or a re-install changes nothing."
metadata:
  type: concept-skill
  version: "3.53"
  last-update: a830b85aeefb21a46e2a766a6ad9008046f7468d
  cleaned-size: 11711
  cleaned-sub-size: 47883
---

# Installing Maestro

Getting Maestro's runtime into a project is a **deterministic node operation with no Claude session
involved**. What the installed files then do inside a session is `maestro-architecture`.

**Two implementations produce the same result; neither is the fallback for the other:**

|             | The app                                                  | The terminal                                 |
| ----------- | -------------------------------------------------------- | -------------------------------------------- |
| Entry point | `installRuntime()` in `apps/maestro/src/core/install.ts` | `plugins/maestro/scripts/maestro-install.js` |
| Reached by  | the `/maestro` route                                     | the `/maestro-install` skill                 |

The manifests are mirrored by hand: **if the two lists diverge, that is a bug in one of them**. A
third rendering, `maestro-install/SKILL.md` step 2, restates `detect.ts`'s classification rules in
prose with **no test at all**. What each test pins, and what only one path does:
[two implementations](sub-concepts/two-implementations.md).

## Why project-local copies exist

The plugin's `hooks.json` runs from `${CLAUDE_PLUGIN_ROOT}`, a **marketplace cache copy keyed by
`plugin.json`'s version**: an edit shipped without a version bump reaches nobody. Copying the scripts
into the project's `.claude/scripts/` makes "update this project's runtime" a file copy the app can do
and the user can see. When a change doesn't land, see `updating-maestro`.

## Hook delivery

When the installed maestro plugin is **protected** (no session-writable folder holds it), an install
registers **no** Maestro hook in the project and removes any it finds; the plugin's `hooks.json` is the
only copy. Otherwise the project's settings register the `.claude/scripts` copies, reported as
unprotected with a reason. Conditions, which plugin record applies, and `pnpm refresh:runtime`'s
stripping: [hook delivery](sub-concepts/hook-delivery.md). When both forms are live, the plugin's copy
stands down at runtime, except for the guards: [hook arbitration](sub-concepts/hook-arbitration.md).

## Rules the code enforces

1. **Project-local, never global.** Every path written is under `projectRoot` (or its repo's root
   `.gitignore` / exclude file). The app never writes `~/.claude`.
2. **Merge, never clobber.** Unknown keys, unrelated hooks and other matchers in `settings.json`
   survive. An unparseable file **aborts the install**; never replace it with `{}`.
3. **Idempotent.** A second run adds no hook entry and rewrites no identical file. The presence test
   keys on the script's **basename inside the command string**, so a re-quoted path gets no duplicate.
4. **Everything that can refuse is checked before the first byte is written.** Past that point every
   step is a copy or an append that re-running completes.
5. **An existing `maestro.json` is the user's authored graph**: never overwritten by install,
   re-install or refresh; seeded only when absent. One that is not parseable or not `version: 3` is
   **refused** (`096`), not treated as absent: never "fix" that by falling back to the seed. Both paths
   use `maestroConfigRefusal(raw)` (`config-usable.ts`, pure, bundled in `maestro-seed`), the single
   definition of "unusable" and of the wording. The only edits to an existing one are the listed
   repairs (see the manifest) and the `runtimeVersion` stamp.

## Files

In `apps/maestro/src/core/` unless a path is given:

| File | What it owns |
| --- | --- |
| `install.ts` | `STATIC_ASSETS`, `HOOK_SCRIPTS`, `RETIRED_HOOK_SCRIPTS`, `GITIGNORE_ENTRIES`, the permission and sandbox entries, `installStatus`, `installRuntime`, `refreshStaleRuntime`. Re-exports `hook-registrations.ts` |
| `hook-registrations.ts` | The `HOOK_REGISTRATIONS` list and matcher constants. Edit the list here. **No imports**: the renderer's dev-stub install report reads it, and a node import breaks that bundle (`test/isolation.test.ts`) |
| `hook-delivery.ts` | `hookDelivery` (plugin or project form), `undeliveredHooks`, `removeMaestroHooks`, `registersMaestroHooks`, `linkedWorktrees`, `oldFormWorktrees`. Bundled in `maestro-skill-availability.cjs` |
| `hook-arbitration.ts` | Which copy of a hook runs, plus helpers install and uninstall share: `scriptNameIn`, `removeHooksWhere` |
| `protected-plugin.ts`, `installed-plugins.ts` | The protected copy, its version floor and pinned commands; `maestroInstallEntries`, the one parser of `installed_plugins.json` for maestro entries. The approval guard reads `~/.claude` only, on purpose; `protected-plugin.ts` follows `CLAUDE_CONFIG_DIR` |
| `uninstall.ts` | `uninstallPlan`, `purgeTargets`, `uninstallRuntime` |
| `secret-scan-hook.ts` | `432`: the `secret_scan` setting's git hook (`applySecretScan`, `secretScanStatus`, `secretScanNotice`, `removeSecretScan`), shared by both installers, both uninstallers, the Step 0 check and `scripts/secret-scan-verify.mjs`. Copies `maestro-secret-scan.mjs` from the protected copy only, into `<git common dir>/hooks`. Records the node path in the runner (`recordedNode`, never the app's binary). Bundled in `maestro-skill-availability.cjs`; user-facing text in `maestro-install/references/secret-scan.md` |
| `plugins/maestro/scripts/maestro-secret-scan.mjs`, `maestro-secret-scan-hook.cjs` | `432`: the scan, and the terminal CLI (`install`, `status`) that `just install-git-hooks` runs. Both are plugin-only: the scan reaches the hooks folder through `secret-scan-hook.ts`, never a project's `.claude/scripts/` |
| `seed.ts`, `detect.ts`, `config-usable.ts` | `defaultV3Config` and `seedMissingSkillLists`; agent detection; the config refusal |
| `handoff-sync.ts`, `report-sync.ts` | Materialise `.claude/handoffs/` and `.claude/reports/` through `decideSync` |
| `skill-regions.ts`, `render.ts` | Orchestrator managed regions and `description` sync; the HANDOFFS list |
| `skill-resolve.ts` | Skill id to `SKILL.md` path ([skill discovery](sub-concepts/skill-discovery.md)) |
| `plugins/maestro/scripts/maestro-install.js` | The terminal install. Exports its manifest **with no side effect** (work sits behind `require.main === module`) so the uninstaller can `require` it |
| `plugins/maestro/scripts/maestro-uninstall.js` | The terminal uninstall |
| `plugins/maestro/scripts/maestro-check-runtime.cjs` | `checkRuntime(projectDir)`, the readiness check the Step 0 hook requires |
| `plugins/maestro/scripts/maestro-sandbox-allow.cjs` | The sandbox allow-list; not part of the install ([sandbox](sub-concepts/sandbox-allow-list.md)) |
| `plugins/maestro/skills/maestro-{install,update,uninstall}/` | The published skills that drive the terminal path. `maestro-install/references/installer-writes.md` is the user-facing list of every file, field and JSON summary field |

Each copied script and hook is in [the manifest](sub-concepts/manifest.md).

**Plugin-only, never copied into a project:**

- `maestro-write-tasks.cjs` (`209`): `to-maestro-tasks` runs it from `${CLAUDE_PLUGIN_ROOT}`, so parity
  does not cover it. Its `./lib/maestro-tasks.cjs` is a copied asset.
- `plugins/maestro/.mcp.json` + `maestro-epic-channel.cjs` (`246`, the epic doorbell): registers the
  `epic` MCP server with one tool, `watch_epic`, and declares `claude/channel` (never permission-relay).
  It reads the inbox through `lib/maestro-epic.cjs` (`waitingInboxViews`, `newInboxViews`) and the
  channel flag from its parent `claude` command line. Like a plugin hook, an edit reaches a project only
  through a version bump; with no registration there is no copy to arbitrate.

Tests (`apps/maestro/test/`): `core/install.test.ts`, `core/uninstall.test.ts`,
`core/uninstall-plugin-script.test.ts`, `core/hook-arbitration.test.ts`,
`core/hook-registration-parity.test.ts`, `core/handoffs.test.ts`, `core/parity.test.ts`,
`core/install-unusable-config.test.ts` (both paths), `core/install-ignore-mode.test.ts`,
`core/install-formatter-ignore.test.ts`, `core/guard-once-321.test.ts`,
`renderer/install-report-card.test.ts`, `renderer/dev-stub-install-hooks.test.ts` (stub hook ids equal
`HOOK_REGISTRATIONS`).

## Things that bite

- **Hook scripts are renamed `.js` → `.cjs` on copy.** In a `"type": "module"` project node would parse
  their `require()` as ESM and **fail the hook on every tool call**. `HOOK_SCRIPTS` renames;
  `STATIC_ASSETS` does not.
- **A registration decides which copy of the hook runs.** Removing one hands that hook back to the
  plugin rather than turning it off. Read hook arbitration before changing `HOOK_REGISTRATIONS` or how
  `hasHook()` matches, and keep `hooks.json` and `HOOK_REGISTRATIONS` identical.
- **A lib a copied script `require`s must be in `STATIC_ASSETS`; forgetting one fails silently**, only
  for projects on their own copy (`035`). See the manifest.
- **Changing the asset or hook list makes every installed project stale exactly once**, because
  `shippedRuntimeId` digests the manifest. Expected, not a bug.
- **A script dropped from the manifest must be listed in `RETIRED_HOOK_SCRIPTS`**, or installed projects
  keep the `settings.json` entry and the file, firing at a script nothing refreshes. Install removes
  both (`hooksRemoved`, `retiredScriptsRemoved`); uninstall still recognises the name.
- **Do not add a permission allow rule** without the channel rules' argument (a skill's `allowed-tools`
  cannot cover a subagent's writes). What install writes to settings besides hooks is in the manifest.
- **Skills run the installer by the exact text `maestro-sandbox-allow.cjs . --print install` prints, on
  one line, unquoted** (`127`). `excludedCommands` matches literal command text, so quotes or a `\` line
  break run it sandboxed, failing with `EPERM` on `.claude/settings.json` / `.claude/skills/`.
- **Rendering is always a separate step.** `maestro-render-orchestrator.cjs` consumes `maestro.json` and
  writes into `maestro/SKILL.md`, so both must already exist. `/maestro-update` is those two steps.
- **The orchestrator's frontmatter `description` moves on install; `allowed-tools` does not (`278`).**
  `installOrchestratorSkill` moves a `description` that equals a text in
  `PRIOR_ORCHESTRATOR_DESCRIPTIONS` (`skill-regions.ts`). Changing the template's description means
  adding the old text there. See `updating-maestro`'s frontmatter trap.
- **No handoff file for a pair with a renamed fork at either end (`350`).** `isForkPair`
  (`handoff-sync.ts`, mirrored in `maestro-install.js`) leaves it out of the sync, because the hooks
  resolve it through its template's pair (`handoffCandidates`).
- **`refreshStaleRuntime` never installs fresh**: it fires on project _selection_, and would put Maestro
  into every repo the user opens. See [staleness](sub-concepts/staleness.md).
- **A discovered skill id is not necessarily one the Skill tool can invoke (`061`).** See skill
  discovery.
- **The secret-scan hook lives in the git hooks folder, not `.claude/`, and that folder is shared.** Every worktree and every Maestro project under one repository uses it, so uninstall removes it for the whole repository (`secretScanRemoved`). Only Maestro's own `pre-commit`, runner and scan copy go; a foreign `pre-commit` and the allowlist stay byte for byte.

## Relationships

- `[[agent-fork-sync]]` (in `apps/maestro/.claude/skills`) — what `maestro-agent-forks.cjs` and
  `lib/maestro-agent-sync.cjs` do, and the `decideSync` verdicts.
- `maestro-architecture` — what the installed files do inside a session.
- `updating-maestro` — why a change to a script or hook isn't reaching a project.
- `task-queue` — `.claude/maestro-tasks/` is user content; a purge **never deletes** it without a
  second opt-in.
- [`maestro-config-model`](../../../apps/maestro/.claude/skills/maestro-config-model/SKILL.md) — the
  config `defaultV3Config` seeds and the `runtimeVersion` field.

## Sub-concepts

- [The manifest](sub-concepts/manifest.md) — every file, hook, settings entry and ignore line an
  install writes, and why each is where it is.
- [Hook delivery](sub-concepts/hook-delivery.md) — plugin form or project form, and what stays
  unprotected.
- [Hook arbitration](sub-concepts/hook-arbitration.md) — which copy runs when both are live.
- [Two implementations](sub-concepts/two-implementations.md) — what only one path does, and what the
  tests pin.
- [Staleness and refresh](sub-concepts/staleness.md) — three answers to "is this project current".
- [Uninstall and purge](sub-concepts/uninstall-and-purge.md) — the two levels, and the deliberate
  asymmetry with install.
- [Sandbox allow-list](sub-concepts/sandbox-allow-list.md) — excluded commands, printed `!` lines, the
  version floor, and the three opt-ins.
- [Skill discovery and resolution](sub-concepts/skill-discovery.md) — which skill ids a seed finds, and
  why one can still get "Unknown skill".
