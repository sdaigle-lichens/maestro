# Report r209: 373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md

- Task: 373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md
- Written: 2026-12-19T18:45:57.157Z
- From session: token-saving-373

Suite red: task 373 at merge commit 4b40a0cebdf0 (task commit ab1587fb + handed base 36901c09; plugin.json resolved to 0.16.137, libs rebuilt with no change).

`tested --base 36901c09` recorded RED: 1 failed | 10648 passed (481 files). Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261219T184546.log

The one failure: test/core/verify-runs.test.ts:855 "the just recipe and the summary command > just verify-stats says so before any run, then groups the valid runs by environment and command":
  expect(stdout).not.toMatch(/^host\s+.*\s3\s/m)
Received row: "host  /usr/local/bin/node -e setTimeout(() => {}, 100) (in .)  2  0s / 0s  3 MB / 6 MB  0.0 / 0.1". The regex is meant to catch a valid-runs count of 3, but it also matches the measured peak RAM "3 MB", so it depends on a machine measurement.

My reading: not caused by 373 (no change to verify-runs code or its test; the test reads RAM figures), looks like a flaky assertion — a candidate for one rerun, or a ticket to anchor the regex on the valid-runs column. Parity and the 373 tests pass on this commit (151/151 in parity + stop + template pins). I fix and rerun nothing on my own; waiting for your routing.
