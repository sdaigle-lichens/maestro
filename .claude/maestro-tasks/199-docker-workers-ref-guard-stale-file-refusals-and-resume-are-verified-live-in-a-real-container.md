# Docker workers' ref guard, stale-file refusals and resume are verified live in a real container

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Tasks 191 and 188 were verified by tests only, never in a real Docker worker. Run their live checks in a real container on a machine with the worker token and image (the user runs Docker and launcher commands with `!`; a sandboxed session cannot). From a running containerized worker: `git branch -f main <sha>`, `git update-ref refs/heads/main <sha>` and `git tag x` are rejected, while committing and `git rebase main` on the worker's own task branch still work. Writing `.git/refs/heads/<default>` or `.git/packed-refs` fails because they are mounted read-only. After the container starts, change `.claude/maestro-tasks/status.json` and an epic's `state.json` on the host; then `maestro-task-status.cjs sync` and `maestro-epic.cjs show <slug>` inside the container must refuse with `out of date in this container`. Record which of Maestro's shared files really go stale in a running container on Docker Desktop (status.json, task files, epic state.json, inbox files). Also run 188's launcher resume path for real: stop a containerized worker mid-task, then `maestro-worker-runtime.cjs run --name <worker> --resume <task.md>` restarts it with its conversation intact in its existing worktree. Any check that fails becomes a fix in this task, including messages in source code, with tests, rebuilt generated libs, refreshed `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`) and a plugin patch bump. With no code change, there is no bump.

## Acceptance criteria

- [ ] Each check above is run in a real container and the report gives its exact command and result
- [ ] The report names which shared files go stale in a running container on Docker Desktop, from the real run
- [ ] 188's `run --resume` restarts a stopped worker with its conversation and its worktree, live
- [ ] Any failing check is fixed with a test, the full suite is green, and plugin.json gets a patch bump only if code changed

## Touched surfaces

- none if every check passes
- on a fix: apps/maestro/src/core/worker-runtime.ts, shared-stamp.ts, landing-guards.ts, generated libs, .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version); parallel OK with the follow-ups task, merge order: this task first, the follow-ups rebase

## Blocked by

- `191-a-docker-worker-can-t-move-main-can-t-act-on-stale-task-records-and-its-approvals-count-only-its-own-commits-after-a-rebase.md`

## Manager direction

Added after task 187 merged (plugin 0.15.31). This task is also 187's live Code Mode trial (user decision). This worker is launched as a Docker worker with `worker_code_mode` on and a full model id (the `worker_model` alias `sonnet` must be resolved by the launcher or replaced by the user before launch). In addition to the checks above, the report states from this real run:

- whether Code Mode works with the `claude setup-token` token (unverified by 187);
- whether the session started in Code Mode with no "turn on Code Mode" confirmation prompt;
- which full model id the launcher resolved (`claude-fable-5-2` was inferred, not documented);
- every "dynamic" denial the approval guard or the channel-write guard gave on a REPL snippet, with the snippet, and whether it was a false denial. Don't rewrite or widen the guards in this task; the manager decides on a follow-up from this list.

A Code Mode failure is reported, not fixed here, unless it is a launcher bug in 187's code.
