---
name: electron-shell-invariants
description: "Invariants of the Electron shell: hash history, CSP without inline script, asar packaging, the settingSources lockstep in agent-sdk.ts, project-switch keying, code splitting, isolation. Use when changing Electron or Vite config, state across project switches, or a route blank only when packaged."
metadata:
  type: concept-skill
  version: "2.32"
  last-update: ea505789dbd7bcccf9b4de7ae8e30efe6a6bf2d9
---

# Electron shell invariants

The Maestro desktop app is an Electron shell over the node-side Maestro logic in `src/core/`. Most of
what that means is covered where it's used — `claude-session-bridge` for the Agent SDK's own
packaging traps, `workflow-view`/`rule-view`/`log-view`/`task-queue` for how each view survives a
project switch. This skill is what's left: invariants of the **shell itself** — its security policy,
how the bundler decides what ships where, and the one keying pattern every stateful view
independently reinvents.

## Hash history, not browser history

`src/renderer/src/main.tsx` builds the router with `createHashHistory()`. A packaged build loads the
renderer over `file://`, where pushState paths don't resolve to anything on reload — the same
`file://` premise as the asset resolution below.

**Corollary: a route cannot also use the URL fragment.** The whole route already lives in
`location.hash`, so a second `#` in it is not something the router or `querySelector` can be trusted
to split. Anything that wants to address a position *inside* a page carries it as a search param and
resolves it by element id instead, and any in-page `#anchor` in rendered content has to be
intercepted or it rewrites the route. The docs readers are the worked example — see
[`docs-view`](../docs-view/SKILL.md).

## The renderer's CSP forbids inline script

`src/renderer/index.html` declares `script-src 'self'`. Two consequences that read as bugs the first
time:

- **The pre-paint theme bootstrap cannot be inlined.** It lives in
  `src/renderer/public/theme-bootstrap.js`, loaded as a parser-blocking `<script src>`. Inlining it
  back "because it's four lines" silently reintroduces a theme flash — the browser blocks the inline
  script outright, and the theme is then only applied once `ThemeToggle`'s effect runs.
- **A Google Fonts `@import` is blocked the same way.** Fonts are vendored into `packages/styles` and
  served same-origin instead — see `packages/styles/README.md` before changing a weight, and don't
  restore a CDN `@import`. `test/isolation.test.ts` asserts the built renderer CSS references nothing
  off-origin.

`__root.tsx` has no `shellComponent`: the root route owns no `<html>` document. `<head>`, `<body>`
and the theme bootstrap script tag all live in `src/renderer/index.html`, alongside the CSP — which
is why the policy has to be satisfied there and not in a route component.

## Packaging: asar, `externalizeDepsPlugin`, and what actually gets externalized

- **`@repo/claude-fs` must be bundled into main, not externalized.** It's a workspace *source*
  package with no build artifact, so `require` can't resolve it at runtime — hence the
  `externalizeDepsPlugin({ exclude: [...] })` in `electron.vite.config.ts`. `src/core/` is ordinary
  app source that gets bundled without anyone having to ask.
- **`externalizeDepsPlugin` does not externalize anything on its own, and the app's runtime
  `dependencies` are externalized by hand.** The plugin computes its list from `package.json`
  `dependencies` and then assigns `config.build` from inside the `config` hook — a vite/electron-vite
  breakage documented in `electron.vite.config.ts`'s own comment for its `include` option, and it
  costs the whole plugin. It was invisible while the app had **no `dependencies` block at all**
  (every entry a devDependency), because an empty external list and an ignored one look identical.
  Measured when the first real dependency arrived: `@anthropic-ai/claude-agent-sdk` in
  `dependencies`, with only the plugin to externalize it, put **1.34 MB of SDK into
  `out/main/chunks/`**. `EXTERNAL` in `electron.vite.config.ts` now derives from the manifest and
  goes into `rollupOptions.external` directly, where it actually takes effect — including a regex for
  subpath imports, which a bare package name does not cover. The plugin call stays because it is
  harmless and correct in intent; it is simply not what is doing the work.
- **`electron` itself is externalized by hand too** (`ELECTRON_EXTERNAL`, in main's `external` and the
  preload's). It is a devDependency, so the plugin's `dependencies`-derived list never covers it, and
  bundling the npm package inlines a shim that throws "Electron failed to install correctly" at
  import time. The preload gets only this entry, not `EXTERNAL`, so it can import nothing else.
  `test/isolation.test.ts` asserts the built bundles import electron (only when `out/` exists).
- **The Agent SDK's own three packaging failures (must-be-externalized, asar unpacking, the CLI path
  handed over rather than resolved) belong to `claude-session-bridge`** — see its `agent-sdk.md`
  sub-concept. This skill owns only the general externalize/bundle mechanics above.

