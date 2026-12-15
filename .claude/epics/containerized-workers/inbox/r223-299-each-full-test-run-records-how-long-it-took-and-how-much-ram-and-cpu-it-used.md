# Report r223: 299-each-full-test-run-records-how-long-it-took-and-how-much-ram-and-cpu-it-used.md

- Task: 299-each-full-test-run-records-how-long-it-took-and-how-much-ram-and-cpu-it-used.md
- Written: 2026-12-15T17:17:44.648Z
- From session: containerized-workers-299

Done report: 299-each-full-test-run-records-how-long-it-took-and-how-much-ram-and-cpu-it-used.md

Outcome: implemented, reviewed, documented. Commit 2d95ee920169973d813dad88e088b2ebe6b37dce on task-299 (base dc9cab2a). Ready for its merge turn.

Run on it: vitest test/core/verify-runs.test.ts + test/core/verify-slot.test.ts: 87 passed, 3 skipped (Linux-only), 0 failed; maestro typecheck, lint, Prettier pass. Full verification left to the landing (the `tested` run in the merge turn).

What landed:
- scripts/verify-runs.mjs (new), scripts/with-verify-slot.mjs: one JSON line per run in <main>/.claude/logs/verify-runs.jsonl (beside verify-slots/, never inside; SLOTS=0 never touches the queue folder). Fields per criterion 29; unknown is "unknown", never 0. Line written after the turn is released; any failure only prints a notice. Symlinks refused, 4000-byte lines, 1 MiB rotation to .old, read back as untrusted.
- RAM: summed RSS of the process tree every 500 ms (upper bound; PSS not tried, no Linux reachable). CPU: reaped children's cutime/cstime. cgroupMemoryPeakMb as an extra labelled field only. macOS host: duration only.
- Cache result: before/after comparison of Turborepo's cache artifacts (manager-approved, m062); TURBO_RUN_SUMMARY prints a line.
- just verify-stats: groups valid runs by environment, folder and command (note: folder added to the ticket's env+command grouping), typical and highest duration/RAM/cores, count.
- Docs: apps/maestro/.claude/skills/test-maestro/references/hook-script-tests.md; `just verify-stats` added to .claude/rules/use-just-commands.md.

Figures from one small real command (macOS host, throwaway repo; RAM, cores, available RAM recorded "unknown"):
- turbo run test (cache hit): 98 ms, cached, wait 4 ms
- turbo run test --force: 276 ms, ran, wait 3 ms
- sh -c 'sleep 1; echo hi': 1085 ms, not cached, wait 3 ms
- Start totals: 16384 MB RAM, 10 cores, load 2.78/3.4/3.15
Overhead: script CPU 1.6-2 ms per run; turbo cache check ~3 ms warm / 60 ms cold on the real cache (757 artifacts), after the command starts and after release, so it delays neither. Linux sampling overhead unmeasured here: each line records overhead.samplingMs and overhead.samples.

Host check steps (criterion 39):
1. Host: in the main checkout, change code under apps/maestro so the test task is not cached, run `FULL_OUTPUT=1 just test` once.
2. Docker worker: its landing `tested` run (just verify) records a docker line with RAM/CPU and sampling overhead; that worker adds its figures to its report.
3. `just verify-stats` in the main checkout: one host row and one docker row, each with >= 1 valid run.

Findings / reviewer warnings (non-blocking):
- A command that cannot start (spawn ENOENT) is recorded as exit 127, failed, left out of the summary (ticket: every run is recorded). Distinct from never-started runs (duplicate refusal, interrupted while waiting), which write no line.
- Tiny rotation race: two runs both crossing the limit can lose old .old history; worst case a lost line with a notice.
- Host and Docker appends through a Mac bind mount may interleave; a mixed line reads as unreadable and is left out.
- apps/maestro/test/ is outside the tsconfig includes, so the new test file is not type-checked (pre-existing gap).
- The Linux RAM/CPU path is untested on real Linux until a Docker worker runs it.

Post-mortem: clean session, nothing recorded (one normal test -> backend fix loop).

Suggested follow-up: optionally a ticket to type-check apps/maestro/test/.

Unrelated: the worktree check reported broken worktrees maestro-task-260, -261, -264, -265 (their .git links point to removed folders); recovery commands were printed, nothing changed.
