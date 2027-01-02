---
name: plugin-libs-parity
description: "How src/core reaches the plugin's hooks: build-plugin-libs.mjs bundles plugin-entries/*.ts into committed CJS in plugins/maestro/scripts/lib. Use when a src/core edit isn't reaching a hook, a bundle diff looks spurious, before changing an export, or before saying a subcommand doesn't exist."
metadata:
  type: concept-skill
  version: "3.113"
  last-update: 85c0aeeba06cc87d4cc60d21bef8672c0ce1ef01
  cleaned-size: 14224
  cleaned-sub-size: 38319
---

# Core ↔ plugin parity

The app and the plugin's standalone scripts share logic, but the scripts run under bare `node` with no
`node_modules`, sometimes from a copy in a project's `.claude/scripts/`, and nothing builds where they
run. So `plugins/maestro/scripts/lib/*.cjs` are **generated and committed** bundles of
`apps/maestro/src/core`:

```
src/core/*.ts  →  src/core/plugin-entries/<name>.ts  →  esbuild  →  plugins/maestro/scripts/lib/<name>.cjs
```

Regenerate with `pnpm --filter maestro build:plugin-libs` (`just plugin-libs`).

## A stale bundle fails quietly

If the build is not re-run, or produces wrong output, the committed `.cjs` files keep working with the
old behaviour. `parity.test.ts` rebuilds into a scratch dir and diffs every committed lib, but only when
the suite runs, and it can't see a fault the fresh and committed output share (a lost `"use strict"`, a
dropped entry).

After changing anything in `plugin-entries/` or in a `src/core` module one of them pulls in, re-run the
build and **read `git diff plugins/maestro/scripts/lib/`**; don't trust green tests.

**Which bundles carry a module:** esbuild stamps `// src/core/<module>.ts` above each one, so
`grep -l "^// src/core/<module>.ts" plugins/maestro/scripts/lib/*.cjs`. Transitive imports count, so an
edit often moves bundles whose entry never names the module:

- **`contracts.ts` needs the build too**, though no entry imports it directly: other modules import its
  value exports (`EDITABLE_AGENT_SOURCES` and friends).
- `config.ts` (`mergeSlice`) and `hook-arbitration.ts`, `worker-runtime.ts`, `protected-plugin.ts`,
  `landing-guards.ts`, `worktree.ts` each ride several bundles.
- The leaf modules `shell-names.ts`, `docker-worker.ts`, `git-spawn-wrappers.ts` and `write-tools.ts`
  import nothing and ride every bundle that carries a reader.

What staleness has cost:

- `053`: `maestro-seed` and six siblings kept the pre-`052` seed, so the terminal install seeded the old
  graph while the app seeded the new one. Every test was green.
- `066`: a new constant (`CLAIM_IDLE_CAP_MS`) was `undefined` in the committed bundle, so
  `now - mtime <= undefined` was `false` for every claim: the shipped feature was silently off.

## Before saying a subcommand or option does not exist

Subcommands, flags and usage text mostly live in the **hand-written** scripts
(`plugins/maestro/scripts/*.cjs` and `*.js`, such as `maestro-epic.cjs`, `maestro-task-status.cjs`),
which have no source under `src/core`. Before concluding that a subcommand, option or function does not
exist, or writing its name in a skill, template or message, search all three places:
`apps/maestro/src/core/` (with `plugin-entries/`), `plugins/maestro/scripts/` and the built
`plugins/maestro/scripts/lib/`. In `221` a search of the entries alone shipped a wrong name in the
manager skill.

## The export surface only grows

Each bundle's exports must stay a **superset** of what the scripts `require()`. Adding is safe; renaming
or removing breaks a script running from the marketplace cache or a copy in someone's project.
`parity.test.ts` asserts the original names are still there, not that the lists match.

- **An export with no callers is probably kept for this rule** (`SESSION_LOG_FILE`, an alias of
  `SESSION_LOG_NAME`). Check before deleting.
- **The rule does not catch a changed arity.** `064` moved `sessionLogPath` from `(claudeDir)` to
  `(claudeDir, sessionId)`: an old caller gets `null`, not a `TypeError`. `144` added a `scope` argument
  to every lane function. Before changing a signature, grep the name in `plugins/maestro/scripts/`.
