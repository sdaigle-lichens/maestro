# In a Docker worker, excluded worktree and excluded freeform-check print a command the worker runs itself, never a ! hand-off for the user

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In a Docker worker (MAESTRO_WORKER_RUNTIME=docker), `maestro-task-status.cjs excluded worktree` printed a `! ` line meant for the user, so worker 322 stopped at orchestrator Step 2 to ask whether the user had to run it (epic question q051, post-mortem p049). The `! ` is added whenever the host's sandbox exclusion list lacks the pinned text, which in a container is always: the text names the image's plugin path, and the container's sandbox is off anyway. The printed command also named the image's plugin copy (0.16.94) while the project runtime was 0.16.96.

Change the code that prints the protected-command text (the protected-plugin source behind `excluded`) so that in a Docker worker, and only for the ids `worktree` and `freeform-check`, it prints a plain command (no leading `! `) that runs the project's own `.claude/scripts/maestro-task-status.cjs` copy of the main checkout, pinned with `--project`, the same precedent land-the-task uses for a containerized `approval-check`. That copy matches the project runtime version. Every other id (approve, approval-escalate, approval-check, docker-merge, render, install, agent-forks-update, worker-worktree, merge, rebase, switch-back and the rest) prints byte-identical to today, in a container too: a worker must never be told to run its own approval or a host step. On the host, every printed line stays byte-identical.

Add one short line to the orchestrator template's Step 2 for the containerized case (run the printed `worktree` line yourself, alone in the call; it adopts your existing worktree), and one clause to the `excluded` help comment in maestro-task-status.cjs. Includes tests, regenerating the plugin libs, refreshing the `.claude/scripts` mirrors and the rendered orchestrator STEPS (hand the user the refresh command the runtime prints; in a Docker worker that is `pnpm --dir <worktree> refresh:runtime`), and a plugin patch bump.

Settled direction for this task's own run (its fix does not exist yet when it starts): at Step 2, if `excluded worktree` prints a line starting `! `, run that line yourself without the leading `! `, exactly as printed otherwise, alone in the call. If it is refused or fails, send the exact output to the manager as a question.

Precondition: launched as a Docker worker after task 322 has merged, with the plugin from main installed and the worker image rebuilt. The done report also serves as the end-to-end check of tasks 321 and 322 (criterion 7).

## Acceptance criteria

- [ ] With MAESTRO_WORKER_RUNTIME=docker, `excluded worktree` prints a line with no leading `! ` which, run as printed, adopts the worktree the worker already has and points this session at it, with no second worktree created.
- [ ] With MAESTRO_WORKER_RUNTIME=docker, `excluded freeform-check` prints a line with no leading `! `, the same way.
- [ ] The script those two printed lines run reports the project's runtime version (maestro.json runtimeVersion), not the image's plugin version.
- [ ] Every other excluded id prints byte-identical to today with MAESTRO_WORKER_RUNTIME=docker set; a test proves it at least for approve, approval-escalate, approval-check and docker-merge.
- [ ] On the host, output is unchanged for both cases: entry present in the sandbox exclusions (no `! `) and entry absent (`! `); a test covers both.
- [ ] The orchestrator template's Step 2 states the containerized case in one line, the rendered orchestrator STEPS are refreshed, and orchestrator-template-commands.test.ts passes; the `excluded` help comment in maestro-task-status.cjs gets one clause for the container case.
- [ ] The done report states, from this worker's own Docker run: for task 321, whether each Maestro hook fired once for one tool call, quoting the per-hook session-log lines (or saying no source was found, never guessing); for task 322, whether its `tested --base` run passed the full suite in the container with no host fallback, quoting the tested record.
- [ ] Plugin libs regenerated, plugin.json patch-bumped, and the parity test green.

## Touched surfaces

- apps/maestro/src/core/protected-plugin.ts
- plugins/maestro/scripts/maestro-task-status.cjs (excluded branch and its help comment)
- plugins/maestro/scripts/lib/maestro-skill-availability.cjs (generated) and its .claude/scripts mirror
- plugins/maestro/templates/maestro/SKILL.md and the rendered .claude/skills/maestro/SKILL.md STEPS
- apps/maestro/test/core/protected-copy-289.test.ts or a new test file; orchestrator-template-commands.test.ts
- plugins/maestro/.claude-plugin/plugin.json (version, shared with 322; blocked by 322, so this task merges after it and brings main in)
- possibly .claude/skills/maestro-architecture or installing-maestro, where they describe `excluded`

## Blocked by

- `322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q053 (2026-12-17T15:13:33.706Z)

Question:

> Task 324 plugin changes are complete (backend, test, reviewer, scribe all success; plugin 0.16.99 -> 0.16.100, libs regenerated). The .claude/scripts mirrors and the rendered .claude/skills/maestro/SKILL.md STEPS are read-only in this container.
>
> Please have the user run on the HOST, exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-324 refresh:runtime
>
> and reply once it has run. Until then 4 tests fail only on stale mirrors (orchestrator-template-commands STEPS region, 3 parity checks); after it I re-run the parity test and the affected tests, then send the commit approval request.

Answer:

> Answer to q053 (task 324): the user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-324 refresh:runtime on the host (confirmed 2026-12-17). Re-run the parity test and the affected tests, then send the commit approval request with the suite result.
