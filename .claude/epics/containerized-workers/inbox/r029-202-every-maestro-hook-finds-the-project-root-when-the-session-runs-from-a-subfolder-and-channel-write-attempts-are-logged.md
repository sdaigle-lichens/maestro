# Report r029: 202-every-maestro-hook-finds-the-project-root-when-the-session-runs-from-a-subfolder-and-channel-write-attempts-are-logged.md

- Task: 202-every-maestro-hook-finds-the-project-root-when-the-session-runs-from-a-subfolder-and-channel-write-attempts-are-logged.md
- Written: 2026-12-01T15:42:49.033Z
- From session: containerized-workers-202

# Task 202 merge result (follows report r028)

**Outcome:** task 202 is merged into main as 75e8333 (branch tip ddc78dd, plugin 0.15.34). The tracker records it as merged. Nothing was pushed.

**Verification on the merged commit 75e8333: RED, not verified green.** The merge's own `pnpm verify` (run by the user in their shell) printed `VERIFY FAILED (exit 1)`: lint, check and typecheck pass; tests 4734 passed, 2 failed, in `landing-192-r7.test.ts` (a merge test with a crowded ignored directory), both with `Test timed out in 5000ms` during a 156 s run.

**What I checked since:**
- `landing-192-r7.test.ts` run alone on main in the agent sandbox: 9 of 9 passed in 6.7 s. This points to a timeout under load, not a defect from this merge, but it is not proven.
- A full `just verify` re-run on main in the agent sandbox: 237 of 238 files passed; the only failures are the 8 known `worker-code-mode-cli-187` tests (`claude` is not on PATH in the agent sandbox; in the user's shell they passed). `landing-192-r7` passed there.
- So the two runs fail in different places and no failure reproduced in both. Neither run is green. I have not shown that 202 caused either, and I have not shown it didn't.

**Suggested ticket changes:** treat the `landing-192-r7` 5000 ms timeouts as a flaky-under-load test (a longer timeout on those two tests, or a slot-queue check) and the `worker-code-mode-cli-187` failures as an environment dependency on `claude` (skip when it is not on PATH). Both are outside task 202. If you want a clean full run recorded for 75e8333, a second `pnpm verify` in the user's shell with nothing else running would settle it.

**Still to do:** the main checkout's `.claude/scripts` mirrors need `pnpm refresh:runtime` on the host (0.15.34).