- **Nor a changed answer** behind the same name and arity (`defaultBranch`, `lastHandoffLabel`,
  `checkChannelWrite`…). Only a rebuild carries it.

What a stale bundle does depends on how the script calls the export: with no guard it throws a
`TypeError`; inside a try/catch or behind `typeof … === "function"` it **silently** keeps the old
behaviour. The per-bundle files below record which.

**Launcher rule (`216`).** `maestro-worker-runtime.cjs` calls helpers as `rt.<name>`. Export a helper from
`plugin-entries/maestro-worker-runtime.ts` before the launcher uses it, or it fails only when a Docker
worker starts. `test/core/worker-launcher-lib-216.test.ts` checks every `rt.<name>` against the generated
lib; it does not check calls through the epic bundle or `skillLib.<name>`.

## The twenty-one generated entries

Each entry is a thin re-export naming what the scripts need, mapped 1:1 to a `.cjs`. The list is
hard-coded in `PLUGIN_LIB_ENTRIES` in `build-plugin-libs.mjs`: a new entry means editing that array as
well as creating the file. Everything an entry pulls in must run under bare `node`: built-ins stay
external, anything else is inlined. Reaching a module that touches Electron, the Agent SDK or a
third-party dependency makes the entry unbuildable, or worse, makes it fail at hook time.

| Bundle | Copied into projects | `node:sqlite` | Backs |
| --- | --- | --- | --- |
| `maestro-session` | yes | **never** | every hook, unconditionally |
| `maestro-epic` | yes | no | `maestro-epic.cjs`, the approval and question gates |
| `maestro-worker-runtime` | yes | no | the Docker worker launcher |
| `maestro-skill-availability` | yes | no | stale-reference check, sandbox-excluded commands, install, uninstall, the secret scan's git hook (`432`) |
| `maestro-agent-sync` | yes | **never** | `maestro-agent-forks.cjs`, `maestro-step0.js` |
| `maestro-skill-regions` | yes | no | installers, render script |
| `maestro-seed` | yes | no | install, `maestro-workflow-drift.cjs` |
| `maestro-skill-lists` | yes | no | Step 1 and end-skills scripts |
| `maestro-workflow-spec` | yes | no (incidental) | `maestro-workflow-spec.cjs` |
| `maestro-stop-instructions` | yes | no | `maestro-task-status.cjs stop` and `runtime` (text: `stop-instructions.ts`, `runtime-instructions.ts`) |
| `maestro-generated-agents` | yes | no | `maestro-agent-step-guard.js`, render script |
| `maestro-report-defaults` | yes | yes | report seeds |
| `maestro-report-reconcile` | yes | yes | `maestro-report-reconcile.cjs` |
| `maestro-handoff-defaults` | yes | yes | the global handoff tier |
| `maestro-skill-tags`, `maestro-project-tags`, `maestro-agent-project-tags`, `maestro-agent-types` | no | yes | install |
| `maestro-agent-fork` | no | yes | `maestro-agent-fork.cjs` |
| `maestro-rule-move` | no | no | `maestro-rules.cjs` |
| `maestro-team-meeting` | no | no | `maestro-team-meeting.cjs` |

**Copied** means listed in `install.ts`'s `STATIC_ASSETS` (and `maestro-install.js`'s twin list), so the
bundle also runs from `<project>/.claude/scripts/lib/`. Renaming an export there breaks two populations:
the cache re-pulls on a `plugin.json` version bump, the project copies move only on a re-install. See
`installing-maestro`'s manifest sub-concept for what must be on the list and why a missing lib fails
silently. A script run only as `${CLAUDE_PLUGIN_ROOT}/scripts/…` (`maestro-write-tasks.cjs`,
`maestro-epic-channel.cjs`) is deliberately not on it and has no mirror.

**`maestro-tasks.cjs` is not generated.** It is hand-maintained beside `src/core/tasks.ts`, so that a
close from the UI and one from the orchestrator agree on which tasks are ready. Editing `tasks.ts` alone
is not enough.

Per bundle: what each module exports, who calls it, and what a stale copy does. Read the one you are
changing:

