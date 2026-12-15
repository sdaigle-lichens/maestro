# Report r207: 279-the-docker-worker-launcher-skips-builtin-plugins-and-the-plugins-a-project-lists-in-worker-skip-plugins.md

- Task: 279-the-docker-worker-launcher-skips-builtin-plugins-and-the-plugins-a-project-lists-in-worker-skip-plugins.md
- Written: 2026-12-15T02:13:44.067Z
- From session: containerized-workers-279

# 279 report: the worker image skips @builtin plugins and worker_skip_plugins

## Outcome

Done and committed on `task-279`: commit 4d42caeba5b7 (on top of 6b154bdd). Waiting for the merge turn.

- **@builtin plugins:** `gatherImageSpec` and `pinPlugins` drop every `@builtin` id. Such a plugin is
  never pinned, copied, enabled in the image's user settings, probed, reported missing or counted in
  the tag.
- **`worker_skip_plugins`:** a new optional setting in `.claude/maestro.json`, a list of
  `name@marketplace` ids, left out of the image the same way. A malformed value or `maestro@<any>` is
  refused with a message naming the setting. An id that is not enabled is ignored. The tag changes only
  when what the image carries changes.
- **App:** a config slice, the IPC calls `data:worker-skip-plugins` and
  `project:worker-skip-plugins:set`, and a "Skipped worker plugins" card on `/maestro`.
- **Plugin:** the launcher script passes the setting at both `gatherImageSpec` call sites. The libs
  were rebuilt and the mirrors refreshed by the user, and the plugin is at 0.16.82 (patch).
- **Docs:** `maestro-architecture`, `workers-and-landing` (`container.md`), `maestro-config-model` and
  the published `herdr.md`.

## Verified on 4d42caeb

- type check, `just lint`, `just check` (Prettier): green
- affected tests: green. `test/core/worker-skip-plugins-279.test.ts`,
  `test/renderer/worker-skip-plugins-279.test.ts`, `worker-runtime`, `worker-image-262` and
  `worker-services` 287 ran across the runs (140 in the reviewer's run).
- `test/core/parity.test.ts`: 44/44 green

Full verification left to the landing (the `tested` run in the merge turn).

## Findings

- **@builtin on a real host:** `~/.claude/settings.json` lists `cc-plugin-tips@builtin` and
  `cc-plugin-plugin-authoring@builtin` in `enabledPlugins`, both `false`. `installed_plugins.json` has
  no `@builtin` entry. The assumption holds: an enabled one would have landed in the missing list
  before this change. Checked by reading files only; no `claude` probe was run.
- **Known gap:** the project's own `.claude/settings.json` is mounted into the container as is, so it
  can still enable a skipped plugin there. The docs say so.
- **Host check for the user:** list a plugin in `worker_skip_plugins`, run
  `node .claude/scripts/maestro-worker-runtime.cjs image` (the tag should change), then run
  `docker run --rm --entrypoint sh <tag> -c 'ls ~/.claude/plugins/cache; cat ~/.claude/settings.json'`.
  The plugin should be absent from both.
- **In the commit but outside the ticket:** side effects of the refresh. In `.claude/maestro.json`,
  `runtimeVersion` 0.16.82 and two seeded report routes (`frontend/reviewer`, `scribe/frontend`), plus
  their `.claude/handoffs/` files.
- **Reviewer warning:** one launcher test checks only for a non-zero exit, not the message.

## Landing notes

The landing rule: merge the handed default-branch commit, then bump `plugin.json` above main's version
at that point (285 and 287 are merged on the same surfaces). Task 283 merges after this one.

## Post-mortem

None. The only snag was a leftover `.git/config.lock` placeholder, which the user removed.

## Suggested ticket changes

None.
