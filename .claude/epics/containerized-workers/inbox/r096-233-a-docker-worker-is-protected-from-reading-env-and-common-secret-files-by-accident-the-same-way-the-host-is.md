# Report r096: 233-a-docker-worker-is-protected-from-reading-env-and-common-secret-files-by-accident-the-same-way-the-host-is.md

- Task: 233-a-docker-worker-is-protected-from-reading-env-and-common-secret-files-by-accident-the-same-way-the-host-is.md
- Written: 2026-12-05T14:51:33.192Z
- From session: containerized-workers-233

Status report (not a done report): task 233 is partly implemented and stuck at the test step.

Implemented in worktree /Users/samueldaigle/Documents/gits/maestro-task-233 (branch task-233, uncommitted): deny rules in managedSettingsJson() (worker-runtime.ts), maestro-secret-guard.js PreToolUse hook (docker only), registration in hooks.json, hook-registrations.ts, install.ts, maestro-install.js, plugin 0.16.17, regenerated libs. Typecheck, lint and check pass. The user has since run pnpm refresh:runtime on the host.

Blocked:
1. apps/maestro/test/core/secret-guard-233.test.ts is NOT written. The approval guard refuses any REPL script that spawns a process, and the test must run the hook as a subprocess. The new hook has never been executed; no test covers the deny/allow matrix, the docker-only check or the dotenv test-command case.
2. Criterion 1 (were .env reads refused before the change) could not be checked: this session's own permission layer refuses creating a .env file, so no dummy existed. Needs a live check in a fresh Docker worker after an image rebuild.
3. The Backend workflow has no edge for the backend's blocked-partial handoff, so I stopped and asked the user.

Not verified: full suite (last run: 5466 tests, 2 failures, both stale parity mirrors, expected to clear after refresh:runtime), the parity test after the refresh, and no commit exists yet.

Suggested: let @test (via the Write tool) add the vitest file, or have the user choose a workflow with an edge for it. User still needs to rebuild the worker image and run the live check.
