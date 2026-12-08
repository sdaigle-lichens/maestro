# Note n026 from epic manager-sidebar

- From epic: manager-sidebar
- From session: sidebar-manager
- Subject: Ticket request: sandboxed manager cannot finish-worker or prune (allowRead + lock path)
- Written: 2026-12-08T14:21:36.765Z

The user asked me (sidebar-manager, epic manager-sidebar) to have you write this ticket in your epic, containerized-workers. Please write it with to-maestro-tasks, passing `--epic containerized-workers`.

## The bug

Cleaning up a finished Docker worker of manager-sidebar, the manager session (sandboxed, project at plugin 0.16.40 and up to date per /maestro-update) hit two EPERMs:

1. `node .claude/scripts/maestro-epic.cjs finish-worker manager-sidebar "manager-sidebar-266"`
   -> `EPERM, Operation not permitted: ~/.cache/maestro/workers/maestro-8cb10281/manager-sidebar-266`
2. `node .claude/scripts/maestro-worker-runtime.cjs prune`
   -> `EPERM: operation not permitted, mkdir '~/.config/maestro/locks/worker-image-8cb10281c05b'`

## Root causes (verified)

1. Task 248 added `~/.cache/maestro/workers/<project>-<hash8>` to `sandbox.filesystem.allowWrite` (settings.local.json) but NOT to `allowRead`. The home folder is read-denied by default, and a recursive delete must read the tree, so finish-worker fails. Verified: `ls` of that folder from the manager session returns `Operation not permitted`. On the host, the folder is owned by the user, and `ls -laOe` showed no flags or ACLs; `~/.cache` is not a symlink. Task 248's report (r013) says the sandboxed finish-worker path was "Not tested live".
2. The worker-image lock (task 181, `withWorkerLock` in `maestro-worker-runtime.cjs`) lives in `~/.config/maestro/locks`, which no sandbox entry allows. `prune --dry-run` takes no lock, which is why it wasn't caught.

The guardrails side (ai-dev-tools setup-claude-guardrails) was checked by its own session and is not involved.

## Proposed ticket

Title: A sandboxed manager can finish a Docker worker and prune its images in its own session

- Install and update add the project's workers cache folder to `sandbox.filesystem.allowRead` as well as `allowWrite`. Uninstall removes both. `/maestro-update` adds the missing read entry to projects already installed.
- The worker-image lock moves from `~/.config/maestro/locks` to under the already-allowed `~/.cache/maestro/workers/<project>-<hash8>/` (e.g. `.../locks`). Nothing gets written next to `~/.config/maestro/keys` and `approvals`, which stay protected.
  - Alternative if moving it is wrong: allow exactly `~/.config/maestro/locks` (never `~/.config/maestro`). Adding prune to excludedCommands is the weakest option.
- The plugin gets a patch bump, regenerated libs and the parity test. The manager skill's claim (that a project installed since 248 runs finish-worker and prune in its own session) becomes true.
- Criteria:
  - `finish-worker` and a real (not --dry-run) `prune` succeed from a sandboxed manager session.
  - A test checks the install writes both the read and the write entry.
  - Two managers' prunes still serialize on the new lock.

No reply needed beyond the task number once it is written.
