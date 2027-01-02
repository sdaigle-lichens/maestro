# Two implementations

`install.ts` and `maestro-install.js` are both **hand-maintained**, not generated (contrast
`plugin-libs-parity`, where the `.cjs` is built from TypeScript).

## What pins them together

- `install.test.ts` › `differential against the legacy installer`: the same files **byte for byte**, plus
  preserving a rendered HANDOFFS region on re-sync, and migrating a pre-managed-regions skill while keeping
  the old body beside it.
- `parity.test.ts` › `STATIC_ASSETS manifest parity`: parses the literal out of **both** sources and
  compares the `src` sets. It also holds this repo's tracked `.claude/scripts/` mirror to the plugin's copy
  (fix: `pnpm refresh:runtime`).
- `hook-registration-parity.test.ts`: every `hooks.json` script has a same-event, same-matcher
  `HOOK_REGISTRATIONS` twin in both files.

**Not pinned: the sync verdict switches.** `maestro-install.js`'s `syncProjectHandoffs()` and
`syncProjectReports()` `require` `decideSync` (and `handoffRoutes`) from the generated libs, but what each
does per verdict is a hand copy of `handoff-sync.ts` / `report-sync.ts`. Change a branch in both. Example: a
`no-template` verdict rewrites an entry that still has `syncedFrom` to `{ id }` (its global row was deleted,
so the version can never advance) and leaves the file alone, silently. `matchesKnownVersion` comes from
`priorReportSeeds` (`lib/maestro-report-defaults.cjs`) for reports and `PRIOR_HANDOFF_SEEDS`
(`lib/maestro-session.cjs`) for handoffs.

## Refusing an unusable `maestro.json`

| | App | Terminal |
| --- | --- | --- |
| Refusal | a report with `configRefusal` set (`{kind: "unparseable" \| "unsupported-version", file, problem, message}`, `null` otherwise); every other field empty/unchanged | JSON `{ok:false, refused:"config", kind, file, problem, reason}`, exit 1 (a non-`ENOENT` read error gives just `reason`) |
| Shown by | `install-report-card.tsx` renders an alert; `maestro.tsx` and `install-context.tsx` skip the tags offer and auto-refresh follow-ups | the skill relays `reason` |

**Known edge:** an *unreadable* `maestro.json` (e.g. a directory at that path) makes `installRuntime()`
**throw** from `readFileSync` instead of returning a refusal. Neither writes anything.

## What only the app does

- **Reports what changed on disk** (`InstallReport`: `scriptsWritten`, `hooksAdded`, `hooksRemoved`,
  `retiredScriptsRemoved`, `gitignoreUpdated`, `configSeeded`, `runtimeVersionUpdated`, `warnings`,
  `unchanged`), comparing hashes before copying so `unchanged` means something.
- **Reads the global stores** (report defaults, agent types, agent project tags, skill tags) for the report
  sync and the first seed. See `global-stores`.
- **`refreshStaleRuntime()`**, the auto-refresh on project selection.

## What only the terminal path does

- **Asks for consent in a session**: the skill analyses the repo for implementation agents and, on a fresh
  install, best-fit maps each project skill to a seeded agent before seeding.
- **`--ignore-mode`**: see [the manifest](manifest.md). `installRuntime()` always writes the `.gitignore`
  block. No differential test covers it (`install-ignore-mode.test.ts` runs the script).
- **Formatter ignore lines**: appends the managed `.claude/` paths (`FORMATTER_IGNORE_PATHS`) to each
  `.prettierignore`, `.eslintignore` or `.biomeignore` that already exists, never creating one, so a
  formatter does not rewrite managed files into a hash no seed matches. Details:
  `plugins/maestro/skills/maestro-install/references/formatter-ignore.md`.
- **`--checkout-seeds` (`171`)**: syncs `.claude/handoffs/` and `.claude/reports/` from this plugin
  checkout's bundled seeds and never opens the `~/.claude/*.sqlite` stores (first-install tag and catalog
  reads are skipped too). `pnpm refresh:runtime` passes it. Those stores are shared by every checkout, and
  opening one moves its rows to that build's seed, so a refresh could copy another branch's body in.
- **`--skip-settings` (`437`, terminal only)**: writes neither settings file, the git exclude file nor the git hooks
  folder; the summary reports `settingsSkipped: true`. `pnpm refresh:runtime` passes it in a Docker worker. The
  app's `installRuntime()` has no such option.
- **Writes `maestro.json` and the git exclude file through `writeAtomic` (`319`)**, as well as the settings
  files, which both paths write atomically.
- **Runs as two steps by contract**: scaffold, then `maestro-render-orchestrator.cjs`. The skill owns the
  sequencing; the script deliberately does not render.

## A third implementation: the skill's prose (`053`)

`maestro-install/SKILL.md` restates two rules that a live session applies by hand, with no test:

- **Step 2, `detectImplAgents()` (`detect.ts`).** Infrastructure is checked **first** and is
  **exclusive**: any infra signal makes the chain `infra` alone, and the evidence names the application
  signals set aside.
- **Steps 4 and 6, `seededAgentNames()` (`seed.ts`).** An application chain seeds the impl agents plus
  `test`/`reviewer`/`refactor`/`scribe`; `infra`-only seeds just `reviewer`/`scribe` beside it. Otherwise a
  skill tagged `test` on an infra-only repo reads as covered when nothing seeded owns it.

**The trap:** nothing fails when the prose goes on describing an old rule. Treat a `detect.ts` or `seed.ts`
change as incomplete until `maestro-install/SKILL.md` has been reread against it.

## Locating the plugin's files (app only)

1. From source or a dev bundle: `findUpPluginRoot()` walks up looking for
   `plugins/maestro/templates/maestro/SKILL.md`. A fixed `../../..` silently resolves wrong, because vitest
   and the electron-vite bundle sit at different depths.
2. A packaged build sets **`MAESTRO_PLUGIN_ROOT`**, not Electron's `process.resourcesPath`, so `src/core`
   stays free of Electron.
3. Tests pass `pluginRoot` explicitly.

`shippedRuntimeVersion()` reads `plugin.json` from whichever root won. A terminal session has no checkout,
so `maestro-check-runtime.cjs` reads the installed version from `~/.claude/plugins/installed_plugins.json`.
