# The epic manager closes a merged Docker worker's pane itself, because close-worker can read the host launch record from the manager's sandbox

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

After task 322 merged, `maestro-epic.cjs close-worker containerized-workers containerized-workers-322`, run from the sandboxed manager session, refused with: NOT closed ... the host launch record (or its folder, ~/.config/maestro/launches) exists but could not be read, so the merge cannot tell a Docker worker's task from a host one. The user had to stop the worker's session by hand (post-mortem p053). The same launch-record check passed when the user ran the merge outside the sandbox. Likely cause (assumed, unverified): the Bash sandbox denies reads under the user's home except listed folders, and the install/update adds the workers cache and worker-modules folders to sandbox.filesystem.allowRead/allowWrite but not the host launch-record folder that merge-trust reads.

First reproduce the refusal from a sandboxed session and confirm the cause; if it is something else, stop and report it before changing anything. Then make the manager able to close a merged Docker worker itself, keeping the trust rule intact: the manager's sandbox may READ the launch records but never write them (a worker or sandboxed session must not be able to forge a host or docker record). Preferred fix: the installer/update adds the launch-record folder to the project's sandbox allowRead only (as it does for the workers cache), and uninstall removes it. If that is not possible, move or mirror the record to a place the sandbox can already read and document why, without letting a container write it. Code, installer, tests, the developer skills that describe the launch record and the sandbox entries (installing-maestro, workers-and-landing, task-queue landing sub-concept, maestro-architecture as relevant) and the published install/update references are in scope, including messages in source code. Rebuild the generated plugin libs, bump plugins/maestro/.claude-plugin/plugin.json patch, and hand the user `pnpm --dir <worktree> refresh:runtime` once, then run the parity test.

## Acceptance criteria

- [ ] The done report states the confirmed cause of the refusal, reproduced from a sandboxed session (or stops and reports a different cause before any change).
- [ ] After the project is updated, close-worker run from a sandboxed manager session closes a merged Docker worker's recorded pane; a test proves the sandbox entry is written by install/update and removed by uninstall.
- [ ] The sandbox gets read access to the launch records only, never write access; a test proves no write entry is added for them.
- [ ] A missing launch record, or one that says host, still makes close-worker refuse; existing tests for these stay green.
- [ ] In a project not updated since, the NOT closed message names /maestro-update (or the exact apply command) as the fix instead of only asking the user to stop the session.
- [ ] The plugin libs are rebuilt, plugin.json gets a patch bump above main's version at the merge turn, the user runs the refresh once and the parity test passes; the full verification is the landing run.

## Touched surfaces

- apps/maestro/src/core/merge-trust.ts, worker-delivery.ts (closeWorkerPane), epics.ts
- the installer / sandbox-allow sources (maestro-sandbox-allow, install and uninstall entries)
- generated plugins/maestro/scripts/lib/*.cjs and their .claude/scripts mirrors (via pnpm refresh:runtime)
- plugins/maestro/skills/maestro-install/references/sandbox.md, maestro-update and maestro-uninstall skills as relevant
- .claude/skills/installing-maestro, workers-and-landing, task-queue sub-concepts as relevant
- plugins/maestro/.claude-plugin/plugin.json (version)
- tests under apps/maestro/test/core/
- 326 is blocked by this task (both change worker-delivery.ts); parallel OK with 324 and 325: whichever merges second brings main in, rebuilds the libs, re-bumps the patch and runs the parity test

## Blocked by

None — can start immediately
