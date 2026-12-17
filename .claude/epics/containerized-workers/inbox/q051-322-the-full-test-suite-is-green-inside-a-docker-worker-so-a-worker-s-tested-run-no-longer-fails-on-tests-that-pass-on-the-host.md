# Question q051: 322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md

- Task: 322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md
- Question file: /Users/samueldaigle/Documents/gits/maestro-task-322/.claude/maestro-tasks/notes/322-q-worktree.md
- Written: 2026-12-17T03:16:46.432Z
- From session: containerized-workers-322

# Question from worker 322 (containerized-workers-322)

The orchestrator's Step 2 runs `maestro-task-status.cjs excluded worktree`. In this Docker worker it printed a `! ` line, a command the user must run themselves:

    ! node /home/worker/.claude/plugins/cache/maestro/maestro/0.16.94/scripts/maestro-task-status.cjs --project /Users/samueldaigle/Documents/gits/maestro worktree "322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md"

This container already started in its own task worktree: /Users/samueldaigle/Documents/gits/maestro-task-322, on branch task-322 at e604190b, with node_modules installed.

The user asks: why do they have to run this command at all?

What I need decided: is this hand-off still required when the worker already sits in its task worktree, or can I skip it and go on to dispatching @backend? Otherwise I will wait for the user to run it.

Side note: the installed plugin is 0.16.94 and the project runtime is 0.16.96. The printed command uses the older plugin path.
