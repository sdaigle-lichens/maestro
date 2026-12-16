# Report r242: 290-maestro-s-hooks-run-only-files-a-sandboxed-session-cannot-replace.md

- Task: 290-maestro-s-hooks-run-only-files-a-sandboxed-session-cannot-replace.md
- Written: 2026-12-16T18:50:59.335Z
- From session: containerized-workers-290

# 290 report: Maestro's hooks run only files a sandboxed session cannot replace

## Outcome

Done on `task-290`, commit fe0405d9 (base 371f30c7). The success path is complete: @backend, manager review (m066 on-track), @test, @reviewer SUCCESS, @scribe. Merge turn requested.

## Verified

- On fe0405d9's tree (before commit):
  - `just typecheck`: green;
  - `just check` and lint on the changed files: green;
  - `parity.test.ts`: 44/44 after the user's `pnpm --dir <worktree> refresh:runtime`;
  - affected tests: 411/412.
- The one failure: `run-script.test.ts > maestro-sandbox-allow.cjs`. The two runs differ only in a `spawnSync … ENOENT` message, which names `node` in one and `process.execPath` (Homebrew node 25.8.2) in the other. The reviewer confirmed it is host-specific and was there before 290: the files are unchanged by this task. It may show up in the `tested` run on this host.
- Full verification left to the landing (the merge-turn `tested` run).

## What changed

- **Option A (q046).** `hookDelivery()` (new `core/hook-delivery.ts`) decides "protected":
  - 289's protected copy;
  - a scope that applies to this project;
  - enabled in `enabledPlugins`;
  - its `hooks.json` delivers every hook.

  When protected, both installers remove Maestro's hooks from `settings.json` and `settings.local.json`, and the project's own hooks are kept. Otherwise the `.claude/scripts` form stays, with `hooksWhy`. The summary and report fields are `hooksProtected`, `hooksDelivery`, `hooksWhy`, `hooksMigrated` and `oldFormWorktrees`. Uninstall removes both forms. This repo's `.claude/settings.json` now carries no Maestro hooks and no machine path.
- **Stand-down.** The plugin copy now stands down only on the session's own absolute `CLAUDE_PROJECT_DIR` settings, matched by whole script name, with the twin file present. The payload cwd's settings never count.
- **Docker.** The image's plugin folder is writable by the worker, so the container's hooks are registered through `--settings` as absolute `<repoRoot>/.claude/scripts/*.cjs` paths, plus `MAESTRO_WORKER_HOOKS=project`, and the mounted `settings.json` copy is stripped of Maestro's hooks. **The container's protection comes from the read-only mount, not from the plugin copy.** Containerized workers started before this merge keep the old hook form until they are relaunched.
- **Plugin-behind warning (manager direction).** The heartbeat compares the plugin's `plugin.json` with `maestro.json` `runtimeVersion` and prints one message ("update the plugin with /plugin, then /reload-plugins"). It warns only. Older, equal and newer are tested. Limits:
  - an edit without a version bump is not detected;
  - running sessions and workers keep their old hooks until a reload or restart;
  - a Docker image keeps its build-time plugin version until it is rebuilt;
  - a plugin older than this check can't warn.
- Plugin 0.16.93 (patch). Libs rebuilt, mirrors refreshed, concept skills updated and stamped.

## Owed host checks (acceptance items 1 and 5)

Both need plugin 0.16.93 actually installed, so they can only run after the merge and a plugin update:
1. A real-sandbox probe, before and after: a script planted at the hook path (by renaming a parent folder), and another repository as the working directory.
2. Hooks firing inside a Docker worker container.

## Guard-design adversarial review

12 findings. Fixed:
- cwd-based stand-down;
- the replaceable project form for protected installs;
- the container's writable plugin folder;
- the old form resolving into the container's worktree;
- scope and enabled state ignored;
- substring matching.

Listed:
- `MAESTRO_WORKER_HOOKS` forgeable through a writable settings env block (out of scope);
- stale plugin (partly covered by the warning);
- a same-named plugin from another marketplace;
- main's `settings.local.json` merged into worktrees;
- old-form task worktrees until updated;
- a container with no `.claude/scripts` falls back to the writable plugin copy;
- one missing plugin hook keeps the whole project on the project form.

Still unprotected (documented): a writable settings file, the project's own hooks, the herdr opt-in.

## Reviewer warnings (not blockers)

- Accepted cost: a hook change in this repo reaches its sessions only after a plugin update.
- A clone without the plugin gets no Maestro hooks from the tracked `settings.json` until it installs, and that install writes the project form back into the tracked file.
- `maestro-install.js` writes the migrated settings without an atomic write.
- An install record with no scope is treated as user scope.
- In the container, the three guards and session-cleanup fire twice, as before 290.

## Post-mortem

p032 to p035 recorded: the recorded manager was not live; a `!` worktree command was printed for a pre-made worktree; `mark-task-done` in the plan blocked `done`; the concept-skill stamp was blocked by the sandbox.

## Suggested ticket changes

- A follow-up to make `run-script.test.ts` independent of the node binary path.
- A follow-up for the atomic settings write in `maestro-install.js`.
