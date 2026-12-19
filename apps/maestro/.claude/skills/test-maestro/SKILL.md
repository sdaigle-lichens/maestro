---
name: test-maestro-desktop
description: "Drive the Maestro desktop app (apps/maestro) in a real Electron window over the Chrome DevTools Protocol to test things no unit test can reach — React Flow canvas layout, node drags, modals, first-paint timing, theme, and save/reopen round trips. Use when verifying UI behaviour in a running window, reproducing a canvas or rendering bug, checking a change actually works in the packaged build, or when a claim about the app can only be settled by looking at a rendered window. Also carries the rules for where fixture projects may live, the conventions of the OTHER harness — the test/core/ tests that spawn the real installed hook scripts against temp projects, including the rule that HOME and CLAUDE_CODE_SESSION_ID must be pinned or deleted per spawn and never inherited (`064`) or the test writes into the developer's own session directory and behaves differently inside a Claude Code session than outside one — and the scribe handoff that closes out a task from .claude/maestro-tasks/."
---

# Test the Maestro desktop app in a real window

`apps/maestro` has two test suites (`apps/maestro/test/`, `apps/maestro/test/core/`) and
neither can reach the canvas. React Flow measures the DOM, dagre lays out against real dimensions,
and drag-to-persist only means something with actual pointer events. Anything of the form *"does
it look right / lay out right / respond right"* has to be answered by driving a window.

This skill is the harness for that, plus the traps that have already cost a session each.

## The rule this exists to enforce

**Decide it with evidence, not with reasoning about the code.** The `mounted` flag in
`workflow-canvas.tsx` was carried over from the web app as an SSR guard and argued about twice; it
was settled in ten minutes by sampling the container size on every frame of a cold load, with and
without it, and finding them identical. Three defects found the same way — a data-loss bug on
project switch, a CSP-blocked theme bootstrap, invisible canvas controls in dark mode — were
invisible to every test in the repo and to reading the source.

When you use this skill, end with numbers or a screenshot, not an assurance.

## Prerequisites

1. **Build first — and test the packaged build, not `dev`.**

   ```bash
   pnpm --filter maestro build
   ```

   `main/index.ts` calls `loadURL()` when `ELECTRON_RENDERER_URL` is set and `loadFile()`
   otherwise, so `dev` serves the renderer over `http://localhost:5173` and **never touches the
   `file://` path that ships**. Bugs in asset resolution, CSP, and code-splitting appear only in
   the packaged load. Always launch `electron .` against `out/`, never `pnpm dev`.

2. **The Electron sandbox needs an AppArmor profile or the setuid bit.** Never work around a
   sandbox failure with `--no-sandbox`. `dev` runs a preflight that prints the one-time root
   command; for the cause, the fix, and why the flag is off limits, see
   `references/electron-sandbox-setup.md`.

3. **Inside a Claude Code session with the Bash sandbox (macOS), launch and probe in two calls.**
   Electron aborts at startup in the sandbox (`bootstrap_check_in ... Permission denied (1100)`),
   so the user has put the exact launch command in `sandbox.excludedCommands`. Measured working
   pattern, from the repo root, never with `cd`:

   1. **Launch** the excluded command alone in a Bash call with `run_in_background: true`. No
      pipe, `cd`, `$(...)`, `2>&1` or second command, or the call stays sandboxed and aborts:

      ```bash
      apps/maestro/node_modules/.bin/electron apps/maestro --remote-debugging-port=9431
      ```

      The listed entry ends in `*`, so extra flags such as `--user-data-dir=/tmp/claude-<uid>/udd`
      are fine; a different port or path is not, and needs the user to add an entry. Build first
      (`pnpm --filter maestro build`): it loads `out/`.
   2. **Probe** in a separate, sandboxed call: `node /tmp/claude-<uid>/probe.mjs`. It must attach,
      not launch: `waitForTarget(9431)` then `Cdp.connect(target.webSocketDebuggerUrl)`, then
      `openProjectAt`, `waitFor`, `geometry`, `dragNode` as below. `withApp` cannot be used here:
      it spawns Electron from inside Node, which stays sandboxed and aborts. The probe reaches
      `127.0.0.1` only with `sandbox.network.allowLocalBinding: true`; "connection refused"
      right away means that setting is missing, so tell the user.
   3. **Stop** the app with `TaskStop` on the background task when done. Never retry with
      `--no-sandbox`, and never widen the exclusion to `electron *`.

   Outside the Bash sandbox (a plain terminal), `withApp` below works as written.

   **On Linux it takes three background calls plus the probe** (verified on task 158). Electron
   aborts with a `FATAL` SUID `chrome-sandbox` error unless the one-time fix in
   `references/electron-sandbox-setup.md` is in place. A passing `check:sandbox` does not prove
   the window can open, so check `ls -l` on `chrome-sandbox` (want `-rwsr-xr-x root root`). The
   user's `sandbox.excludedCommands` then needs these two exact entries:

   ```
   apps/maestro/node_modules/.bin/electron apps/maestro --remote-debugging-port=9431 *
   socat UNIX-LISTEN:/tmp/claude-<uid>/cdp-9431.sock,fork TCP:127.0.0.1:9431
   ```

   Each sandboxed command gets its own network namespace, so the probe's `127.0.0.1` is not the
   host's. "ECONNREFUSED" right away means this, and `allowLocalBinding` does not fix it. Only
   Unix sockets cross the boundary (`allowAllUnixSockets: true`).

   1. **Launch** Electron as above, with `--user-data-dir=/tmp/claude-<uid>/udd-<n>`, in a call
      with `run_in_background: true`.
   2. **Bridge** by running the `socat` line alone, also with `run_in_background: true`.
   3. **Probe** sandboxed. Before `waitForTarget(9431)`, the probe itself opens the inner half:
      `net.createServer(c => { const u = net.connect(sock); c.pipe(u).pipe(c); }).listen(9431,
      "127.0.0.1")`. It must live inside the probe process, because a separate sandboxed `socat`
      call would sit in a different namespace.
   4. **Stop** the bridge and the app with `TaskStop`.

   Never use `--no-sandbox`, never widen either exclusion (`electron *`, `socat *`), and never
   exclude a probe script: `/tmp/claude-<uid>` is writable by the agent.

