# maestro (desktop)

The Maestro desktop app is an Electron shell over the node-side Maestro logic in `src/core/`. It
opens a project folder, edits and saves the full Maestro config with **no Claude session in the
loop** for a save, and live-tails the session log the Claude Code hooks write. It also owns the
`/tools` dashboard and the two documentation readers (`/docs`, `/project-docs`), and can run Claude
itself — either as a
one-shot confirmed run (create-\* forms, `/maestro-tasks`) or as a live, multi-turn session in a
right-hand pane.

## Process layout

```
src/core/      ALL node-side Maestro logic, framework-free. No React, no Electron.
src/main/      electron. Owns the project state, the log tail, the pane session, the IPC handlers.
src/preload/   the contextBridge. The ONLY path from renderer to node.
src/renderer/  a TanStack Router SPA. No node imports at all.
src/shared/    ipc.ts — the typed channel contract, imported by all three.
```

`src/main/ipc.ts` is a list of thin adapters over `src/core/`; the logic is tested under
`test/core/` with no Electron runtime. Measured with `pnpm --filter maestro exec vitest run --project unit --reporter=json --outputFile=<file>`, the unit suite (6,398 tests, 329 files) took 198 s wall and 1,202 s summed across files on the 8-core development host after task 277, against 295 s wall and 1,784 s summed before it. That host is about 3.2× slower than the container where task 214 recorded 75 s wall and 490 s summed (5,007 tests); the same post-214 tree runs in 242 s on the host. Compare a new figure only with one from the same machine. Later figures, and how to compare two trees on a noisy host, are in `docs/test-suite-timings.md`. Expensive per-test fixtures (an install, a first commit) come from `test/helpers/template.ts`, built once per file. Run a plugin script with `runScript` (`test/helpers/run-script.ts`), not `spawnSync("node", …)`; `run-script.test.ts` enforces it. Handler decisions are injected-callback
functions in core (e.g. `session-ipc.ts`); `ipc.ts` only supplies state and side effects.

## Commands

```bash
pnpm --filter maestro dev        # sandbox preflight, then electron-vite dev (HMR on the renderer)
pnpm --filter maestro check:sandbox   # just the preflight; prints the one-time AppArmor fix (see docs/installation.md)
pnpm --filter maestro build
pnpm --filter maestro typecheck  # both tsconfig projects
pnpm --filter maestro test       # test/ and test/core/ as one suite
pnpm --filter maestro lint       # ESLint via @repo/eslint-config; `pnpm lint` at the root runs every package plus the plugin's CJS scripts
pnpm --filter maestro build:plugin-libs   # after ANY edit under src/core/plugin-entries' graph
```
