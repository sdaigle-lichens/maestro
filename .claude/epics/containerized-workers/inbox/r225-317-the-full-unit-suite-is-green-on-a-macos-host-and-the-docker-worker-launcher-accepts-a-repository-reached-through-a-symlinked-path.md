# Report r225: 317-the-full-unit-suite-is-green-on-a-macos-host-and-the-docker-worker-launcher-accepts-a-repository-reached-through-a-symlinked-path.md

- Task: 317-the-full-unit-suite-is-green-on-a-macos-host-and-the-docker-worker-launcher-accepts-a-repository-reached-through-a-symlinked-path.md
- Written: 2026-12-15T20:42:23.707Z
- From session: containerized-workers-317

# Task 317: @backend blocked (environment), needs an unsandboxed host run

Blocked agent: @backend (host worker, macOS).

Done so far (uncommitted, worktree maestro-task-317):
- Lead (a) confirmed and fixed (worktreeAdminDir compares resolved paths; sibling entry still refused). New symlinked-root tests fail before the fix.
- Lead (b): the two worker-worktree-310 swap tests gated to Linux (documented no /proc/self/fd limit).
- Plugin lib regenerated, plugin.json patch bump.

What it needs and why:
Lead (c) (worker-worktree-222, advance-branch-218, context-budget-300) does not reproduce inside the sandbox: all three pass there. The user's direct host run showed 5 more failures than the sandbox reproduces, so their cause can only be seen outside the sandbox. The user must run, on the host, unsandboxed:

1. `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-317 --filter maestro exec vitest run test/core/worker-worktree-222.test.ts test/core/advance-branch-218.test.ts test/core/context-budget-300.test.ts > /tmp/claude-501/host-317-run.log 2>&1`
2. `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-317 refresh:runtime` (the sandbox cannot write the .claude/scripts mirrors; parity is red until then).

Then tell this worker; it resumes @backend with the log.
