# Staleness and refresh

"Is this project current?" has **three different answers**. Reaching for the wrong one is the usual
mistake.

| Answer         | Where                               | Cost                              | Used by                                    |
| -------------- | ----------------------------------- | --------------------------------- | ------------------------------------------ |
| Content hash   | `installStatus()` → `runtimeDigest` | reads every asset, both sides     | the app's install page                     |
| Version string | `refreshStaleRuntime()`             | one config read + a semver compare | project selection, automatically          |
| Readiness      | `maestro-check-runtime.cjs`         | six ordered checks                | the `maestro-step0` hook, inside a session |

## The content hash

`runtimeDigest()` hashes the manifest in order, mixing in **each destination path** and either the file's
bytes or the literal `absent`, so an incomplete install never hashes equal to a complete one.
`HOOK_REGISTRATIONS` is folded in: **adding a hook without touching a script still makes every installed
project out of date**. Content decides, never modification times (tested).

The digest does not decide `stale`: `installStatus()` computes that from the pieces it reports
(`scriptsMissing`, `scriptsOutOfDate`, `hooksMissing`, `orchestratorSkillOutOfDate`), so the UI can say
_what_ is stale. `stale` is only ever true for an `installed` project; one with nothing is absent, which
keeps the install button from becoming an update button.

## The version stamp and the auto-refresh

`installRuntime` stamps `plugin.json`'s version into `maestro.json` as `runtimeVersion`, last.
`refreshStaleRuntime()` compares it with **zero** reads of the runtime assets.

**Never `!==` (`087`).** Every comparison goes through `compareRuntimeVersions` / `runtimeNeedsRefresh`
(`core/runtime-version.ts`, re-exported by `maestro-session.cjs`). Only `older` refreshes; `unknown`
(unstamped/unparseable) keeps the any-difference rule. Plain inequality read "newer" as "behind" and told
the user to copy the older runtime over the newer one. When the project is **newer**:

| Caller | Does |
| --- | --- |
| `refreshStaleRuntime()` | returns null, writes nothing |
| `installStatus()` | `appBehind: {projectVersion, shippedVersion}`, `stale` forced false; the app toasts "update the Maestro app" and disables the install button |
| `maestro-install.js` | refuses before writing: exit 1, `refused:"downgrade"`; `--allow-downgrade` overrides, only on the user's explicit ask |
| readiness check | `continue` with `pluginBehind: true` and a `notice` the Step 0 hook injects: update the plugin, do not run /maestro-update |

`refreshStaleRuntime()` fires on project _selection_, hence two deliberate refusals:

- **It never installs fresh**, or it would install Maestro into every repo the user opens.
- **It uses a raw parse**, not `readConfig()`'s blank-on-corrupt fallback, which would silently rewrite a
  user's damaged graph because they opened the project.

## The readiness check

`checkRuntime()` answers _can this project orchestrate right now, and if not, which ONE command fixes it?_
It returns `action` (`continue` / `install` / `update`) and `instruction`, the sentence to obey. **Keep that
collapse in code, not template prose**: the hook makes the healthy answer cost no tokens, and `install`
exits 2 and truly blocks.

Six checks, most fundamental first:

1. `.claude/maestro.json` exists and is v3 → else `install`
2. It configures workflows → else `install`
3. The orchestrator skill is on disk → else `install`
4. Every script in `SKILL_INVOKED_SCRIPTS` is in `.claude/scripts/` → else `update`, naming the file
5. The skill's `<!-- Maestro:HANDOFFS -->` list matches what `maestro.json` renders to **today** → else
   `update`
6. `runtimeVersion` is not **older** than the plugin the marketplace last pulled → else `update`

**Check 4 guards an abort, not a degradation (`032`).** `SKILL_INVOKED_SCRIPTS` holds the scripts the
orchestrator invokes by path rather than through a hook: `maestro-step1-gates.cjs`,
`maestro-end-skills.cjs`, `maestro-step4-gate.cjs`, `maestro-set-session-workflow.cjs`,
`maestro-task-status.cjs` (not every copied script; `maestro-epic.cjs` is not on it). The first three are
`!`-injected with no `|| true`, so an absent file takes the whole `/maestro` invocation down before the model
sees a word. It must stay an `update`, never an `install`.

**Check 5 is the one nothing else catches.** The orchestrator routes work by that table, so a hand-edited
`maestro.json` that was never re-rendered silently sends work down the wrong path. `handoffTable()` is
imported from the renderer, so the comparison cannot drift from a re-render.
