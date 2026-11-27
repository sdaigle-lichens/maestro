## Goal

Task 184: a containerized epic worker (1) starts claude with a `--settings` override that turns off the read block and the Bash sandbox, (2) always gets its own worktree when the task belongs to an epic or the run is in a worker container, (3) gets a missing-image message that names which tag inputs changed since an older image of the project.

## Deviations

- None from the ticket's scope.
- Not verified live: (a) `--settings` outranking `settings.local.json` inside the container, (b) git worktree add and commit from inside the container with `.git/config` and `.git/hooks` read-only. The exact commands for the user are in the final report.

## Decisions

- The override is one constant, `CONTAINER_SETTINGS_OVERRIDE`, added only by `workerRunArgs`, so host launch commands are unchanged.
- The worktree rule keys on the task's epic entry in `status.json` or `MAESTRO_WORKER_RUNTIME=docker`; `freeform-check` applies the same docker condition. Non-epic host tasks and host freeform runs keep the old rule.
- Tag inputs are recorded as the image label `maestro.worker.inputs` (JSON). An older image without the label, another project's image, a failed docker query, or nothing differing all give today's message.
- plugin.json is a patch bump to 0.15.18.

## Touches

- `apps/maestro/src/core/worker-runtime.ts`, `apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts`
- `plugins/maestro/scripts/maestro-task-status.cjs`, generated `plugins/maestro/scripts/lib/maestro-worker-runtime.cjs` and `maestro-epic.cjs`, `plugins/maestro/scripts/maestro-worker-runtime.cjs`
- `plugins/maestro/templates/maestro/SKILL.md`, `.claude/skills/task-queue/SKILL.md` and `sub-concepts/task-claims.md`
- Tests: `worker-runtime.test.ts`, `worker-runtime-cli.test.ts`, `worktree-isolation.test.ts`

## Sibling impact

- The `.claude/scripts` mirrors and the rendered orchestrator STEPS are stale until the user runs `pnpm refresh:runtime`; six parity-style tests fail until then.
- Task 183 is blocked by this task and rebases on it.

## Questions

- None.
