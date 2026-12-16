# Maestro's hooks run only files a sandboxed session cannot replace

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Claude Code runs hooks outside the Bash sandbox. A project-local Maestro install registers about 25 of them in `.claude/settings.json` as `node "$(git rev-parse --show-toplevel || echo $CLAUDE_PROJECT_DIR)/.claude/scripts/maestro-*.cjs"`. So a sandboxed session that gets its own file to that path has it run unsandboxed on the next tool call: by replacing the script (renaming a writable parent folder), or by moving into another repository, whose own `.claude/scripts` the command then resolves to. The blocking task protects commands excluded from the sandbox; this one gives Maestro's hooks the same protection, using the same protected installed copy and the same way of finding it.

Maestro's registered hooks run from that protected copy, or are left to the plugin's own hook registration where the plugin is installed; choose one and keep a single firing per event (today, when both register a hook, one is arbitrated to win). `.claude/settings.json` is tracked and shared, so it must not gain a machine-specific path. Projects with no installed plugin (an install made only by the desktop app) keep working: either give them a protected copy or keep today's form and tell the user it is unprotected. /maestro-update migrates existing installs, task worktrees included; uninstall removes both forms. Hooks inside a Docker worker's container must keep working with its read-only mounts.

Not Maestro's to fix, to be reported in the docs: a session that can write `.claude/settings.json` itself, a project's own non-Maestro hooks, and the herdr opt-in, which is already a full sandbox escape.

This is security code: run the guard-design skill, including its adversarial review first. It is code (hook registration and installer, in the plugin and the desktop app's core), tests, published skill text, docs and a patch bump of the maestro plugin.

## Acceptance criteria

- [ ] A report from the user's host run under Claude Code's real sandbox shows, before and after, a script planted at the hook's path (by renaming a parent folder) and another repository as working directory; after the change neither planted file runs
- [ ] Tests: no Maestro hook registration resolves its script from the working directory's git root or another sandbox-writable folder when the plugin is installed, and each hook still fires exactly once per event
- [ ] Tests: a project with no installed plugin still has working hooks, and the install or update output says whether they are protected
- [ ] Tests: update migrates an existing install without duplicating hooks or touching the project's own hooks, lists task worktrees still on the old form, and uninstall removes both forms
- [ ] Hooks still fire in a Docker worker's container (a test where possible, otherwise a host check in the done report)
- [ ] `.claude/settings.json` contains no machine-specific path
- [ ] Docs list what remains unprotected: a writable settings file, the project's own hooks, the herdr opt-in
- [ ] The guard-design adversarial review is done and its findings are fixed or listed
- [ ] Plugin libs rebuilt, mirrors refreshed (the user runs pnpm refresh:runtime), parity test green, maestro plugin patch bump, just verify green

## Touched surfaces

- apps/maestro/src/core/install.ts (hook registration) and tests; plugins/maestro/scripts/maestro-install.js; plugins/maestro/hooks/
- .claude/settings.json (hooks, through pnpm refresh:runtime)
- plugins/maestro/skills/{maestro-install,maestro-update,maestro-uninstall}/ and their references
- .claude/skills/{installing-maestro,updating-maestro,maestro-architecture}
- plugins/maestro/scripts/lib/*.cjs (generated) and mirrors; plugins/maestro/.claude-plugin/plugin.json (version, patch)
- task 275 may register a new hook: whichever merges second moves or registers it in the new form

## Blocked by

- `289-a-command-excluded-from-the-sandbox-never-runs-a-file-or-project-command-a-sandboxed-session-could-write.md`

## Manager direction

2026-12-16, added with the user's approval. Under option A (q046), the installed plugin copy is the only copy of the hooks, so a stale plugin silently runs old hook code. On 2026-12-16 this machine ran 0.16.89 while the repo was on 0.16.92.

- When a session starts and the installed maestro plugin running the hooks is older than the version this project expects, print one warning. It names both versions and the fix: update the plugin with `/plugin`, then `/reload-plugins`.
- The agents choose where the expected version comes from: the project's install stamp, or this repo's `plugins/maestro/.claude-plugin/plugin.json`.
- Warn only, never block.
- Test the older, equal and newer cases.
- The done report states the limits:
  - An edit without a version bump is not detected.
  - Running sessions and workers keep the old hooks until a reload or restart.
  - A Docker image keeps its build-time plugin version until it is rebuilt.
  - A plugin older than this check cannot warn.

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q046 (2026-12-16T15:46:19.047Z)

Question:

> # Task 290: where Maestro's hooks run from when the plugin is installed
>
> The ticket says "choose one": the protected installed copy, or the plugin's own hook registration. The user asked that you decide.
>
> ## Option A: plugin only (my recommendation)
>
> When the plugin is installed, install and update remove Maestro's hooks from `.claude/settings.json`. The plugin's `hooks.json` then fires each hook once, from `${CLAUDE_PLUGIN_ROOT}`, which is the installed copy the sandbox cannot write (task 289's `protectedPluginCopy`).
>
> - No machine path anywhere, and no `settings.local.json` entries.
> - The plugin-copy stand-down becomes moot for projects that have the plugin.
> - Projects with no plugin (desktop-app install only) keep today's `.claude/scripts` form, and the install says it is unprotected.
>
> Cost: a hook change reaches a project only through a plugin version bump. That includes this repo's own sessions: testing a hook edit here needs a plugin update, not just `pnpm refresh:runtime`.
>
> ## Option B: protected copy in settings.local.json
>
> Every hook is registered in the gitignored `settings.local.json`, with the absolute path of the protected installed copy, and the plugin's `hooks.json` stops firing them.
>
> - Every checkout and task worktree needs its own local entries.
> - A clone with no local file has no hooks.
>
> ## Also open, to confirm
>
> Docker workers: does the worker container have the plugin installed (`installed_plugins.json` and the cache mounted)? If it does not, option A would leave a container with no hooks, unless the container keeps the `.claude/scripts` form (read-only mounts, so it can't be planted there). If you know, say so; otherwise @backend will find out.
>
> ## What I will assume without an answer
>
> Option A, with the Docker container keeping whichever form its mounts support.

Answer:

> Option A: plugin only. Go ahead.
>
> - When the plugin is installed, install and /maestro-update remove Maestro's hooks from `.claude/settings.json`, and the plugin's `hooks.json` fires each hook once from the installed copy. No machine path, no settings.local.json hook entries. Uninstall still removes both forms.
> - Projects with no plugin keep the `.claude/scripts` form, and the install says it is unprotected (as the ticket allows).
> - The cost you flagged is accepted. A hook change in this repo reaches its own sessions only after a plugin update. Say so in the done report and in the updating-maestro / maestro-architecture docs you touch.
>
> Docker: the worker image installs the plugins pinned to the host versions (EPIC scope: "per-project worker image (plugins pinned to host versions, hook deps ...)", and the launcher overlays a settings.local.json without hooks). So option A should give the container its hooks from the image's plugin copy. That is the EPIC's design, not a live check: @backend confirms that plugin hooks fire in the container, and that the container session cannot write the image's plugin folder. If they don't fire, keep the `.claude/scripts` form inside the container (read-only mounts) and say so in the report. Acceptance item "Hooks still fire in a Docker worker's container" stays required either way.
