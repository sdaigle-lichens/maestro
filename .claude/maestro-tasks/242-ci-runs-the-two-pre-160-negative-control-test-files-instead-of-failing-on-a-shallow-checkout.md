# CI runs the two pre-160 negative-control test files instead of failing on a shallow checkout

> **Closed without work (ticket review, 2026-12-10): obsolete.** Task 277 removed the negative control
> that ran the pre-160 plugin from `git archive` (see the header comment of
> `apps/maestro/test/core/interim-stop-160-qa.test.ts`); no test references commit `ea0a2b0` any more,
> so a shallow CI checkout no longer fails on it.

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The GitHub Actions verify job fails (run 47539330305, PR 27): 4 tests in apps/maestro test/core interim-stop-160-gaps.test.ts and interim-stop-160-qa.test.ts fail with 'fatal: not a valid object name: ea0a2b0'. Both files run git archive on the pinned old commit ea0a2b0 to build the pre-160 plugin for a negative control, and the workflow's actions/checkout step has no fetch-depth, so CI gets a depth-1 clone without that commit. Locally (full clone) they pass. lint, check and typecheck pass in CI. Wanted: CI fetches the history these tests need (fetch-depth: 0 on the checkout step, or a targeted fetch of that commit), so the negative controls still run in CI; and in any clone lacking the commit, those negative-control describes are skipped with a message naming the missing commit and how to fetch it, instead of failing with a git error. The rest of both files runs as before. Includes the workflow file and the two test files; no plugin change, so no version bump.

## Acceptance criteria

- [ ] The verify workflow's checkout makes commit ea0a2b0 available, and the CI run on a PR passes the four tests
- [ ] In a clone without ea0a2b0, the negative-control describes are skipped with a message naming the commit, and the rest of both files runs
- [ ] Full suite green locally

## Touched surfaces

- .github/workflows/verify.yml
- apps/maestro/test/core/interim-stop-160-gaps.test.ts, interim-stop-160-qa.test.ts
- no plugin files, no version bump; parallel OK with every queued task

## Blocked by

None — can start immediately