## Quick start

Write the probe in the scratchpad and import the harness by absolute path. It has no dependencies
(Node 22's global `WebSocket` speaks CDP, which is why nothing was added to the repo for this).

This is the whole shape — build first, launch, open a fixture, assert, exit non-zero on failure:

```js
import { withApp, openProjectAt } from "/abs/path/to/.claude/skills/test-maestro/scripts/cdp.mjs";

const out = await withApp(
  { appDir: APP, electron: `${APP}/node_modules/.bin/electron`, port: 9431, userDataDir: UDD },
  async (cdp, { errors }) => {
    await openProjectAt(cdp, PROJ, "#/workflows");
    await cdp.waitFor(`!!document.querySelector(".react-flow__node")`, { label: "canvas nodes" });
    const g = await cdp.geometry();
    return { nodes: g.nodes.length, dragged: !!(await cdp.dragNode("n2", 120, 90)), errs: errors.length };
  }
);
console.log(JSON.stringify(out, null, 2));
process.exit(out.nodes >= 4 && out.dragged && out.errs === 0 ? 0 : 1);
```

Keep that shape: one recorded line per claim, a summary, and a **non-zero exit when something
fails** — a probe that prints a wall of state and leaves you to eyeball it will quietly stop being
run.

There is deliberately no `probe-template.mjs`: the one imported at `98b9582` still pointed `REPO` at
the old repository and clicked a selector this repo has never had, so it was removed rather than
repaired — an example that has never run reads as tested ground.

## The harness

`scripts/cdp.mjs`:

| Export | Purpose |
|---|---|
| `withApp({appDir, electron, port, userDataDir, sampler}, fn)` | Launch, connect, run `fn(cdp, {errors, logs})`, always kill the process. `sampler: true` installs the per-frame sampler before any page script. |
| `openProjectAt(cdp, root, route)` | Open a project **without the native folder dialog**, then navigate. |
| `cdp.eval(body)` | Async function body evaluated in the page; use `return`, and `await` works. |
| `cdp.waitFor(expr, {label})` | Poll until truthy. Always prefer this to a fixed sleep. |
| `cdp.geometry()` | Node positions in flow space, screen rects, container rect, viewport transform. |
| `cdp.dragNode(id, dx, dy)` | Drag a node by a safe grab point; **throws if it didn't move**. |
| `cdp.drag(from, to)` / `cdp.click(x, y)` | Raw pointer input. |
| `cdp.clickElement(selectorFn)` | Real click, with an on-screen + topmost-element check that fails loudly. |
| `cdp.jsClick(selectorFn)` | Synthetic `.click()`. Correct for plain buttons; never for drags. |
| `cdp.setInputValue(sel, v)` | Set a **controlled React** input/textarea properly. |
| `cdp.installFrameSampler()` / `cdp.sampleSummary()` | Per-frame capture, reduced in-page. |
| `cdp.watchErrors()` | Console errors + uncaught exceptions (wired up by `withApp`). |
| `overlaps(a, b)` | Rect overlap, for asserting a layout doesn't stack nodes. |

Use a **fresh `--user-data-dir` per run** and a distinct port. The profile is where the app
remembers open/recent projects, so a stale one silently changes what a probe starts from.

## Recipes

**Open a project and land on the canvas.** Routing is hash history (packaged builds load over
`file://`), so navigation is a hash write. `window.maestro.project.open` is on the preload bridge:

```js
await openProjectAt(cdp, "/tmp/fixture", "#/workflows");
await cdp.waitFor(`!!document.querySelector(".react-flow__node")`, { label: "canvas nodes" });
```

**Answer a first-paint question.** `sampler: true` installs a `requestAnimationFrame` loop via
`Page.addScriptToEvaluateOnNewDocument`, so it runs *before* any page script and can observe
frames that precede React mounting. This is how you prove a claim about what React Flow measured:

```js
const s = await cdp.sampleSummary();
// s.frames, s.zeroSizeContainerFrames, s.zeroSizeNodeFrames, s.stackedFrames,
// s.firstFrameWithNodes, s.distinctViewportTransforms, s.settledViewportTransform
```

**Assert a layout is sane** (no stacking, no overlap, all on screen). If you are *computing* where
something on the canvas should go — an edge label anchor, a handle coordinate, a node's extent —
read `react-flow-canvas-geometry` first; the arithmetic has a trap that a window check will not
catch on its own:

```js
const g = await cdp.geometry();
const pairs = [];
for (let i = 0; i < g.nodes.length; i++)
  for (let j = i + 1; j < g.nodes.length; j++)
    if (overlaps(g.nodes[i], g.nodes[j])) pairs.push([g.nodes[i].id, g.nodes[j].id]);
```

**Detect thrash across a state change** — sample the viewport transform *and* the mounted node set
per frame, then count transform changes that happened while the **outgoing** set was still
mounted. That is how "the debounce doesn't fire against the workflow being replaced" was measured,
and it is a much sharper question than "does it look smooth".

**Verify persistence** by reading `.claude/maestro.json` directly after a save, then relaunching
and re-reading the DOM. Disk is the ground truth; the DOM confirms it round-trips.

**Screenshot.** `Page.captureScreenshot` with a `clip` gives a zoomed crop. Some bugs — the
invisible dark-mode canvas controls — are only visible this way. Read pixels when you need
certainty:

```js
await cdp.eval(`const el = document.querySelector(".react-flow__controls-zoomin");
  const s = getComputedStyle(el);
  return s.color + " on " + s.backgroundColor;`);
// dark: "rgb(248, 248, 248) on rgb(43, 43, 43)"   light: "rgb(28, 25, 23) on rgb(254, 254, 254)"
```

React Flow does **not** inherit the app's theme — it picks between its own `--xy-*` palettes from
its `colorMode` prop, which `workflow-canvas.tsx` drives off the `dark`/`light` class on `<html>`.
Left unset it stayed light while the app was dark, rendering near-white icons on a near-white
button. Contrast regressions here are invisible to everything except reading pixels.

## Traps — all of these were measured, not guessed

- **Never `scrollIntoView` an element inside the React Flow pane.** Measured on an edge-label
  button: the reported rect moves from (1090,520) to (908,416), and `getBoundingClientRect` *and*
  `elementFromPoint` both agree on the new coordinates — while a real mouse click there does
  nothing, because input hit-testing does not honour the scroll `scrollIntoView` performed on the
  pane's `overflow: hidden` container. Everything looks consistent and the click silently misses.
  `clickElement` therefore does not scroll by default.
- **Don't return `window.__samples` raw.** A few seconds of sampling is hundreds of frames;
  `Runtime.evaluate` with `returnByValue` fails to serialise that and hands back `undefined`
  **without throwing**. `window.__samples || []` then yields `[]`, and every `.every()` assertion
  over it passes vacuously. Reduce in the page — that is what `sampleSummary()` is for.
- **A drag needs real pointer events; a button does not.** React Flow tracks pointer state across
  press/move/release, so a synthetic `.click()` never moves a node — but a real click needs the
  target on screen and topmost. Use `dragNode`/`drag` for the canvas and `jsClick` for buttons.
- **Check the node actually moved.** Grabbing a React Flow handle starts an *edge connection*, and
  grabbing a node's own `+`/`⋮` button does nothing; both leave the node where it was. `dragNode`
  picks a safe point and throws if the transform didn't change — do not hand-roll this.
- **"Save workflows" is often below the fold.** The left pane is `overflow-y-auto` and the agent
  list is long in a real project, so the button sits outside the viewport and a real click lands on
  nothing — the probe then times out much later waiting for a toast. Use `jsClick`.
- **Assigning `.value` does not notify React.** It bypasses the setter React patched, and the next
  render restores the old value. Use `setInputValue`, which calls the native prototype setter and
  dispatches a bubbling `input`.
- **Menu rows are `<div onClick>`, not `<button>`.** The workflow switcher's items match neither
  `querySelectorAll("button")` nor a text search over buttons. Open the trigger
  (`button[title="Switch workflow"]`), then click the row.
- **Wait for a toast, not a timer.** `cdp.waitFor` on the toast text is both faster and far more
  reliable than sleeping, and a timeout tells you the save genuinely failed.

## Selector reference

| Thing | How to find it |
|---|---|
| Canvas node | `.react-flow__node[data-id="<id>"]` — `style.transform` is its flow-space position |
| Viewport | `.react-flow__viewport` — `style.transform` is the pan/zoom |
| Edge label + editor | `.react-flow__edgelabel-renderer span`, then click it to open the condition side panel (there is no edit button or modal any more) |
| Workflow switcher | `button[title="Switch workflow"]`, then a `div[class*="cursor-pointer"]` row |
| Save (workflows / rules) | `button` whose text matches `/Save workflows/` or `/Save rules/` |
| Label modal Save | `button` with text `Save` inside `.absolute.inset-0` |
| Seeded banner | body text `/starter configuration/i` (workflows), `/Assignments start empty/i` (rules) |
| Save confirmation | body text `/Saved to/` (workflows), `/Rules saved to/` (rules) |
| Resolved theme | `document.documentElement.className` — `dark` or `light`, set pre-paint |
| React Flow's own theme | `.react-flow` carries the same `dark`/`light` class, driven by its `colorMode` prop |
| Canvas controls | `.react-flow__controls-zoomin` / `-zoomout` / `-fitview` / `-interactive` |

## Fixtures

**Fixture projects live under `~/gits/<throwaway-name>` and nowhere else.** Two separate reasons,
and the second is the one that matters:

- Never point a probe at a repo you care about — saving rewrites `.claude/maestro.json` and *moves
  rule files*.
- Never point one outside `~/gits` at all. Opening a project **grants its root to a live Claude
  session** with real tools, and any probe that clicks through a permission prompt is deciding, on
  the user's behalf and with nobody watching, what an agent may read. `~/Documents`, the home
  directory itself, `/etc`, `/proc`, `/sys`, `/usr` and anything else the OS owns are out of bounds
  three times over: as a fixture root, as a directory added to a session's scope, and as the target
  of anything a probe answers "allow" to. If a test seems to need one of those, the test is wrong.

The scratchpad is still right for probe *scripts* and `--user-data-dir` profiles; it is the project
roots that belong in `~/gits`. Name them for the slice (`~/gits/maestro-025-pane`), and say in your
report where they were, so the grant is auditable. Two shapes cover most work:

- a project whose workflow nodes carry **no** `position`, which is what forces a dagre layout;
- a project with **no** `.claude/maestro.json` at all, which exercises the seeded starter config
  and its banner.

Write whichever shape the question needs — a `.claude/maestro.json` with `workflow_instances`
nodes and edges for the first, an empty project directory for the second. For rules work, add
`.claude/rules/<id>.md` files with `name`/`description` frontmatter.

## The other harness: `test/core/` tests that drive the installed hooks

A few files under `apps/maestro/test/core/` (`per-session-state.test.ts`, `install.test.ts`,
`uninstall.test.ts`, `worktree-merge.test.ts`, `worktree-channel-delivery.test.ts`) `spawnSync` the real hook scripts the installer copies into a temp project —
no window, no CDP. For writing or changing one of those, and especially for the rule that `HOME`
and `CLAUDE_CODE_SESSION_ID` must be pinned or deleted per spawn and never inherited (`064`), and
for testing channel scopes (`144`), see `references/hook-script-tests.md`.

Assert on the field a test is about, not a bare substring of CLI output: temp paths and timings put
digits and names into any line, so `not.toContain("w2")` or `toMatch(/^host\s+.*\s3\s/m)` can fail on
the path alone. Parse the cell or line (e.g. the `workers:` line, the valid-runs column).

The `unit` project in `apps/maestro/vitest.config.ts` sets `testTimeout: 60_000` (`200`, shared by every test under `test/`): the git-heavy tests spawn thousands of processes, and under parallel load vitest's 5 s default fails them.

## Reporting

Report what you measured — the numbers, the before/after, the frame counts — and say plainly when
something could not be verified. If a probe passes, check it isn't passing vacuously: a summary
with `frames: 0` or an unchanged node position means the assertions never ran against anything.

## Finishing a maestro task

When the work being probed is a slice from `.claude/maestro-tasks/`, the run is not done when the
window is green — hand off to the `scribe` agent before reporting back. For what that message must
contain and how the scribe fails, see `references/maestro-task-handoff.md`.
