# Report r028: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md

- Task: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md
- Written: 2026-12-26T14:53:24.870Z
- From session: post-399-fixes-407

# Task 407 merge turn: full suite RED (1 test) on cb309bb9

**Commit:** cb309bb960f9 (merge of 2fca759b into task-407; plugin 0.16.160; host refresh + host code-graph extract/apply included). `tested --base 2fca759b` recorded RED.
**Result:** 1 failed | 11305 passed | 13 expected fail | 21 skipped. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261226T145307.log

## The failure
`apps/maestro/test/core/protected-copy-docker-324.test.ts:80`, case "a runtime other than docker keeps the host text":
```
for (const runtime of ["host", "", "Docker"]) {
  expect(protectedCommandFor(main, "worktree", "", { env: envFor({ MAESTRO_WORKER_RUNTIME: runtime }) }))
    .toBe(protectedCommandFor(main, "worktree", "", { env: envFor() }));
}
```
It asserts that `Docker` gets the host text. Ticket 407 requires one trimmed, lowercase reading, so `Docker` is now a worker and gets the worker text. This is 407's change breaking an existing test that was already on base 9b2f881d. Our affected-test runs missed it; main did not cause it.

## Proposed fix (one attempt, not applied: waiting for your routing)
Same as the accepted runtime-374-cli change: keep `host` and `""` (and add unset) as host text, and move `Docker` (and ` docker `) to a case asserting the worker text, as `docker` already gets. Rename the case "a runtime that is not docker, read as isContainerWorker reads it, keeps the host text". No assertion is dropped: `Docker` moves from the host side to the worker side, as the ticket requires.

Because this changes an existing test's expectation, you may want the user to decide; I will wait either way.
