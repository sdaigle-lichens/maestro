## Goal
Make just verify reliable on host and in a Docker worker: tests isolated from the caller's environment.

## Deviations
- Item 5 (turbo hang in a Docker container) did NOT reproduce; cause unnamed. scripts/with-verify-slot.mjs sets TURBO_DAEMON=false, TURBO_TELEMETRY_DISABLED=1, TURBO_NO_UPDATE_NOTIFIER=1, TURBO_UI=false, DO_NOT_TRACK=1 only when MAESTRO_WORKER_RUNTIME=docker, as an unverified precaution.
- Extra: session-title.test.ts rename test flaked (mtime/size cache key); fixed in the test.

## Decisions
- One shared place: pinnedEnv in test/helpers/env.ts scrubs MAESTRO_WORKER_*, CLAUDE_CODE_CHILD_SESSION, CLAUDE_PROJECT_DIR, CLAUDE_CODE_SESSION_ID and pins a git identity; setup-isolation.ts strips the same from vitest workers.
- claude.test.ts process-group test: bounded 30 s wait on the real condition, not skipped.
- Launcher sets MAESTRO_WORKER_INSTALL_FOLLOWS=1 so worker-worktree prints "launcher installs next" instead of the host-only STOP block.

## Touches
apps/maestro/test/helpers/env.ts, test/setup-isolation.ts, test/core/{claude,session-title,worker-modules-216,pinned-env-220,worker-worktree-220}.test.ts, src/core/worker-runtime.ts, plugins/maestro/scripts/maestro-task-status.cjs, generated lib maestro-worker-runtime.cjs, plugin.json 0.16.5 to 0.16.6, scripts/with-verify-slot.mjs.

## Sibling impact
Tasks 214 (also rewrites test running), 212, 213, 217, 218, 219 overlap on plugin version; mirrors need pnpm refresh:runtime on the host.

## Questions
None blocking.

## Merge plan
Merge task-220 (tip 299eee2be587c612494bdbe277efd1f1cfa2839f: 8691e4b fix + 299eee2 runtime mirrors) into main with --no-ff on the host, then VERIFY. Just verify was green on the tree (263 files, 5018 passed). The merge will list the git-ignored worktree-only path packages/typescript-config/node_modules/: decide commit, delete or waive. The turbo precaution stays unverified; the hang cause is unnamed.
