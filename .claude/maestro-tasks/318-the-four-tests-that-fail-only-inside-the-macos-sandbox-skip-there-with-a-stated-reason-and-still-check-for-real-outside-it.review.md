# Task 318 — commit review

Worktree: /Users/samueldaigle/Documents/gits/maestro-task-318 (branch task-318, base a3a78fb2)

## Changed

- apps/maestro/test/core/run-script.test.ts: narrow sandbox skip for the maestro-sandbox-allow.cjs comparison case
- apps/maestro/test/core/epic-doorbell-246-qa.test.ts: sandbox skip for the three channel-flag tests
- apps/maestro/test/core/landing-212.test.ts: repo-local git identity in the fixture template
- apps/maestro/.claude/skills/test-maestro/references/hook-script-tests.md: two short harness notes

Nothing under plugins/ changed; no version bump (test-only).

## Did

- @test: found the root causes, added the condition-detected skips and fixed the landing-212 fixture identity
- @reviewer: SUCCESS. Re-ran the three files in the sandbox and checked the skips are narrow, no assertion was loosened and plugins/ is untouched
- @scribe: added the two harness notes to the test-maestro reference

## Root causes

- run-script: inside the sandbox, a child started as bare `node` reports process.execPath as `node`. The script's ENOENT message names execPath, so the real side prints `node` and the in-process side prints the full path. The runner is correct, so this is the sandbox. The skip applies only when a probe child reports a non-absolute execPath AND the script is in PRINTS_EXEC_PATH (only maestro-sandbox-allow.cjs).
- doorbell (3): the sandbox refuses `ps` and macOS has no /proc, so the parent command line can't be read and the flag reads UNKNOWN. The test skips only when its own command line can't be read the same way.
- landing-212 (3): product code is fine. The merge path's bookkeeping commit needs an identity from config or env, and the fixture repos had none of their own. They now get a repo-local user.name and user.email.

## Deviations from the ticket

None.

## Verified

- Commit: not yet committed (the work is on worktree HEAD a3a78fb2 plus the diff above).
- Inside the sandbox: 3 files, 70 passed / 6 skipped (4 new sandbox skips with reasons, 2 pre-existing). landing-212: 38 passed / 1 pre-existing skip, both with GIT_CONFIG_GLOBAL pointing at a useConfigOnly empty config and normally.
- apps/maestro typecheck exit 0; eslint and prettier clean on the three files.
- Host check for the user (outside the sandbox): `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-318/apps/maestro exec vitest run test/core/run-script.test.ts test/core/epic-doorbell-246-qa.test.ts`. All four tests should run and pass. Negative control: temporarily change the script's error text and confirm the run-script case fails.
- Full verification left to the landing.

## Merge plan (merge stop)

- Committed: task-318 at 82ce16d7894ba25fd33fc8c8d84b1f29ae6e181e (commit approved via r249).
- Full verification: `pnpm verify` recorded GREEN on 82ce16d7 (tested --base a3a78fb2). Host check outside the sandbox: 36 passed / 1 pre-existing skip.
- merge-plan: READY, main is 0 behind, merges clean. One step: `maestro-task-status.cjs merge 318-…md` (--no-ff into main, removes the worktree, deletes the branch; its verify step is skipped because the merged code is identical to 82ce16d7). Bookkeeping (epic state, inbox r249/r250, post-mortem.json, this review file, status.json) is committed by the merge itself.

## Proposed commit message

```
test(maestro): skip four sandbox-only failures on a detected condition; give landing-212 fixtures a git identity

Task 318. run-script's maestro-sandbox-allow.cjs comparison skips only when a
bare `node` child reports a non-absolute execPath (the macOS sandbox); the
three doorbell flag tests skip only when the launch command cannot be read
(ps refused, no /proc). Outside the sandbox all four run unchanged. The
landing-212 fixture repos get a repo-local user.name/user.email so the merge
path's bookkeeping commit works with no global identity.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
