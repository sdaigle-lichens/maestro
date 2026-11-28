# A Docker worker sees the main checkout's current git state and never overwrites the host's index or refs

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Found in the 183 Docker trial (Docker Desktop on Linux). The worker container bind-mounts the repository at its real path. Files the container writes show up on the host at once, but some files the host rewrites by atomic rename stay stale inside the container: after the manager committed 1263c38 on the host, the container's `.git/refs/heads/main` still read 5afafd7 (last written 21:14 UTC) while its `.git/index` was current (22:11 UTC). So inside the container `git status` of the main checkout listed the just-committed files as modified, and the worker's merge step refused. Worse, the container then rewrote the shared `.git/index` from its stale view: on the host the files of 1263c38 appeared as staged deletions with untracked copies, which the manager repaired with `git reset` (index only). A worker's merge, or any read of main's state, can therefore act on wrong data and silently damage the host's index.

Fix it so a containerized worker always sees the main checkout's current git state and can never write the main checkout's `.git/index`, `HEAD` or branch refs from a stale view. First reproduce and pin down the cause on a real container (the user runs Docker commands with `!`): which files go stale (only files the container already opened? only renames?), whether it is Docker Desktop's file-sharing cache, and whether the plain Docker engine behaves the same. Then pick a fix and justify it in the report, for example: the merge (and anything else that writes the main checkout's git state) runs on the host instead, with the worker asking the manager or the user to run it there; or the container's view of the main checkout's `.git` is mounted so it cannot go stale or cannot be written (keeping the worker's own worktree metadata under `.git/worktrees/<name>` writable and current); or a mount or cache option that makes the view coherent. Whatever is chosen, the worker's own worktree, branch and commits keep working as in the 183 trial, and the merge stop still needs its approval.

Also: the task-status commands a worker runs against the main checkout (merge, status checks) detect when the container's view of main disagrees with the host's, or are not run from the container, so a stale view can never be reported as "uncommitted changes that belong to the user". Includes core logic in the worker runtime and task-status merge path, the manager skill and orchestrator template wording on who runs the merge for a Docker worker, generated libs and `.claude/scripts` mirrors (user runs `pnpm refresh:runtime`), tests, and a plugin patch bump. This task runs as a host worker.

## Acceptance criteria

- [ ] The report names, from a real container, which host-side changes go stale inside the container and why
- [ ] After a commit on the host main checkout, a running Docker worker's view of main's HEAD and status matches the host's, or the worker never reads or writes main's git state
- [ ] A running Docker worker can no longer rewrite the host's `.git/index`, `HEAD` or branch refs of the main checkout
- [ ] A Docker worker's task merges into main after its merge approval without a stale-view refusal; who runs the merge is stated in the manager skill and orchestrator template
- [ ] The worker's own worktree, branch and commits work as before
- [ ] Tests cover the chosen mount or merge path; the full suite is green
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump, the generated libs are rebuilt and the .claude/scripts mirrors refreshed

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts (mounts)
- plugins/maestro/scripts/maestro-task-status.cjs or its source (merge path, stale-view detection)
- plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/templates/maestro/SKILL.md (who merges a Docker worker's task)
- generated libs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch); merges before 185, which rebases

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** The first review failed on test coverage: the first test round left the in-container approval check, the human-review gate, the report wiring and the worker's own commits untested, and its payload did not map tests to the ticket's criteria.
  **Fix:** none