## App name and icon

- **`userData` is pinned before `app.setName("Maestro")`** in `src/main/index.ts`, at module load. Electron
  derives the `userData` path from the name, so on a case-sensitive disk renaming without
  `app.setPath("userData", …)` loses the recent projects silently. Keep the three lines in that order.
- **macOS takes the Dock label, Dock icon and menu-bar name from the running `.app` bundle**, never from
  runtime calls. `brandedElectron` (`scripts/branded-electron.ts`) keeps a renamed copy of Electron.app in
  `node_modules/.cache/branded-electron`, and `electron.vite.config.ts` passes it to electron-vite as
  `ELECTRON_EXEC_PATH` (a value already set wins). It returns null off macOS or when the copy fails, and
  the stock Electron runs. Never modify `node_modules/electron`: pnpm shares its files with other checkouts.
- Linux and Windows use the `BrowserWindow` `icon` (`resources/icon.png`). Re-exporting the icons after a
  logo change: `apps/maestro/docs/build-app.md`.

## `settingSources: []` appears FOUR times in `agent-sdk.ts`, and they must stay in lockstep

The smoke query, the run's own session, the pane session, and `resolveEffectiveSettings(cwd)` — the
last of which backs the read disclosure. The first three are so nothing on disk can redirect billing
or widen permissions; the fourth is so the confirmation describes **the session that actually
exists**. Configure the run one way and resolve the other and the disclosure silently becomes a lie —
it keeps describing a session that is gone, and **nothing fails**. `test/isolation.test.ts` counts
the four occurrences for exactly that reason; if a fifth call site with an opinion about
`settingSources` is ever added, it needs a fifth count, not an exception. `[]` does not drop the
managed (administrator) policy tier — that is still read from disk and still applies — and it is why
a pane session auto-loads no `CLAUDE.md` (the SDK requires `settingSources` to include `'project'`
for that). See `claude-session-bridge` for what a run or pane session actually gets *instead* of
filesystem settings.

## The project-switch invalidation + `key={projectRoot}` keying pattern

Every route loader reads the *current* project from main-process state, so `ProjectProvider` calls
`router.invalidate()` on the `project:changed` broadcast — without it, a switch leaves stale data on
screen. That re-runs the loader, but **re-running a loader is not enough on its own**: any state
seeded from loader data and then edited in place has to decide whether an incoming payload replaces
it, and "did I already seed?" is the wrong question, because a project switch and a mid-edit
re-render are both invalidations. Guarding on `config !== null` and on `useState(loaderData.…)` never
re-running each produced the identical failure independently: the canvas kept rendering project A
while the window was on B, and Save wrote A's config into B's `maestro.json`.

