# The Docker worker launcher skips @builtin plugins and the plugins a project lists in worker_skip_plugins

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The Docker worker launcher builds the worker image from every plugin enabled in the project's .claude/settings.json and settings.local.json and in the user's ~/.claude/settings.json: it pins each one to its host install (installed_plugins.json), copies its files and marketplace into the image, enables the user-scope ones in the image's own user settings, and refuses to launch when an enabled plugin has no host install or its files are gone (checked in worker-runtime.ts: gatherImageSpec, pinPlugins, the missing list and missingPluginMessage).

Two changes. (1) Plugins whose id ends in `@builtin` are never pinned, copied, enabled in the image's user settings or reported missing: the container's Claude Code ships them itself. Assumed, unverified: @builtin ids appear in enabledPlugins with no installed_plugins.json entry, so today they would land in the missing list; confirm on a real host settings file (with a throwaway HOME for any probe) and record what you found. (2) A new optional project setting `worker_skip_plugins` in .claude/maestro.json, a list of plugin ids (`name@marketplace`), names plugins the worker does not need (UI mods, themes, tools only the user's host session uses). The launcher leaves them out of the image the same way, so they also never cause a refusal and no longer change the image tag. Validate the setting like the other worker settings (worker_image, worker_runtime): a malformed value is refused with a clear message, an id that is not enabled anywhere is ignored, and skipping a plugin the workflow needs (the maestro plugin itself) is refused. Show and edit the setting on the app's /maestro page beside the other worker settings, through the config model the page already uses.

The image tag must change when the skip list changes what the image carries, and stay the same when it does not. Includes source in the worker runtime and its generated plugin lib plus the .claude/scripts mirror (rebuild the libs, then `pnpm refresh:runtime`, or hand the user `! pnpm refresh:runtime` from a sandbox), the config model and the /maestro page, tests, the maestro-architecture and plugin docs that describe what the image carries, and a patch bump of the maestro plugin's version. A real image build that proves a skipped plugin is absent is a host check for the user.

## Acceptance criteria

- [ ] An enabled `@builtin` plugin is not copied into the image, not enabled in its user settings, and never makes the launcher refuse; a test covers a settings file that enables one
- [ ] A plugin listed in worker_skip_plugins is left out of the image the same way, and an enabled plugin with no host install that is listed there no longer causes a refusal
- [ ] A malformed worker_skip_plugins value, or one that lists the maestro plugin, is refused with a message naming the setting
- [ ] The image tag changes when the skip list removes a plugin the image carried, and is unchanged when it lists only plugins that are not enabled
- [ ] The /maestro page shows and saves worker_skip_plugins
- [ ] The libs are rebuilt and the parity test passes; the plugin version is bumped (patch); maestro-architecture and the plugin docs say what the image skips
- [ ] The report records whether @builtin ids really appear in host settings, and hands the user a real image build check

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (gatherImageSpec, pinPlugins, image tag)
- plugins/maestro/scripts/lib (generated) and .claude/scripts mirrors via pnpm refresh:runtime
- maestro.json config model (types, validation) and the /maestro page renderer
- apps/maestro/test/core worker-runtime tests
- .claude/skills/maestro-architecture and plugin docs
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 256 (also touches worker-runtime.ts and plugin.json): whichever merges second rebases and re-bumps

## Blocked by

None — can start immediately
