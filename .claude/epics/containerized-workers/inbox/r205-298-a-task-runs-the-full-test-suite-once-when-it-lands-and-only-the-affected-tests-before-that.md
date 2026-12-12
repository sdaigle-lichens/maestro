# Report r205: 298-a-task-runs-the-full-test-suite-once-when-it-lands-and-only-the-affected-tests-before-that.md

- Task: 298-a-task-runs-the-full-test-suite-once-when-it-lands-and-only-the-affected-tests-before-that.md
- Written: 2026-12-12T20:26:42.533Z

# 298 landed: one full verification per task, at its landing

- **Commit:** `f9bad8fdd438a611140581da87bf8e8567ddc568` on `task-298`, merged into `main`. Not pushed. Maestro plugin `0.16.59`.
- **Run on it:** `pnpm verify`, recorded by `tested` with base `25bc4ee2`: full verification green on it. The merge ran it again, because `main` still had the script without the new skip.
- **Findings:** a host task in no epic is still verified twice when it lands (nowhere to record the first run).
- **Places checked and their new wording:** the task's `.review.md` file, next to the task file.
- **Host check still to do:** after the next Docker worker lands, count the full runs in its session log (`just verify`, `pnpm verify`, `just test`, `pnpm test`, `maestro-task-status.cjs tested`). Expect one, in its merge turn. Docker workers launched before `0.16.59` still carry the old texts.
