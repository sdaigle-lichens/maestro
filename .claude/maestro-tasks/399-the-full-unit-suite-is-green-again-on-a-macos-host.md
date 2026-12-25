# The full unit suite is green again on a macOS host

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

On main (893232cc) the maestro app's unit suite has 4 failing tests on the user's macOS host, in 3 files; every other test passes. They fail the same way with and without task 397, and when the three files run on their own. The recent recorded full runs that were green all ran in Linux containers. Task 317 worked on the same goal before (a green suite on macOS); this task does it for these tests. This is a test change only. The Mac was reset on 23 December 2026: that explains part (a), not parts (b) and (c).

(a) verify-slot, `a killed first run does not block its checkout`: the second run takes 9.7 to 12 seconds, against a limit of twice the 3-second stale window. On the same Mac before it was reset, the test took about 3.4 seconds, and every test that starts pnpm slowed down with it. Likely cause: the `pnpm` on PATH is now a launcher (here a Corepack shim) that keeps the real pnpm in the home folder, and the test setup gives every test an empty home. Confirmed outside the tests: with an empty HOME, `pnpm --version` downloads pnpm again; with the normal HOME it takes 0.06 seconds; in a folder that pins no version, a different pnpm is chosen. Confirm the cause inside the test first.

Fix it for any way of installing node and pnpm: find the real pnpm this repository uses once per run, before HOME is replaced, and make the tests start that one directly, as the vitest configuration already does for git on macOS. Don't depend on any installer's folders or variables. If the real pnpm can't be found, keep today's behaviour. HOME isolation, the time limit and the queue script don't change; if the cause is in the queue script, stop and ask the user.

Lead (unverified): a package manager sets `npm_execpath` to its own program for the scripts it runs; check that it is pnpm. It is absent when vitest is started directly. If no neutral way works, stop and ask the user rather than adding a case per installer.

Traps (unverified): the real program may not be named `pnpm`, while the recipes call it by that name, so a small temporary wrapper may be needed. The fixture should pin the version from the root package.json, but a pnpm of another version may then download the pinned one: pin only when the matching pnpm was found, if so.

(b) approval-guard-328, the two `with only the brace run failing is still allowed when clean` cases: the guard answers `recorder` instead of allowing. Read from the code, not confirmed by printing the refusal reason: the test makes the brace expansion fail on purpose, the trailing-globstar rule then fails closed and expands the word once more with globstar on, and the system bash of macOS (3.2) has no globstar, so the word is unread and refused. The guard-design skill records the refusal of a trailing `**` word on a macOS host whose only bash is 3.2 as an accepted limit (task 325). Confirm the reason first. If it holds, the tests must say what is expected on each kind of bash: allowed where the bash the guard uses has globstar, refused with that reason where it does not. Decide by testing that bash for globstar, not by platform. The guard's behaviour does not change; if the reason turns out to be something else, stop and ask the user before touching the guard.

(c) config-lock-388, `lists the holder's pid under Running now, after the First line and before the rm`: the test reads the /proc folder, which macOS does not have, and the product code that lists the holders is documented in its own comment as best effort, Linux only. Run this test on Linux only, naming that limit in the test, like the suite's other platform-limited tests.

Precondition: this task runs in a host session on macOS. A Linux or Docker worker cannot reproduce these failures and must not report them fixed. In a sandboxed session the recipes that verify-slot starts may not find `node` or `pnpm`: then the user runs that file and pastes the output.

## Acceptance criteria

- [ ] The done report gives the measured time of one pnpm start inside the test's environment on the macOS host, before and after the fix.
- [ ] On the macOS host the whole verify-slot file passes, with the test's time limit and the queue script unchanged.
- [ ] With the test's empty HOME and the machine offline, the tests that start pnpm pass with a launcher that stores pnpm in the home folder, and with a directly installed pnpm of the pinned version (a copy unpacked in a temporary folder will do). A directly installed pnpm of another version is no slower than today. The done report says how each was run and names any left as a host check.
- [ ] The fix names no installer, version manager, or installer-specific folder or variable.
- [ ] The tests' HOME is still a throwaway folder everywhere it is today.
- [ ] The two approval-guard-328 cases pass on a bash with globstar (allowed) and on a bash without it (refused, with the reason checked), chosen by testing the bash and not the platform; the approval guard's source is unchanged.
- [ ] The config-lock-388 holder test runs on Linux and is skipped elsewhere, with the documented Linux-only limit named in the test.
- [ ] No test is deleted or weakened, and no other test is newly skipped on any platform.
- [ ] At the landing, `just verify` is green on the macOS host, run unsandboxed by the user, with the user's output quoted in the done report.
- [ ] The done report lists the Linux run, including in a worker container (whose image sets its own Corepack folder), as a pending host check for the user, not as a worker result.

## Touched surfaces

- apps/maestro/test/core/verify-slot.test.ts
- apps/maestro/test/core/approval-guard-328-braced-recursive-glob.test.ts
- apps/maestro/test/core/config-lock-388.test.ts
- apps/maestro/vitest.config.ts
- apps/maestro/test/helpers/ (a new shared helper, only if needed)
- No published plugin file, so no plugin version bump

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** On the reset Mac the sandbox could not read the folders holding node, pnpm and pnpm's store, so the first @test round stopped before running anything. The user added two read paths to `.claude/settings.local.json`; the guardrails setup is being changed in ai-dev-tools to detect them.
  **Fix:** the two paths were added by hand; claude-tools 0.11.9 detects them when `/setup-claude-guardrails` runs.
- **Problem:** @test reported that a direct pnpm 12.30.1 failed because of the test environment. That run had never used 12.30.1: the new version lookup ran inside the repository, hit its pin and fell back to the launcher. Nothing in the run recorded which pnpm it used.
  **Fix:** `.claude/agents/test.md` asks for proof of each run condition from inside the run, reported in `commands_run`, and `maestro-review-checklist` treats an unproven condition as not met.
- **Problem:** @test passed the time-limited verify-slot test on single runs. Repeated runs by @reviewer failed 1 time in 6 (about 6.05 s against 6 s), because of the fixture pin suggested by the ticket's unverified trap.
  **Fix:** none
- **Problem:** Runs were reported as offline because they were sandboxed, but the npm registry answers through the sandbox proxy. A run is offline only with the proxy variables pointed at a closed port.
  **Fix:** `fast-test-suite` says how to make a run offline; the run-condition proof above covers the claim.
- **Problem:** @backend's hand-back label "backend fix applied; re-run the tests" brought no action line, and `next` named @reviewer instead of @test. The manager reopened @test by hand with `plan-step "@test" pending`.
  **Fix:** queued as task 401 (an agent with no planned step has its report ignored).