- [`maestro-session`](sub-concepts/session-bundle.md)
- [`maestro-epic`](sub-concepts/epic-bundle.md), with the approval guard's own rules
- [`maestro-worker-runtime`](sub-concepts/worker-runtime-bundle.md)
- [`maestro-skill-availability` and the smaller bundles](sub-concepts/other-bundles.md)

**`secret-scan-hook.ts` (`432`)** rides `maestro-skill-availability`. `maestro-install.js`,
`maestro-uninstall.js` and `maestro-secret-scan-hook.cjs` call it with no guard, so a stale bundle throws;
`maestro-check-runtime.cjs` calls `secretScanNotice` in a try/catch, so there it only drops the notice.

## Keep `node:sqlite` out

Nothing fails when a bundle marked "never" or "no" gains it; the scripts just start throwing on a `node`
older than 22.5. After any addition:

```bash
grep -c "node:sqlite" plugins/maestro/scripts/lib/<name>.cjs   # → 0
```

- **`maestro-session`**: every hook requires it unconditionally. "It's `fs`/`path` only and every hook
  already loads it" is why each new surface lands here, and also how a sqlite import would slip in. The
  global handoff tier is therefore the **separate** `maestro-handoff-defaults`, which `readGlobalHandoff`
  (`global-handoff.ts`) requires inside a try/catch, so the seed still answers on an old `node`.
  **Trap:** `handoff-seeds.ts` imports **nothing**; one store import there puts every protocol body
  behind a `node` version check without failing a test.
- **`maestro-agent-sync`**: `agent-sync.ts` imports `agent-fork-record.ts`, never `agent-fork.ts`, which
  reaches three sqlite stores through `copyAgentAttributeRows` (why `031` split the file).
- **`maestro-agent-fork` does contain it**: its script requires it lazily and turns a failed load into a
  refusal. `maestro-session` and `maestro-agent-sync` must never import it.

## Keep `node:child_process` off the app's preview path

`claims.ts` and everything it imports sit in `claude-preview.ts`'s import graph.
`test/isolation.test.ts` (a reviewed allow-list of `src/core`/`src/main` files importing `child_process`)
and `test/core/claude.test.ts`'s "spawns nothing" walk fail when one of them spawns. When a hook needs a
process, spawn in the script under `plugins/maestro/scripts/` and keep a pure parser in core
(`parsePsLine`), or inject the runner as a port, as every git helper in the bundles does (and
`secret-scan-hook.ts`, through `ScanRunner`).

Allow-listed modules that bundles carry: `epic-boundary.ts` (read-only `git`), `approval-guard.ts`
(`spawnSync` of a real shell to expand a script word's glob or brace: argv only, no rc files, minimal env,
2 s timeout, at most 64 words) and `worker-delivery.ts` (`herdr pane run`) in `maestro-epic`;
`worktree-list.ts` (read-only `git worktree list`) in `maestro-skill-availability`; `rules.ts`
(`vibe-rules load`) in `maestro-rule-move`. Another spawn means a
reviewed allow-list edit.

## After rebuilding: refresh the mirrors, run the parity test

This repo is a Maestro project too, so its `.claude/scripts/**` are **tracked copies** of the plugin
files. `build:plugin-libs` does not write them, so a rebuild leaves them stale.

1. **`pnpm --dir <worktree> refresh:runtime`** (`scripts/refresh-runtime.mjs`), for your own worktree, once the plugin
   change is complete and before the review (again only if a later fix changes plugin files or the merge turn
   conflicts in generated plugin files): idempotent. It rebuilds the libs, runs
   `maestro-install.js .` (every `runtimeAssets()` mirror, the STEPS/PRINCIPLES regions of
   `.claude/skills/maestro/SKILL.md`, the `.claude/settings.json` hooks, and `.claude/handoffs/` and
   `.claude/reports/` with `--checkout-seeds`: from this checkout's seeds, never the shared `~/.claude`
   stores), then re-renders HANDOFFS. A Docker worker runs it itself (`437`): in a container the install gets
   `--skip-settings`, and the run exits 2 with the host line only when the tracked `.claude/settings.json`
   would change. A sandboxed host agent cannot write those paths: ask for exactly
   `! pnpm --dir <worktree> refresh:runtime`, not `cp` lines. Who to ask: a worker whose questions go to its manager files it as a `question` to the manager; any other worker in an epic with a manager reports it to the manager first; with no epic or no reachable manager, ask the user. In a sandboxed session the rebuild itself can
   fail with `operation not permitted` on `plugins/maestro/scripts/lib/`; that same line covers it.
