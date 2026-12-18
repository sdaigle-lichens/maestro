---
name: plugin-publishing
description: Invariants for everything under plugins/<name>/ — it ships to that plugin's end users, not to developers of this repo.
---

# Publishing invariants

- Everything under `plugins/<name>/` ships to that plugin's **end users**. Never add a `.claude/`
  directory, a developer-facing skill, or architecture notes here — that belongs in this repo's own
  `.claude/skills/`.
- **Every change under `plugins/<name>/` bumps that plugin's `.claude-plugin/plugin.json`
  `version`.** No exceptions, including a change to a single script's behaviour. Bump **minor** only
  when the published surface grows (a new skill, agent, command, or hook event) and **patch** for
  everything else, including behaviour changes and commits labelled `feat:` — nothing reads the
  magnitude, so there is never a reason to inflate one. `.claude/skills/updating-maestro/` has the
  table and the worked examples.
- `plugins/maestro/scripts/lib/*.cjs` (except `maestro-tasks.cjs`) are **generated** from
  `apps/maestro/src/core/plugin-entries/*.ts`. Never hand-edit them — edit the TypeScript source and
  run `pnpm --filter maestro build:plugin-libs`.
- After a plugin change, refresh this repo's tracked copies with the one command `pnpm refresh:runtime`
  (rebuilds the libs, copies every changed lib and plugin script over its `.claude/scripts/` mirror,
  re-syncs the rendered orchestrator's HANDOFFS and STEPS, merges the `.claude/settings.json` hooks, then
  strips the Maestro hook registrations from that file again (`353`: this repo runs its hooks from the plugin;
  the install's other settings edits stay); idempotent). A sandboxed agent cannot write those paths: it hands the user exactly
  `! pnpm refresh:runtime`. `maestro-render-orchestrator.cjs` alone does NOT refresh STEPS. Then prove
  parity with `pnpm --filter maestro exec vitest run test/core/parity.test.ts` — it checks every
  `.claude/scripts/` asset in `runtimeAssets()` and the STEPS region, and names the command. The mirrors stay
  tracked on purpose; when two branches both rebuild a lib, `maestro-task-status.cjs merge` names the
  resolution (rebuild, copy, parity test) instead of leaving a hand-merge of bundle text.
- A hook script committed as `.js` under `plugins/maestro/scripts/` is copied into a project as
  `.cjs`. Never write `require()` in one assuming it keeps its `.js` extension at runtime.
