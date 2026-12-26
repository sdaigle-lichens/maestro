# Commit review: task 406, round 2

Stop: `commit` on branch `task-406`, on top of `4c1ce96a`. Nothing is committed yet.

## Proposed commit message

```
fix(maestro): keep Docker worker hooks under organization managed settings

An organization's remote managed settings make Claude Code ignore the mounted
managed file, so no Maestro hook or guard ran in a Docker worker. The launch
settings now carry the hooks, deny rules and exclusions too, the three deny-only
guards never stand down, and a worker whose hooks do not run stops at the start
step and at the commit stop.

Task: 406

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
```

## Changed

58 files: app core and the new `worker-hook-proof.ts`, six plugin scripts, two rebuilt libs, the `.claude/scripts` mirrors, tests, skill texts, `guarded-files.txt`, the probe note. Plugin version 0.16.156.

## Did

- @backend: the fix; round 2 fixed the review's blocker.
- Manager review: on-track. Cold review: two rounds, no blocker.
- @test: new tests for the launch settings, the proof and an older lib.
- @reviewer: round 1 FAIL (the heartbeat would stop silently beside an older lib), round 2 SUCCESS.
- @scribe: 11 skill files. The orchestrator then corrected one row it had missed (`hooks.md`, secret guard).

## Deviations from the ticket

- The commit stop is stricter: it also needs this container's own start mark (accepted by the manager).
- `managed-copy-owns-guard-321.test.ts` is deleted: it tested only the removed function.

## Verified

On the uncommitted tree over `4c1ce96a`:

- Type check, lint of the changed files and Prettier pass (agents' runs).
- Affected tests: the reviewer's last run had 487 passed and 2 failed, both stale mirrors in `parity.test.ts`. After the refresh, `parity.test.ts` passes, 44 of 44.
- **Still failing in the sandbox:** `advance-branch-218.test.ts` (the same 9 failures in unmodified main) and `refresh-runtime-script.test.ts` (EPERM on a copy; passes in main; a copy of main's own plugin to the same folder fails too). The sandbox is the suspected cause, not proven. The landing run outside the sandbox must settle both.
- full verification left to the landing

## Not tested

- Real remote managed settings, `allowManagedHooksOnly`, Code Mode's REPL, an interactive session, the shipped code on a real container `/proc`.
- No new test was run with its fix removed; the reviewer judged from the code that they would fail.
- The proof does not stop a session that forges its files.
