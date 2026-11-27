# A containerized worker can create its task worktree, and its read-block override actually takes effect

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Second Docker trial of 183 (after 184 merged) stopped on two bugs in the Docker worker launcher.

**Worktree path pre-created by its own mount.** The launcher bind-mounts the task's sibling worktree path (`<repo>-task-NNN`) into the container so the worker can write there. Docker creates a missing bind-mount source as an empty directory, so by the time the worker runs the worktree command the path already exists, and the command refuses ("path ... already exists. It was NOT reused or overwritten"). Removing the folder on the host does not help: the running container keeps its mount. Empty leftovers from earlier runs (`maestro-task-176`, `maestro-task-177`) come from the same bug. Make a freshly launched containerized worker get its worktree on the first try: the worktree step must succeed when the path is the empty directory the launcher's mount produced (git worktree add accepts an existing empty directory), while still refusing a path holding real content or an existing worktree/branch, exactly as today. The launcher removes the worktree directory again on exit when it is still empty, so no empty folders accumulate. Decide whether the launcher should instead create the worktree on the host before `docker run`; pick one and say why in the report.

**Read-block override not winning.** 184 passes `--settings '{"permissions":{"blockReadsOutsideWorkingDirectories":false},"sandbox":{"enabled":false}}'` to the containerized claude, but a plain `ls -la /home/superadmin/gits/maestro-task-183` inside the container still prompted "Reads outside the working directories are blocked (permissions.blockReadsOutsideWorkingDirectories)". Find which settings source still sets it (project settings.json, the filtered settings.local.json copy, user settings in the image, managed settings, or whether `--settings` does not override this key) and make the container's value actually win, without changing the host's settings. Also address the startup warning `Deny rule Write(apps/maestro/scripts/check-worker-verify.sh) never matches · use Edit(...)` if it comes from a file Maestro writes.

Verify live where you can and say what was verified on a real container versus only in tests: the user runs Docker commands with `!` (the sandbox cannot reach Docker). Includes core logic in the worker runtime and the task-status worktree step, the generated libs and `.claude/scripts` mirrors (user runs `pnpm refresh:runtime`), tests, and a plugin patch bump. This task runs as a host worker since it fixes the Docker launcher itself.

## Acceptance criteria

- [ ] A containerized worker's worktree command succeeds when the worktree path is the empty directory created by the launcher's mount, and the worker works in that worktree
- [ ] The worktree command still refuses a path with content, an existing worktree, or an existing task branch
- [ ] The launcher leaves no empty `<repo>-task-NNN` directory behind after the container exits without creating a worktree
- [ ] Inside the container, a read outside the working directories (e.g. `ls` of the worktree path) does not prompt; the report names the settings source that was overriding and how it now wins
- [ ] Host settings and host behaviour are unchanged
- [ ] Tests cover the empty-mount-point case and the refusal cases; the full suite is green
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump, the generated libs are rebuilt and the .claude/scripts mirrors refreshed

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts (mounts, settings override, exit cleanup)
- plugins/maestro/scripts/maestro-task-status.cjs or its source (worktree step)
- worker image template if the override needs image-side settings
- generated libs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch); merges before 183, which rebases

## Blocked by

None — can start immediately
