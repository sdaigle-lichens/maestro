# A stopped Docker worker can be resumed with its conversation and its task worktree

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Found in the third Docker trial of 183: when a containerized worker's session is stopped (by mistake, a crash, a closed tab), it cannot be resumed. The container runs with `--rm` and a private home, so the conversation transcript under `~/.claude/projects/` is gone when it exits, and a new session cannot adopt the task worktree because the worktree pointer is keyed on the old session id. The only way on was discarding the worktree and starting over. Host workers do not have this problem because their `~/.claude` persists.

Make a stopped containerized worker resumable. Persist only each worker's transcript directory (not the image's `~/.claude.json`, plugins, or anything holding credentials; the token stays an env var and is never written there) in a per-project, per-worker host location (for example under `~/.cache/maestro/workers/<project>/<worker>`, or a named volume — pick one and say why), mounted into the container at the transcript path. Give the launcher a resume mode that starts the container with `claude --resume <session id>` for a worker whose transcript exists; the manager skill and `ready` (or `show`) say how to resume a containerized worker whose session stopped, instead of only offering a fresh spawn. A resumed session keeps its session id, so its worktree pointer and claim match again. As a fallback, a new session with the same worker name may adopt the task's existing worktree when the old claiming session is no longer live, without ever adopting a worktree another live session holds.

First verify, on a real container with the user running Docker commands via `!`, that `claude --resume` works in a fresh container when only the transcript directory is mounted (the repo is mounted at its real path, so the project key should match) — assumed, unverified. If it does not, report what is missing before building on it.

The manager's finished-worker cleanup (`180`) also removes the worker's persisted transcript directory. Includes core logic in the worker runtime and the task-status worktree step, the manager skill text, generated libs and `.claude/scripts` mirrors (user runs `pnpm refresh:runtime`), tests, and a plugin patch bump.

## Acceptance criteria

- [ ] A containerized worker stopped mid-task can be resumed with its conversation intact and continues in its existing worktree on the same branch
- [ ] Only the transcript directory persists on the host; no token, credential or `~/.claude.json` is written there
- [ ] The manager skill and its commands name the resume command for a stopped containerized worker
- [ ] A new session with the same worker name can adopt the task worktree when the old claiming session is not live; a worktree held by a live session is never adopted
- [ ] Finished-worker cleanup removes the persisted transcript directory
- [ ] The report states what was verified on a real container versus only in tests
- [ ] Tests cover the resume launch args, the adoption rules and the cleanup; the full suite is green
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump, the generated libs are rebuilt and the .claude/scripts mirrors refreshed

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts (transcript mount, resume mode)
- plugins/maestro/scripts/maestro-task-status.cjs or its source (worktree adoption)
- apps/maestro/src/core/epics.ts (ready/show resume hint, cleanup)
- plugins/maestro/skills/maestro-manager/SKILL.md
- generated libs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch); after 185, before 187

## Blocked by

- `185-a-session-renamed-with-rename-after-it-started-is-recorded-under-its-new-name-and-set-manager-stops-overriding-an-explicit-name-with-a-stale-generated-one.md`
