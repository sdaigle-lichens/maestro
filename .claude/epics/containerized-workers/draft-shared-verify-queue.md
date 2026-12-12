# DRAFT, not in the queue: full test runs take turns across the host and every worker container

Drafted on 2026-12-11 at the user's request. Plan review done on 2026-12-12 (13 findings, all settled between planner
and reviewer; F2 decided by the user, F13 narrows it and the user has to be told). Nothing can start it. Before it is
written as a ticket: the user's yes to this version. The user does not want it started right away.
Epic: `containerized-workers`.

## What to build

`just verify` and `just test` are meant to let one full run go at a time on a machine (`scripts/with-verify-slot.mjs`,
`195`). The turn is a folder under the OS temp dir, so it only works between callers that share one. They often don't:

- The launcher mounts no temp folder into a worker container, so each container has its own queue.
- On the host, a sandboxed session has its own `TMPDIR` and the user's terminal uses `/tmp`, so those two don't
  queue for each other either. A test records this as a known limit.

On 2026-12-11 workers 288 and 252 started a full run 9 seconds apart, each in its own container. Both were stopped
unfinished, after about 17 and 15 minutes. Full runs on the host that day took 3 to 4.5 minutes, one 6.5. Competing
for the machine is the likely cause, not a proven one. Later that day, with 252 stopped, 288's full run passed in
7m16s in its container. 252's earlier run, beside 288's smaller tests, took 10m25s.

Make full runs of this repository take turns on one machine: the host terminal, sandboxed host sessions, linked
worktrees and worker containers. The promise is one full run at a time, not a shorter run.

1. **One shared folder.** Keep the queue in a folder under the main checkout's `.claude/logs/`, found from the main
   checkout and not from the temp dir. That folder is git-ignored and the launcher already mounts it writable in every
   container, so this needs no launcher change and no plugin release.
2. **A clear fallback.** A caller that can't use that folder (not writable, or missing when its container was
   launched) still runs, as today, but says that it is NOT queued and why.
3. **Safe takeover.** A holder is judged by whether its heartbeat changes while being watched for one stale window,
   never by comparing clocks. A dead run's turn is then taken over after about one window instead of at once, and the
   existing test that expects "at once" changes. Each turn carries its owner's token. `worker-lock.ts` is the pattern
   in this repository, without its process-id check: process ids mean nothing between a container and the host.
4. **A waiting line people see.** It names the checkout that holds the turn and since when. `just verify` and
   `just test` send all output to a log file today, so nobody sees it: it must show while they wait, in the root
   recipes and in the app's own.
5. **No duplicate run (the user's decision).** When a checkout already has a full run going or waiting, a second
   `just verify` or `just test` from it is refused, with "wait for the first". A waiting run must therefore leave a
   record too. A killed run must not block its checkout: the refusal holds only while the first run's heartbeat is
   alive. Only the `just` recipes refuse. A direct `pnpm verify` or `pnpm test` waits its turn, because `merge` and
   288's `tested` call those and would report a refusal as failed tests.
6. **The app's own recipes.** The `test` recipe in `apps/maestro/justfile` takes the turn, and its `verify` gets it
   through that recipe. The package's `test` script stays unwrapped: the root run calls it while it holds the turn.
7. **A shared folder workers can write.** Refuse a symlinked queue folder (run unqueued and say so). Run or trust
   nothing read from it, and print a holder's details only as one short line with a path and a time.

`MAESTRO_VERIFY_SLOTS` keeps its meaning (default 1, 0 turns the queue off). Code, tests, the two justfiles and the
docs are in scope. The script is development-only and never ships in the plugin.

Known limits, to write in the docs:

- direct `pnpm --filter` runs, single test files, and the lint and check that `verify` runs before its turn are not
  queued;
- a second clone of the repository has its own queue;
- `merge` and 288's `tested` hide the waiting line until they finish;
- a worker can hold the queue on purpose or by accident: `MAESTRO_VERIFY_SLOTS=0` is the way out;
- no first-come order.

Out of scope: making the suite itself faster, how often workers run it (a separate subject the user wants next),
container CPU or memory limits, a queue for other projects' tests.

## Acceptance criteria

- [ ] Two callers with different temp dirs, one in the main checkout and one in a real linked worktree, take turns (test; replaces the "known limit" test)
- [ ] A caller that can't use the shared folder, or finds it symlinked, runs and prints that it is not queued and why (tests)
- [ ] A holder whose heartbeat arrives keeps its turn; after a killed holder, exactly one of several waiters takes it within a bounded time; a holder that lost its turn never removes or refreshes the new holder's (tests)
- [ ] `just verify` and `just test`, run without FULL_OUTPUT, show the waiting line with the holder's checkout and start time while they wait (test or recorded check), in the root and in `apps/maestro`
- [ ] A second `just` full run from a checkout that has one going or waiting is refused with "wait for the first"; a killed first run does not block it (tests)
- [ ] A direct `pnpm verify` or `pnpm test` from the same checkout waits and then returns its own exit code (test)
- [ ] Holder details are printed as one bounded line (test)
- [ ] Existing behaviours kept, tests adapted: `MAESTRO_VERIFY_SLOTS` 0, 1 and 2, signals, the child's exit code
- [ ] No test reads or writes the real shared queue; the test file passes alone and inside `just verify`
- [ ] Git status stays clean in the main checkout and worktrees while a turn is held
- [ ] The test-maestro reference on hook and script tests describes the queue, the 10-minute command limit, "wait, do not start another", the refusal, `MAESTRO_VERIFY_SLOTS` and the known limits
- [ ] `just verify` green
- [ ] The done report gives the steps for the host check: two Docker workers together, then a sandboxed host session with a Docker worker, then the user's terminal with one of them; each time the second waits, both pass and neither prints "not queued"
- [ ] The done report lists the open worktrees that still have the old script, 252's and 288's included if open, and how each gets the new one

## Touched surfaces

- scripts/with-verify-slot.mjs
- apps/maestro/test/core/verify-slot.test.ts
- justfile and apps/maestro/justfile
- apps/maestro/.claude/skills/test-maestro/references/hook-script-tests.md
- No shared files with 288, but its `tested` command runs through this queue. No plugin version bump.

## Blocked by

None. Until every open worktree has this change, run one full test run at a time.
