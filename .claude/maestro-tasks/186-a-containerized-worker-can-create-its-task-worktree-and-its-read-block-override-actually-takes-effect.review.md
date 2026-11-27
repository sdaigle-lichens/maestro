# Direction check: task 186

## Goal
A containerized worker gets its task worktree on the first try, leaves no empty worktree folder behind, and no longer prompts on reads of its worktree.

## Deviations
- Read block: `ls` and other read-only commands should no longer prompt, but the Read tool or an input redirect on a path outside the repo and worktree may still prompt, depending on permission mode. No `Read(//**)` allow rule was added, because it would also cover `/proc`, where the worker token is visible. If the acceptance criterion means every outside read by any tool, it is only partly met.
- The `Write(apps/maestro/scripts/check-worker-verify.sh)` startup warning is not fixed: no Maestro code writes that rule. It is in the user's own `settings.local.json`, which was not edited.
- Nothing is verified on real Docker. Behaviour is covered by tests only; the no-prompt claim rests on the Claude Code docs.

## Decisions
- The worktree is still created inside the container, not on the host: the step also moves the container session's state, keyed on a session id the launcher does not know. The launcher creates the empty mount point itself, as the host user.
- The empty directory is accepted only when `MAESTRO_WORKER_RUNTIME=docker`; host sessions refuse as before. In the container the worktree add uses `--no-track` because `.git/config` is read-only.
- The launcher removes the mount point if it is still empty, also on SIGHUP, SIGINT and SIGTERM. A directory that already existed is kept when docker exits 125 (it may belong to a running worker).
- Read block source: the mounted copy of `settings.local.json`. Per the docs, `true` from any scope wins, so the `--settings` `false` could not override it. The key is now removed from the mounted copies (`settings.json` only if it sets it); host files are unchanged.
- `--settings` now adds the task worktree to `additionalDirectories` and keeps the sandbox off.

## Touches
- apps/maestro/src/core/worker-runtime.ts
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- plugins/maestro/scripts/maestro-worker-runtime.cjs
- plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs and maestro-epic.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json (patch, 0.15.19)
- Tests: worker-runtime, worker-runtime-cli, worktree-isolation
- Still needed: `pnpm refresh:runtime` for the `.claude/scripts` mirrors (3 tests fail until then)

## Sibling impact
- 183 rebases on this. Its Docker trial runs the main checkout's scripts, so it must follow the merge, the refresh, the plugin update and an image rebuild.
- A project that commits the read-block key in `settings.json` would see that file as modified inside the container.
- `blockWritesOutsideWorkingDirectories` follows the same any-scope rule and was not changed.

## Questions
- Is the partial read coverage (shell read commands yes, Read tool on unrelated paths maybe not) acceptable for this ticket?
