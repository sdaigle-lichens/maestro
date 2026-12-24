# The full unit suite is green again on a macOS host

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

On main (893232cc) the maestro app's unit suite has 4 failing tests on the user's macOS host, in 3 files; every other test passes. They fail the same way with and without task 397, and when the three files run on their own. The recent recorded full runs that were green all ran in Linux containers. Task 317 worked on the same goal before (a green suite on macOS); this task does it for these tests. This is a test change, with a possible code change to the full-run queue script (only if the diagnosis below calls for it).

(a) verify-slot, `a killed first run does not block its checkout`: the second run takes 9.7 to 12 seconds on macOS, against a limit of twice the 3-second stale window. The cause is unknown, so diagnose first: measure how the time splits between the start-up of the recipe and the package manager, the check of the checkout's record, and the wait for the dead run's turn. Two leads, both assumed, unverified: start-up on macOS is slow enough to fill the rest of the limit; or the dead run's record and its turn cost two stale windows one after the other instead of one. If it is two windows, or anything else in the queue script, fix the script. If it is only start-up time, make the test measure the wait without the start-up, so that it still fails when the two windows add up. Raising the limit alone is not a fix.

(b) approval-guard-328, the two `with only the brace run failing is still allowed when clean` cases: the guard answers `recorder` instead of allowing. Read from the code, not confirmed by printing the refusal reason: the test makes the brace expansion fail on purpose, the trailing-globstar rule then fails closed and expands the word once more with globstar on, and the system bash of macOS (3.2) has no globstar, so the word is unread and refused. The guard-design skill records the refusal of a trailing `**` word on a macOS host whose only bash is 3.2 as an accepted limit (task 325). Confirm the reason first. If it holds, the tests must say what is expected on each kind of bash: allowed where the bash the guard uses has globstar, refused with that reason where it does not. Decide by testing that bash for globstar, not by platform. The guard's behaviour does not change; if the reason turns out to be something else, stop and ask the user before touching the guard.

(c) config-lock-388, `lists the holder's pid under Running now, after the First line and before the rm`: the test reads the /proc folder, which macOS does not have, and the product code that lists the holders is documented in its own comment as best effort, Linux only. Run this test on Linux only, naming that limit in the test, like the suite's other platform-limited tests.

Precondition: this task runs in a host session on macOS. A Linux or Docker worker cannot reproduce these failures and must not report them fixed. In a sandboxed session the recipes that verify-slot starts may not find `node` or `pnpm`: then the user runs that file and pastes the output.

## Acceptance criteria

- [ ] The done report gives the measured cause of the verify-slot delay on macOS, with the time spent in each part.
- [ ] The verify-slot test passes on macOS and still fails when a killed run's record and turn cost two stale windows one after the other, shown by breaking the script that way once and reverting it; the fix is not only a larger limit.
- [ ] The two approval-guard-328 cases pass on a bash with globstar (allowed) and on a bash without it (refused, with the reason checked), chosen by testing the bash and not the platform; the approval guard's source is unchanged.
- [ ] The config-lock-388 holder test runs on Linux and is skipped elsewhere, with the documented Linux-only limit named in the test.
- [ ] No test is deleted or weakened, and no other test is newly skipped on any platform.
- [ ] At the landing, `just verify` is green on the macOS host, run unsandboxed by the user, with the user's output quoted in the done report.
- [ ] The done report lists the Linux run as a pending host check for the user, not as a worker result.

## Touched surfaces

- apps/maestro/test/core/verify-slot.test.ts
- apps/maestro/test/core/approval-guard-328-braced-recursive-glob.test.ts
- apps/maestro/test/core/config-lock-388.test.ts
- scripts/with-verify-slot.mjs (only if the diagnosis finds the cause there)
- No published plugin file, so no plugin version bump

## Blocked by

None — can start immediately
