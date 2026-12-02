# just verify passes reliably on the host and inside a Docker worker: tests are isolated from the caller's environment

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The project's full verification (just verify) must give the same green result whether it runs on the host, from a merge command, or inside a Docker worker's container, and must not fail on timing under the full suite's load. Task 216's worker and merge (reports r042 and r044, containerized-workers epic) found five causes of false failures, all in how tests inherit or depend on the environment, none in the code under test:

1. Tests that spawn scripts inside a Docker worker inherit MAESTRO_WORKER_RUNTIME, MAESTRO_WORKER_BASE, MAESTRO_WORKER_BRANCH (and the other MAESTRO_WORKER_* variables) and CLAUDE_CODE_CHILD_SESSION, and fail: 73 failures observed until they were unset by hand.
2. The merge command printed by the task-status done step starts with CLAUDE_PROJECT_DIR=..., which the tests it runs inherit; human-review-gate.test.ts ("is silent outside a human review...") then fails because the spawned gate script reads it.
3. pr-record-193.test.ts fails on a host with no GIT_AUTHOR_* / GIT_COMMITTER_* variables: the tests' pinned environment points HOME at a temporary folder, so the user's git identity is not read, and Turborepo's strict env mode (globalPassThroughEnv holds only TMPDIR) drops the variables. 216's run needed TURBO_ENV_MODE=loose and the four variables set by hand.
4. claude.test.ts ("puts the child in its own process group...") waits for a grandchild process to die and fails under the full suite's load while passing alone (27 of 27).
5. The root pnpm test (turbo) hangs inside a Docker worker's container; the cause is unknown and must be found first.

Verified from the reports: the existing pinned test environment helper already deletes some variables for spawned scripts; extend that one shared place rather than patching tests one by one (scrub MAESTRO_WORKER_*, CLAUDE_CODE_CHILD_SESSION and CLAUDE_PROJECT_DIR for spawned scripts unless a test sets them on purpose; give spawned git a fixed test identity). Fix the flaky test by waiting on the real condition with a bounded retry rather than a fixed delay, never by skipping it. For item 5, find why turbo hangs in the container (for example a TTY, daemon, cache or env-mode issue) and fix it or make the recipe avoid it in a container, naming the cause.

Related, small: when the Docker launcher (216) prepares a worker, the worker-worktree step still prints its host-only "STOP: the worktree ... has no installed dependencies ... Ask the user to run ! pnpm ... install" block, although the launcher installs right after in a throwaway container (seen live launching worker 219). Suppress or reword that block when the launcher's own install follows.

Also: a test that proves the scrub (a spawned script does not see a MAESTRO_WORKER_* or CLAUDE_PROJECT_DIR variable set in the parent); if any change touches plugins/, a plugin version bump (patch) and regenerated libs and mirrors. The live container check (item 5 and a full just verify inside a Docker worker) may not be runnable by the worker; if not, the done report gives the user exact host steps.

## Acceptance criteria

- [ ] Tests that spawn scripts no longer see MAESTRO_WORKER_*, CLAUDE_CODE_CHILD_SESSION or CLAUDE_PROJECT_DIR from the caller unless a test sets them deliberately; a test proves it
- [ ] pr-record-193.test.ts and every test that commits pass on a host with no GIT_AUTHOR_* or GIT_COMMITTER_* variables and under Turborepo's strict env mode
- [ ] The process-group test in claude.test.ts passes reliably under the full suite's load without being skipped
- [ ] The cause of the root pnpm test hanging in a Docker worker's container is named and fixed or avoided
- [ ] just verify is green on the host from a plain shell and when run with CLAUDE_PROJECT_DIR set, and inside a Docker worker (or the done report gives exact host steps for that check)
- [ ] If plugins/ changes: plugin version bumped (patch), libs regenerated, parity passes

## Touched surfaces

- apps/maestro/test (shared pinned test environment helper, human-review-gate.test.ts, pr-record-193.test.ts, claude.test.ts)
- turbo.json / root package.json / justfile (if the env mode or recipe changes)
- possibly plugins/maestro/scripts/maestro-task-status.cjs (the printed merge command) with plugin.json version, libs and .claude/scripts mirrors
- overlaps 214 (also rewrites how tests run): parallel OK, whichever merges second rebases; version overlaps 217, 218, 219, 213, 212 if plugins/ changes

## Blocked by

None — can start immediately
