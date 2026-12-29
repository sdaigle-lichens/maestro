---
paths:
  - "apps/maestro/test/helpers/sandbox-skip*.ts"
  - "apps/maestro/test/core/advance-branch-218.test.ts"
  - "apps/maestro/test/core/docker-set-aside-388.test.ts"
  - "apps/maestro/test/core/herdr-events-363.test.ts"
  - "apps/maestro/test/core/pinned-image-prune-339.test.ts"
  - "apps/maestro/test/core/pinned-tools-339.test.ts"
  - "apps/maestro/test/core/user-settings-hidden-309.test.ts"
---

# Sandbox-skipped tests

Inside Claude Code's sandbox (`SANDBOX_RUNTIME=1`, or `TMPDIR` under `/tmp/claude*`), 22 unit tests skip
themselves through `apps/maestro/test/helpers/sandbox-skip.ts`, each naming its reason, and the run ends
with `SANDBOX SKIPS <n>` (the verify summary keeps that line). They guard safety rules, so a green sandboxed
run is not a complete one when a branch changes a path they cover.

Covered paths:

- `apps/maestro/src/core/protected-plugin.ts` (`advanceHelperFor`, `pinnedToolCheck`, the pinned commands)
- `apps/maestro/src/core/user-settings-files.ts`
- `apps/maestro/src/core/worker-runtime.ts`, `worker-image-inputs.ts`, `worker-prune.ts`, `worker-prune-plan.ts`
- `apps/maestro/src/core/landing-plan.ts`, `landing.ts`, `merge-trust.ts` (the set-aside of `docker-merge`)
- `apps/maestro/src/core/herdr-events.ts`
- `plugins/maestro/scripts/maestro-task-status.cjs`, `maestro-advance-branch.cjs`, `maestro-worker-runtime.cjs`
- the six test files below, and `apps/maestro/test/helpers/sandbox-skip*.ts`

The landing hands the user the line below, before the merge question, only when both hold:

1. the branch changes a covered path;
2. the full run the merge rests on printed `SANDBOX SKIPS <n>`, or its output cannot be read.

No `SANDBOX SKIPS` line in that run's log: these tests ran (a Docker worker's container is not Claude Code's
sandbox), so do not ask; say so in the report. Vitest's own `N skipped` count is not this line: other tests
skip for other reasons.

```bash
! TMPDIR=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null || echo /tmp) env -u SANDBOX_RUNTIME pnpm --filter maestro exec vitest run --project unit test/core/advance-branch-218.test.ts test/core/docker-set-aside-388.test.ts test/core/herdr-events-363.test.ts test/core/pinned-image-prune-339.test.ts test/core/pinned-tools-339.test.ts test/core/user-settings-hidden-309.test.ts
```

A new test that cannot run in the sandbox uses `skipInSandbox` or `skipInClaudeTemp` with its reason, one
test at a time, never a whole file, and its file joins the line above.
