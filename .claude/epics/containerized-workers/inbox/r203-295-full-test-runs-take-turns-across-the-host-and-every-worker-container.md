# Report r203: 295-full-test-runs-take-turns-across-the-host-and-every-worker-container.md

- Task: 295-full-test-runs-take-turns-across-the-host-and-every-worker-container.md
- Written: 2026-12-12T18:48:21.686Z

Task 295 is done, committed as 2ae8db00bc1a20aea7d94abcce74686001fb0fd3 on `task-295`. The user approved the merge into local `main` in the implementing session; that session runs it. Do not start a worker on 295.

**What it does.** Full `just verify` / `just test` runs of this repository take turns across the host terminal, sandboxed sessions, linked worktrees and worker containers, through `.claude/logs/verify-slots/` in the main checkout. A second run says what it waits for. No plugin file changed, so no version bump.

**Verification.**
- `just verify`: green (exit 0), run in the main checkout on files identical to the commit, with `main` at cd57465c. That was before 297 landed; the merge runs the full verification again on the merged result.
- The first two full runs failed on one existing test, `landing-192.test.ts` ("says what it waits for and proceeds once the lock is released"), a fixed 0.5 s race under load. This task changed that test to release the lock when the waiting message appears. It is outside the task's listed files.
- Real Docker probe in a throwaway repository: host waits for container, container waits for host, and the host takes over 31 s after a holding container is killed.

**Not verified, owed on the host by the user.** Start `just verify` in two different checkouts at once: (1) two Docker workers; (2) a sandboxed host session and a Docker worker; (3) the user's terminal and one of those. The second must say it waits, both must pass, and neither may print "NOT queued".

**Worktrees.** A branch that does not contain this merge still has the old queue script: merge `main` into it before relying on the queue.

**Follow-up.** 299 (each full test run records its duration, RAM and CPU) was added to this epic at the user's request, blocked by 295.
