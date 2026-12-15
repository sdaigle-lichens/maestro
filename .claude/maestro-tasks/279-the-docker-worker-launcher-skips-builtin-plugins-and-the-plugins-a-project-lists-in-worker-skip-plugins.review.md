# 279 — direction brief (round 1)

## Goal

The Docker worker image leaves out `@builtin` plugins and the plugins a project lists in the new
`worker_skip_plugins` setting of `.claude/maestro.json`. They are not pinned, copied, enabled in the
image's user settings, probed, reported missing or counted in the image tag. The setting is
validated, and the `/maestro` page shows and edits it.

## Deviations

- @frontend wrote no renderer test for the new card, because its agent rules forbid tests. The test
  goes to @test, the next step on the success path.
- The list itself is not a tag input. The tag follows only what the image carries, so an id that no
  settings file enables does not change the tag (this matches the ticket's criterion).

## Decisions

- Any id ending in `@builtin` is dropped before pinning, inside `gatherImageSpec`/`pinPlugins`.
  Host check (read-only, no `claude` probe): `~/.claude/settings.json` lists two `@builtin` ids in
  `enabledPlugins`, both set to `false`. `installed_plugins.json` has none, so the ticket's
  assumption holds.
- Validation: the value must be a list of `name@marketplace` strings, and `maestro@<any marketplace>`
  is refused. Every refusal names `worker_skip_plugins`, and ids that are not enabled are ignored.
- The config model adds a `worker-skip-plugins` slice and IPC calls to read it
  (`data:worker-skip-plugins`) and set it (`project:worker-skip-plugins:set`), following the
  worker-services card pattern.
- Plugin version 0.16.81 → 0.16.82 (patch). The libs were rebuilt and `refresh:runtime` was run by
  the user, so the parity test passes.
- Not handled: the project's own `.claude/settings.json` is still mounted as is and may enable a
  skipped plugin inside the container. How the container's Claude Code reacts is part of the user's
  host image-build check.

## Touches

- `apps/maestro/src/core/worker-runtime.ts`, `types.ts`, `config.ts`, `contracts.ts`, `index.ts`,
  `plugin-entries/maestro-worker-runtime.ts`
- `apps/maestro/src/main/ipc.ts`, `shared/ipc.ts`, `preload/index.ts`
- `apps/maestro/src/renderer/src/routes/maestro.tsx` (new Skipped worker plugins card)
- `plugins/maestro/scripts/maestro-worker-runtime.cjs`, `scripts/lib/*.cjs` (generated),
  `.claude/scripts` mirrors, `plugins/maestro/.claude-plugin/plugin.json`
- `apps/maestro/test/core/worker-skip-plugins-279.test.ts` (new)
- Docs (`maestro-architecture`, plugin docs): still to do by @scribe

## Sibling impact

Task 256 also touches `worker-runtime.ts` and `plugin.json`. Whichever merges second rebases and
bumps the version again, as the ticket says.

## Questions

None.

## Commit stop (after test, reviewer and scribe)

Commit on `task-279` in the worktree `/home/superadmin/gits/maestro-task-279`, on top of `6b154bdd`.

Proposed message:

```
feat(maestro): worker image skips @builtin plugins and worker_skip_plugins (279)

The Docker worker launcher no longer pins, copies, enables or reports missing
@builtin plugins, or the plugins a project lists in the new worker_skip_plugins
setting of .claude/maestro.json. The setting is validated (a malformed value or
the maestro plugin is refused, ids that are not enabled are ignored), feeds the
image tag only through what the image carries, and is shown and saved on the
/maestro page. Libs and .claude/scripts mirrors are refreshed, the plugin is
bumped to 0.16.82, and the architecture, worker and plugin docs are updated.
```

Files staged by path (30): the source under `apps/maestro/src/` (core, main, preload, shared,
renderer `maestro.tsx`), the two new tests `apps/maestro/test/{core,renderer}/worker-skip-plugins-279.test.ts`,
the plugin script, its generated libs and `plugin.json`, `herdr.md`, the `.claude/scripts` mirrors, the
updated skills and their `scribe-output/*.ast.json`, and `.claude/maestro.json`.

Side effects of `pnpm refresh:runtime` (not ticket scope, included because the refresh wrote them):
`.claude/maestro.json` `runtimeVersion` 0.16.82 plus two seeded report routes (`frontend/reviewer`,
`scribe/frontend`), and their new files `.claude/handoffs/frontend/reviewer.md` and
`.claude/handoffs/scribe/frontend.md`.

Verified at this point: the type check, lint, the Prettier check, 140 affected tests (the core and
renderer worker-skip-plugins tests, worker-runtime) and the parity test (44/44) are green. The full
verification is left to the landing: it runs in the merge turn, after the handed default-branch commit
is merged in, where the plugin version is also re-bumped above main's.

## Merge stop

Merge `task-279` at `4d42caeba5b7` into `main` (at `6b154bdd`, 0 commits behind, merges clean,
`--no-ff`). The full verification `pnpm verify` is green on 4d42caeb: `tested` recorded it, and the log
is `.claude/logs/verify-20261215T021941.log`. The merged code is identical, so the merge should print
`VERIFY SKIPPED`. No re-bump is needed: main is at 0.16.81 and the branch is at 0.16.82.

Merge plan (`merge-plan` READY): one step, `maestro-task-status.cjs merge 279-…md`. The sandbox blocks
it, so the user runs it as a `!` command. The bookkeeping files (epic inbox entries m058, r206 and r207,
the epic's `state.json` and `post-mortem.json`, this review file and `status.json`) are committed by the
merge itself. After the merge it removes the worktree and deletes the branch.

Known gap: the project's own `.claude/settings.json` is mounted into the container as is, so it can
still enable a skipped plugin there. Host check for the user: build the image with a skipped plugin and
confirm it is absent from `~/.claude/plugins/cache` and from `~/.claude/settings.json` in the image.