**The fix is a key, not a flag.** `/workflows` keys `seedWorkflowStore` on `projectRoot` (and resets
`activeWorkflowIdx`, which indexes the outgoing project's list); `/rules` remounts its editor with
`key={projectRoot}`. Prefer the key — it re-initialises every derived piece at once, rather than
requiring every future field to remember its own guard. `test/workflow-store.test.ts` pins the store
half; the failure is otherwise silent.

**An outside edit to `maestro.json` is the third invalidation source.** Main polls the file
(`src/core/config-watch.ts`) and broadcasts `configChanged`; `ConfigWatchProvider` (mounted beside
`ProjectProvider` in `__root.tsx`) calls `router.invalidate()`. The same keying rule applies: the
invalidation is harmless to `/workflows` (`reconcileWorkflowSlice` decides replace vs banner) and
`/rules` adopts new loader rules only while its editor is clean. `/agents` fetches in an effect, so it
depends on the loader result to refetch. See `workflow-view` for the reconcile flow.

**`SkillRefProvider` (`091`, mounted just inside `ConfigWatchProvider`, above `InstallProvider`) is the
non-router consumer of the same signal:** it re-reads `data:skill-refs` on `config:changed`, on a
project switch, on a debounced (300ms) window `focus`/`visibilitychange`, and on demand, because the report also depends on installed plugins that no file
watch sees. See `workflow-view`.

**A save does not refresh loader data on its own — invalidate after one, and only because of the
keying above.** A save is neither a navigation nor a project switch, so the loader's computed values
(most visibly `seeded`) stay pinned at load time — a successful `/rules` save that *moves rule files*
is the sharpest case, since the tree and rule pool it rendered now describe a layout that no longer
exists. Both `/workflows` and `/rules` call `router.invalidate()` on the save success path, and this
is safe *only* because of the keying pattern above: `seedWorkflowStore` bails on an unchanged
`projectRoot` and `/rules`' `key={projectRoot}` is unchanged, so re-running the loader cannot discard
an in-flight edit. `test/isolation.test.ts` pins both call sites; no render test would catch the
regression on its own.

`log-view`'s and `task-queue`'s tail retargeting and the Claude bridge's dropped preview tokens on a
project switch are each an instance of this same shape — invalidate the loader, then key or guard
derived state by `projectRoot` so the re-run can't clobber an edit.

**The deliberate counter-instances: state that must NOT follow the open project.**

- `log-view`'s worktree tabs (`075`) are keyed by their own worktree root, live in a main-side registry
  (`worktreeTabs` in `src/main/ipc.ts`) and a provider (`WorktreeLogProvider`) that a project switch never
  touches, and the provider's list-fold only adds tabs.
- The managers rail (`267`) is cross-project: main owns one herdr driver (`startManagersPoller`: herdr status events plus a 15 s backstop poll, started in
  `registerIpc`, stopped in `disposeIpc`) and pushes `managersChanged` to every window; `ManagersProvider`
  in `__root.tsx` holds it. A project switch (`announce`) only calls `refreshManagers()`, which updates the
  "Not running" group for the new project, and never clears the snapshot. Its handlers take a manager
  `key`, and `sessions:reply` / `sessions:completions` (`454`) a typed session ref; main re-derives the pane, and
  the renderer never names a pane id. See `managers-rail`.

Decide per piece of state which side it is on; routing it through a retargeted/reset channel by habit
kills it on every switch.

## Desktop notifications outlive the window (`448`)

Main owns them (`src/main/notifications.ts`), fed by the managers snapshot: `registerIpc` subscribes,
`disposeIpc` unsubscribes. What to show is `managers-rail`'s; the shell rules are:

- **A click can arrive with no window open.** `index.ts` calls `setWindowFactory(createWindow)` before
  `registerIpc()`, so the click opens one. That window's renderer has no listener yet, so it takes the
  manager key once with `notifications:takePendingOpen`; a loaded window gets `notifications:openManager`.
- **Keep a reference to each shown `Notification` until it closes**, or garbage collection loses its click.

## Dropped files: `webUtils.getPathForFile`

`File.path` is gone since Electron 32. The preload's `shell.pathForFile(file)` wraps `webUtils.getPathForFile` and returns
the absolute path, or `""` for a file with no path on disk. It is synchronous and sends nothing over IPC. Read a dropped
file's path there, never from `file.path`.

## Code-splitting

The renderer bundle is code-split (`autoCodeSplitting: true`). Measured 2026-07-31: unsplit was one
2,346 kB chunk; split is 593 kB shared + 772 kB `/workflows` (React Flow + dagre) + 802 kB
`/maestro-tasks` (react-markdown) + ~26 kB for the rest. The landing route is `/`, the project picker,
which needs none of that — so startup parse drops by roughly 75%. Re-measured 2026-08-04, by counting
the chunks the packaged app actually requests (CDP `Network.requestWillBeSent`; `file://` module
loads produce no `PerformanceResourceTiming` entries, so the obvious way to measure this returns an
empty array and reads as "nothing loaded"): the landing route pulls 14 chunks / 1,107 kB; `/tools`
adds 117 kB; the docs reader (then `/docs/$slug`, now `/project-docs/$slug`) adds 558 kB, of which 555 kB is the react-markdown chunk **shared** with
`/maestro-tasks` rather than duplicated into it.

What makes this safe over the packaged `file://` load is that assets resolve relatively
(`base: "./"`); anything that regresses that leaves routes blank in a packaged build while `dev` —
served over `http://localhost:5173` — stays perfectly happy. **`dev` does not exercise the `file://`
path at all**: `main/index.ts` only calls `loadFile()` when `ELECTRON_RENDERER_URL` is unset. Verify
route navigation with `build` + `start` (or the `test-maestro` skill's packaged-build harness), never
with `dev` alone.

## The process-boundary contract (`test/isolation.test.ts`)

One test file guards the shell's own security boundary: `nodeIntegration: false`,
`contextIsolation: true`, one exposed namespace (`window.maestro`), no generic
`invoke(channel, …)` escape hatch, no node builtins in the built renderer bundle, and — outside
`src/main/` (so `shared`, `preload`, `renderer`) — imports from `src/core` limited to an **allow-list
of six self-contained modules** (`RENDERER_SAFE`: `contracts`, `text`, `canvas-layout`,
`manager-review-label`, `hook-registrations`, `reply-pending`; anything else, the `index.ts` barrel
included, fails; a seventh needs proof it reaches no filesystem, and a line in `tsconfig.web.json`),
no `@repo/claude-fs`, and no
`node:` builtin. These are configuration and convention properties that would all regress silently
without an assertion; there is no runtime error waiting to catch a renderer that quietly gained a
node import. The `built …` blocks (bundle imports, off-origin CSS, vendored fonts) are `runIf` an
`out/` build exists, so they assert nothing on a clean checkout.

The same file also pins the Claude bridge's permission-model invariants (no edit pre-acceptance, the
four `settingSources: []` occurrences, the session pane's single-owner and token-only-write
guarantees) — that half belongs to `claude-session-bridge`'s own "invariants are asserted" section.

## Main-process discipline: `getState()` and `callMain()`

- **`getState()` in `project-store.ts` must not write.** It is called by `currentRoot()` from every
  IPC handler; pruning-and-rewriting there meant an `existsSync` per remembered project on *every*
  handler call, and made merely opening the app mutate `projects.json`. Pruning happens once, when
  the file is first read, and only real mutations persist afterward.
- **Every fallible main-process call goes through `callMain()`**
  (`renderer/src/utils/call-main.ts`). `ipcMain.handle` handlers throw — `config:save` throws when no
  project is open, and every route is reachable in that state. A bare `await` on a rejected channel is
  an unhandled rejection: no toast, and any `setPhase("idle")` after the `await` never runs, so the
  button spins forever. Pair a raw IPC call with `try/finally` around the phase reset, or use
  `callMain()`, which already does.
- **Handlers in `src/main/ipc.ts` use three helpers, not their own checks (`313`).** `requireProjectRoot(viewingRoot?)`
  is the one `"No project is open."` throw; `scopedRoot(projectScoped)` maps the `projectScoped` flag of the agent-type,
  agent-project-tag and avatar handlers to the open root or `undefined`; the worker-runtime data and set handlers both
  build their reply with core's `workerRuntimeView(cfg)`. Add a new project-needing handler with `requireProjectRoot()`,
  not a fresh check.

## Files

| File | Role |
| --- | --- |
| `apps/maestro/src/renderer/index.html` | The CSP, the theme-bootstrap `<script src>`, the document `__root.tsx` doesn't own. |
| `apps/maestro/src/renderer/public/theme-bootstrap.js` | The pre-paint theme script, kept out of the CSP's way. |
| `apps/maestro/electron.vite.config.ts` | `externalizeDepsPlugin`, the hand-derived `EXTERNAL` list, `base: "./"`, `ELECTRON_EXEC_PATH`. |
| `apps/maestro/scripts/branded-electron.ts` | `brandedElectron`: the renamed Electron.app copy macOS runs in `dev` and `start`. |
| `apps/maestro/src/main/project-store.ts` | `getState()`, `currentRoot()`, the read-once pruning rule. |
| `apps/maestro/src/main/notifications.ts` | Desktop notifications: showing them, holding their references, the click. |
| `apps/maestro/src/renderer/src/utils/call-main.ts` | `callMain()` — the one place a fallible IPC call is supposed to go through. |
| `apps/maestro/src/renderer/src/utils/session-context.tsx` | Single-owner subscribers each retargeted on project switch — a `log-view`/`claude-session-bridge` concern, cited here as an instance of the keying pattern. (`.../managers-context.tsx` is the opposite case: state that deliberately survives a switch.) |
| `apps/maestro/src/core/config-watch.ts`, `.../renderer/src/utils/config-watch-context.tsx` | Main-owned `maestro.json` poller and the provider that invalidates the router on `configChanged`. |
| `apps/maestro/test/isolation.test.ts` | The process-boundary assertions this skill describes, plus the Claude-bridge-specific ones `claude-session-bridge` owns. |
| `apps/maestro/test/workflow-store.test.ts` | Pins the `projectRoot`-keyed store half of the keying pattern. |

## Relationships

- [`claude-session-bridge`](../claude-session-bridge/SKILL.md) — the Agent SDK's own three packaging
  failures, what `settingSources: []` is *for*, and the permission-model half of
  `test/isolation.test.ts`.
- [`workflow-view`](../workflow-view/SKILL.md), [`rule-view`](../rule-view/SKILL.md) — the two
  concrete instances of the invalidate-then-key pattern, one per editor.
- [`log-view`](../log-view/SKILL.md), `task-queue` (at the repo root `.claude/skills`) — the
  tail-retargeting instance of the same pattern, for a poll-based live view
  instead of a loader.
- [`managers-rail`](../managers-rail/SKILL.md) — the cross-project counter-instance: main-owned herdr
  events, poll and push that a project switch does not reset; also which notifications are shown.
- [`docs-view`](../docs-view/SKILL.md) — the two markdown readers, and what the hash-history
  corollary above costs a route that wants to address a heading.
- [`test-maestro`](../test-maestro/SKILL.md) — how to verify a packaged-build-only claim (code
  splitting, CSP, asset resolution) in a real window rather than under `dev`.
