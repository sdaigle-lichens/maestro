# 453 — builder-listed broken tests (before the test step), round 3

## brokenTests
- `apps/maestro/test/core/handoff-payload-453.test.ts`: two tests still use the old Refactor fix labels. Reason: the manager's q010 answer renamed the "a finding's fix is done ..." labels to "a fix (of a refactor finding, or asked for by @reviewer or @test) is done and ...".
- `apps/maestro/test/core/handoff-payload-453.test.ts`: the test that expects 2 backend-to-cold-review edges in Refactor now finds 3. Reason: q010 adds a success edge from each builder to reviewer--cold-review.
- `apps/maestro/test/core/parity.test.ts` (066, 087) and `apps/maestro/test/core/worktree-merge.test.ts` (076). Reason: not a test change; the `.claude/scripts` mirrors stay stale until the host runs refresh:runtime.

## Builder's test run
- Command: `just affected-tests` (repo root)
- Result: 5034 passed, 6 failed (all listed above), 9 skipped
- Tree: base d886e588 + uncommitted, tree f0db0ea8
