# Question q046: 290-maestro-s-hooks-run-only-files-a-sandboxed-session-cannot-replace.md

- Task: 290-maestro-s-hooks-run-only-files-a-sandboxed-session-cannot-replace.md
- Question file: /tmp/claude-501/290-question-hook-source.md
- Written: 2026-12-16T15:41:51.803Z
- From session: containerized-workers-290

# Task 290: where Maestro's hooks run from when the plugin is installed

The ticket says "choose one": the protected installed copy, or the plugin's own hook registration. The user asked that you decide.

## Option A: plugin only (my recommendation)

When the plugin is installed, install and update remove Maestro's hooks from `.claude/settings.json`. The plugin's `hooks.json` then fires each hook once, from `${CLAUDE_PLUGIN_ROOT}`, which is the installed copy the sandbox cannot write (task 289's `protectedPluginCopy`).

- No machine path anywhere, and no `settings.local.json` entries.
- The plugin-copy stand-down becomes moot for projects that have the plugin.
- Projects with no plugin (desktop-app install only) keep today's `.claude/scripts` form, and the install says it is unprotected.

Cost: a hook change reaches a project only through a plugin version bump. That includes this repo's own sessions: testing a hook edit here needs a plugin update, not just `pnpm refresh:runtime`.

## Option B: protected copy in settings.local.json

Every hook is registered in the gitignored `settings.local.json`, with the absolute path of the protected installed copy, and the plugin's `hooks.json` stops firing them.

- Every checkout and task worktree needs its own local entries.
- A clone with no local file has no hooks.

## Also open, to confirm

Docker workers: does the worker container have the plugin installed (`installed_plugins.json` and the cache mounted)? If it does not, option A would leave a container with no hooks, unless the container keeps the `.claude/scripts` form (read-only mounts, so it can't be planted there). If you know, say so; otherwise @backend will find out.

## What I will assume without an answer

Option A, with the Docker container keeping whichever form its mounts support.
