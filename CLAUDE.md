# maestro (marketplace)

A Claude Code plugin marketplace (`.claude-plugin/marketplace.json`, plugins in `plugins/<name>/`) and a
pnpm/Turborepo monorepo: `apps/maestro` is the Electron app, `packages/*` its shared libraries,
`plugins/maestro/` the published runtime.

- `plugins/maestro/scripts/lib/*.cjs` are generated from `apps/maestro/src/core/`: never hand-edit them.
- Any change under `plugins/<name>/` bumps its `plugin.json` version (patch, unless the published surface
  grows). Before landing one, read `.claude/rules/plugin-publishing.md`.
- Before landing a change to `apps/maestro/src/core/`, `apps/maestro/test/` or `plugins/maestro/scripts/`,
  read `.claude/rules/sandbox-skipped-tests.md`: when the full run printed `SANDBOX SKIPS`,
  some paths need one extra test line from the user.
