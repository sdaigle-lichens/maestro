# 402: commit approval request

Requesting approval to commit the uncommitted work in /Users/samuel-d/Documents/gits/maestro-task-402 on branch task-402 (HEAD = base 9d825df8). Main is not brought in. The merge turn takes version 0.16.158.

## Proposed commit
fix(maestro): rebase checks uncommitted changes first and never suggests erasing them

Files: rebase-guard.ts, plugin-entries/maestro-session.ts, the rebuilt plugin lib maestro-session.cjs, maestro-task-status.cjs, plugin.json 0.16.155 -> 0.16.156, the .claude/scripts mirrors plus the version stamps in .claude/maestro.json and .claude/agent-forks.json (written by the host refresh), the two landing sub-concept docs, and the new test apps/maestro/test/core/rebase-uncommitted-402.test.ts (17 tests).

## Behaviour
1. Already up to date: says so, runs no git rebase, exits 0.
2. Uncommitted tracked changes other than never-commit paths, including the tracker and the task file: REFUSED before git runs. One message names every file and the next step. Untracked files alone do not refuse.
3. The writability check comes after the refusal. Its ! line is the task-status rebase command when never-commit files must step aside.
4. Never-commit paths step aside and come back as before.
5. After a failure: only differences from the state before the command are reported. No discard command is printed or run if the checkout had tracked changes before, decided before anything is set aside.

## The put-back defect @scribe found, and its fix
After a failed rebase where the only change was a never-commit file, the automatic put-back still ran switch --force / reset --hard / clean. The "before" snapshot was taken after holdPaths had set the file aside, so the checkout looked clean.
Fix (@backend round 3): restoreAfterFailedRebase takes a required hadTrackedChanges argument, read in rebaseTask before holdPaths. It switches, resets or cleans only when before.clean && !hadTrackedChanges. restoreCommand returns no discard line in that case either.
Tests that cover it, in rebase-uncommitted-402.test.ts:
- "a rebase that fails in a checkout whose only change is a never-commit file prints no discard command". It forces a real partial failure with a failing smudge filter and requires "rebase FAILED" and "could NOT be fully put back". It checks: no reset --hard or switch --force; src/c.txt kept and named; HEAD and branch unchanged; no rebase in progress; the set-aside folder holds the local copy. Mutation-checked by @backend: passing false makes it fail.
- "a clean checkout whose automatic put-back does not finish" (@test round 4). It requires the exact ! switch --force ... && reset --hard <head> line, equal to restoreCommand for a clean checkout.
- restoreCommand unit tests.

## What was run (all hand-backs recorded by the hooks, none marked by hand)
- After the host refresh, run by me:
  - parity.test.ts: 44 passed;
  - rebase-uncommitted-402, landing-209, landing-212, landing-212-qa: 69 passed, 1 skipped (pre-existing);
  - pnpm --filter maestro typecheck: exit 0.
- @test round 4: the 29 test/core files that mention rebase gave 1041 passed and 0 failed (13 expected-fail, 1 skipped). lint-file on the test: exit 0.
- @reviewer: SUCCESS. The 15 rebase, landing and parity files gave 320 passed; at the time only the 2 stale-mirror parity checks failed, and those are now green. just check and just lint passed.
- Cold review: SUCCESS, no blocking finding.
- @scribe: both landing docs updated; land-the-task section 3 still matches the printed messages.
- The full verification is left to the landing.

## Non-blocking warnings
- uncommittedTrackedPaths repeats the file-status lists of landing-guards.ts locallyModifiedPaths; landing-code.md says to keep them in step.
- The conflict message (STOPPED) still offers rebase --abort when never-commit files were set aside. This is unchanged and loses nothing, since the saved copy is named.
