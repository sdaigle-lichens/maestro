# Report r054: 220-just-verify-passes-reliably-on-the-host-and-inside-a-docker-worker-tests-are-isolated-from-the-caller-s-environment.md

- Task: 220-just-verify-passes-reliably-on-the-host-and-inside-a-docker-worker-tests-are-isolated-from-the-caller-s-environment.md
- Written: 2026-12-03T01:48:24.865Z
- From session: containerized-workers-220

Task 220 done. Work is committed on task-220: 8691e4b (fix) and 299eee2 (runtime mirrors, runtimeVersion 0.16.6).

Verified: just verify green on 299eee2's tree inside this Docker worker, run before the mirror commit with identical content (the commit only records it): 263 test files, 5018 passed, 14 expected fail, 6 skipped, 0 failed; lint, check, typecheck green. parity.test.ts and worktree-merge.test.ts pass (60/60) after the host ran pnpm refresh:runtime.

Done: pinnedEnv and setup-isolation scrub MAESTRO_WORKER_*, CLAUDE_CODE_CHILD_SESSION, CLAUDE_PROJECT_DIR, CLAUDE_CODE_SESSION_ID and pin a git identity (pinned-env-220.test.ts proves it); pr-record-193 passes with no GIT_* and TURBO_ENV_MODE=strict; claude.test.ts process-group test waits on the real condition, 30 s bounded, not skipped; session-title.test.ts same-mtime flake fixed; MAESTRO_WORKER_INSTALL_FOLLOWS=1 suppresses the host-only STOP block when the launcher installs next (worker-worktree-220.test.ts); plugin 0.16.5 to 0.16.6.

NOT VERIFIED: the turbo hang in a Docker container did not reproduce here (just test finished in about 90 to 145 s), so its cause is UNNAMED. scripts/with-verify-slot.mjs now sets TURBO_DAEMON=false, TURBO_TELEMETRY_DISABLED=1, TURBO_NO_UPDATE_NOTIFIER=1, TURBO_UI=false, DO_NOT_TRACK=1 under MAESTRO_WORKER_RUNTIME=docker as an unverified precaution. The process-group fix is unproven under heavy load. Host steps if it hangs: run just test in the background, then list processes (turbo, vitest, sleep) and /tmp/maestro-verify-slots; turbo --verbosity=2 for detail.

Findings: reviewer ran static only (shell blocked). Minor: redundant git -c identity in worker-worktree-220.test.ts. Git-ignored packages/typescript-config/node_modules/ exists only in the worktree; merge will ask about it. Post-mortem: none.

Suggested ticket changes: a follow-up to name the turbo hang if it recurs.
