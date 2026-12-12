# Report r204: 295-full-test-runs-take-turns-across-the-host-and-every-worker-container.md

- Task: 295-full-test-runs-take-turns-across-the-host-and-every-worker-container.md
- Written: 2026-12-12T18:55:48.807Z

The user asked that the manager do the owed host check of 295 (full test runs take turns). 295 is merged into local `main` as abff2a79 and `pnpm verify` passed on the merged result; see report r203.

For each pair, start `just verify` in two different checkouts at about the same time. Both checkouts must contain abff2a79, or they run the old queue script.

1. Two Docker workers
2. A sandboxed host session and a Docker worker
3. The user's own terminal and either of those (ask the user to start theirs)

Expected each time:
- the second run says it is waiting, then starts once the first ends
- both runs pass
- neither prints "NOT queued"

A run replayed from Turborepo's cache ends in seconds and proves nothing: make sure the first run is still going when the second starts. Watch `docker stats` during a worker's run, since the user recently raised Docker's memory.

Report the result of each pair to the user. If one fails, keep the output and the content of `.claude/logs/verify-slots/` in the main checkout.

Also: 299 (each full test run records its duration, RAM and CPU) is ready in this epic.