2. `pnpm --filter maestro exec vitest run test/core/parity.test.ts`, before handing off. It covers every
   `.claude/scripts/` asset (hook scripts with their `.js` → `.cjs` rename included) and the STEPS region.

**`maestro-render-orchestrator.cjs` alone does NOT refresh STEPS.** It rewrites only the HANDOFFS table;
STEPS comes from the template via `maestro-install.js`.

**Decision (`082`): the mirrors stay tracked**, or a fresh clone has no working runtime for the repo's own
hooks. The cost is a merge conflict whenever two branches rebuild a lib. `maestro-task-status.cjs merge`
detects it and prints the resolution: resolve `src/core` first, rebuild, copy over the mirrors, run the
parity test, commit, merge again. Never hand-merge bundle text.

## Why the build is so specific

- **`absWorkingDir` is pinned to the app root.** The `// <path>` comments are relative to the working
  directory, so without the pin the same build launched from the repo root gives a spurious diff.
- **`@repo/claude-fs` is aliased to this checkout's `packages/` source.** A worktree's
  `node_modules/@repo/*` links into the main checkout, which stamped `// ../../../maestro/packages/...`
  and failed the freshness check. A new workspace import in a bundled module needs an alias too.
- **`tsconfig` is pinned to `tsconfig.node.json`.** esbuild otherwise walks up for one, and `strict` there
  is what emits `"use strict";`. A past move changed the file it found and the bundles silently came out
  non-strict.
- **Built-ins stay `external`.** Keeping `require("node:sqlite")` in the output lets a script's own
  try/catch degrade on an older `node`; an inlined shim would throw at a harder-to-catch point.

## Files

| File | Role |
| --- | --- |
| `apps/maestro/scripts/build-plugin-libs.mjs` | The generator and the entry list. |
| `apps/maestro/src/core/plugin-entries/*.ts` | The entry points: the exact export list of each bundle. |
| `plugins/maestro/scripts/lib/*.cjs` | Committed output, banner-marked `DO NOT EDIT` (except `maestro-tasks.cjs`). |
| `apps/maestro/test/core/parity.test.ts` | Differential test vs legacy CJS, bundle freshness, mirrors. See [parity tests](sub-concepts/parity-tests.md): the snapshot baseline, and the user-visible strings it freezes byte for byte. |
| `apps/maestro/test/helpers/mirror-parity.ts` | `staleMirrors` / `describeStale`, behind the mirror checks. |
| `apps/maestro/src/core/runtime-helpers.ts` | The one home for small shared helpers (`isProcessAlive`, `sleepSync`, `writeAtomic`, `realPathOrResolved`, `gitdirOf`, `taskStem`, `shellQuoteAlways`…). `fs`/`path` only, so every bundle can carry it; no module keeps its own copy. |

## Relationships

- [`agent-fork-sync`](../agent-fork-sync/SKILL.md) and [`agents-view`](../agents-view/SKILL.md): what
  `maestro-agent-sync` computes, and the app surface sharing its verdict.
- [`global-stores`](../global-stores/SKILL.md): the sqlite stores behind the bundles marked "yes", and the
  splits (`agent-fork-record.ts`, `handoff-seeds.ts`) that keep the others free of them.
- [`maestro-config-model`](../maestro-config-model/SKILL.md): what `maestro-session` and
  `maestro-skill-regions` read and rewrite.
- `maestro-architecture` and `updating-maestro` (repo root `.claude/skills`): the hooks that consume the
  bundles, and the _other_ staleness problem (delivery, not generation).
- `installing-maestro`'s **hook arbitration** sub-concept: `projectOwnsHook` ships in `maestro-session`,
  so an unbuilt `hook-arbitration.ts` edit leaves the hooks arbitrating with the old rule.
