# Broken tests: task 457 (round 7, after the third fix asked for by the test step)

brokenTests: [] (none)

Test run:
- command: `just affected-tests`
- result: 12485 passed, 0 failed, 49 skipped, 518 files, SANDBOX SKIPS 21
- tree: 9dece99214da75ee67029ccade089659463906f3, on commit 04f89028
- earlier run on the same tree: 0 failed but exit 1, from a stray `write EPIPE` in the helper of session-state-451-cli-4.test.ts, a file this task does not change. That file then passed 3 times alone; the run above is the complete rerun.
