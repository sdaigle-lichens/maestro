---
name: plugin-publishing
description: Invariants for everything published under plugins/<name>/.
paths:
  - "plugins/**"
  - "apps/maestro/src/core/**"
  - ".claude/scripts/**"
---

# Publishing invariants

- `plugins/<name>/` ships to **end users**: no `.claude/` directory, developer skill or architecture notes
  there. Those go in this repo's own `.claude/skills/`.
- `scripts/plugin-version-check.mjs` (in `just lint`, `just verify` and CI) fails a plugin change without a
  `plugin.json` version bump. Pick **minor** only for a new skill, agent, command or hook event, **patch**
  for everything else, `feat:` commits included. Table and examples: the `updating-maestro` skill.
- `plugins/maestro/scripts/lib/*.cjs` (except `maestro-tasks.cjs`) are **generated** from
  `apps/maestro/src/core/plugin-entries/*.ts` and what they import. Edit the TypeScript, then run
  `just plugin-libs`, or the hooks silently run stale code.
- After a plugin change is complete, before the review, run `pnpm --dir <worktree> refresh:runtime` for your
  own worktree (libs, `.claude/scripts/` mirrors, orchestrator, settings), and again only if a later fix
  changes plugin files or the merge turn conflicts in generated plugin files. A Docker worker runs it itself in its own worktree (`437`: settings skipped, and it asks for that line only when the run says `needs the host`). In a
  merge turn it runs whenever plugin files or their sources changed on either side. Another session that cannot run it
  asks for exactly that line, run on the host with `!`. Who to ask: a worker whose questions go to its manager files it as a `question` to the manager;
  any other worker in an epic with a manager reports it to the manager first;
  with no epic or no reachable manager, ask the user. Then run
  `pnpm --filter maestro exec vitest run test/core/parity.test.ts`. Never hand-merge bundle text. Details:
  the `plugin-libs-parity` skill.
- A `.js` hook script in `plugins/maestro/scripts/` is copied into projects as `.cjs`: never `require()` one
  by its `.js` name.
