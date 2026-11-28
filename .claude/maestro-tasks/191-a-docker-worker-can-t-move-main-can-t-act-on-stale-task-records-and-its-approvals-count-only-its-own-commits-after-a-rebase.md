# A Docker worker can't move main, can't act on stale task records, and its approvals count only its own commits after a rebase

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Three follow-ups to task 189, which mounts a Docker worker's `.git` read-only except `objects`, `refs`, `logs`, `worktrees`, `lfs` and `rr-cache`, runs merges on the host, and starts container worktrees from a host-provided base commit (`MAESTRO_WORKER_BASE`). On Docker Desktop, a host file replaced by rename over an existing name stays at its old content inside a running container.

1. Branch refs stay writable: an agent in a container can run `git branch -f main <old>` or `git update-ref refs/heads/main ...` and move the host's main. Block container writes to the main checkout's branch refs other than the worker's own task branch, while keeping the worker's own branch, commits and rebases working.
2. Found by reading, not run (189's report r015): after a container rebase onto a host commit newer than `MAESTRO_WORKER_BASE`, commits already on main count as the task's own in done reports and approval checks. Reproduce it first; then make the task's commit range always exclude commits reachable from the current main as the host sees it.
3. Other host files replaced by rename (for example `.claude/maestro-tasks/status.json`, task files, epic state) are presumably stale in a running container too, so a containerized worker could read an old status or overwrite newer entries. Reproduce which of Maestro's shared files are affected, then make every Maestro command a containerized worker runs either see the current content or refuse with a clear message, and never overwrite a newer host version.

Verify on a real container (the user runs Docker commands with `!`). Includes worker runtime mounts, task-status and epic command code, tests including messages in source code, the manager skill and orchestrator template wording where behaviour changes, generated libs and `.claude/scripts` mirrors (user runs `pnpm refresh:runtime`), and a plugin patch bump.

## Acceptance criteria

- [ ] From a running container, moving the main checkout's main or another branch ref other than the worker's task branch fails; the worker's own branch, commits and rebase still work
- [ ] A test reproduces the rebase miscount (or the report shows it does not happen), and after the fix a rebase onto a newer main leaves only the task's own commits in its done report and approval checks
- [ ] The report names which Maestro shared files go stale in a running container, from a real container
- [ ] No Maestro command run in a container acts on or overwrites a stale status.json, task file or epic state; a test covers each affected command
- [ ] Verified live in a Docker worker; full suite green
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump, generated libs rebuilt, .claude/scripts mirrors refreshed

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts (mounts)
- apps/maestro/src/core/landing-guards.ts, plugin-entries/maestro-epic.ts (commit range, approval checks)
- plugins/maestro/scripts/maestro-task-status.cjs, maestro-epic.cjs and their sources (stale-file reads and writes)
- plugins/maestro/skills/maestro-manager/SKILL.md, orchestrator template (if behaviour changes)
- generated libs, .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version, shared); merges after 188

## Blocked by

- `188-a-stopped-docker-worker-can-be-resumed-with-its-conversation-and-its-task-worktree.md`
