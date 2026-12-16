# 290: direction brief (manager review, round 1)

## Goal

When the maestro plugin is installed and its copy is protected, Maestro's hooks run only from the plugin's `hooks.json` (Option A, q046). Install and update remove Maestro's hooks from `settings.json` and `settings.local.json`. Projects without the plugin keep the `.claude/scripts` form, and the install says why they are unprotected. A session-start warning fires when the installed plugin is older than the project expects.

## Deviations

1. **Docker: the container does NOT use the plugin's hooks.** @backend found that the image's plugin folder is writable by the container session, which breaks the condition your answer set. So, when the project has `.claude/scripts`, the launcher:
   - registers the hooks with `--settings` as absolute `node '<repoRoot>/.claude/scripts/<x>.cjs'` paths on the read-only main-checkout mount;
   - sets `MAESTRO_WORKER_HOOKS=project`, so the plugin copies stand down;
   - mounts a copy of `settings.json` without Maestro's hooks, so the old relative form cannot resolve into the writable worktree.

   That is the fallback you allowed ("keep the `.claude/scripts` form inside the container"), reached for a different reason than "they don't fire": they do fire, but they are replaceable.
2. **The stand-down rule is tightened.** The plugin copy now stands down only on the session's own absolute `CLAUDE_PROJECT_DIR` settings, matched by the script's whole name, with the twin file present. Before, another repository's `settings.json` in the payload cwd could silence the plugin's hooks.

## Decisions

- "Protected" is decided by `hookDelivery()` (new `core/hook-delivery.ts`). All of these must hold:
  - 289's `protectedPluginCopy` accepts the copy;
  - the install is user scope, or project scope for this project;
  - `enabledPlugins` has maestro enabled;
  - the plugin's `hooks.json` registers every `HOOK_REGISTRATIONS` hook.

  If any fails, the project form stays, with `hooksWhy`.
- The version warning compares the plugin's own `plugin.json` version with `maestro.json` `runtimeVersion` (the install stamp). It is printed once by the plugin's heartbeat hook (the `.js` copy only) and never blocks. The four limits you named are recorded.
- Old-form task worktrees are listed (`oldFormWorktrees`), not migrated in place.
- Patch bump to 0.16.93.

## Touches

- core: new `hook-delivery.ts`; `hook-arbitration.ts`, `install.ts`, `uninstall.ts`, `contracts.ts`, `protected-plugin.ts`, `runtime-version.ts`, `worker-runtime.ts`
- plugin entries: `maestro-session`, `maestro-skill-availability`, `maestro-worker-runtime`
- renderer: install report card, `/maestro` route
- plugin scripts: `maestro-install.js`, `maestro-session-heartbeat.js`, `maestro-worker-runtime.cjs`; libs regenerated
- published skills: maestro-install (and `references/sandbox.md`), maestro-update, maestro-uninstall
- tests: new `hook-delivery-290.test.ts`, plus updates to existing tests

## Sibling impact

- Worker launcher behaviour changes (absolute read-only hook paths, a new env var): this affects every containerized worker started after this lands. Workers that are already running keep the old hooks.
- Task 275's hand-back gate is registered through the same path; no separate move is needed.
- In this repo, once the plugin is installed, a hook edit reaches its own sessions only after a plugin update (the cost accepted in q046).

## Verified

- Commit: none yet. The work is uncommitted in the task-290 worktree, on top of 371f30c7.
- Run by @backend: `pnpm --filter maestro check`, the maestro lint plus the root eslint over the plugin scripts, `just typecheck`, and 19 affected test files, including the new `hook-delivery-290.test.ts`. All pass.
- Parity test: 2 failures, both expected. The `.claude/scripts` mirrors stay stale until the user runs `pnpm refresh:runtime`. This is not a code defect.
- Full verification left to the landing.

## Fallback to human review

The recorded manager session `maestro-mgr-5b912015` is not live in ListAgents, so this stop falls back to a human review. The brief is also sent to `maestro-cc`, which answered q046 for this epic. A manager verdict recorded for m066 replaces this human review.

Decided by the manager's verdict m066: on-track, from `maestro-cc`, which now manages the epic. The pending human review was withdrawn before the user answered.

## Questions

- Is deviation 1 acceptable: Docker keeps project copies on the read-only mount instead of the image's writable plugin copy?
