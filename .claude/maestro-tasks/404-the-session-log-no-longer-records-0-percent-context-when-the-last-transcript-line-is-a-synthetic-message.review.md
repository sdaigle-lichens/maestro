# 404 — manager review, round 1 (direction brief)

## Goal
`deriveUsage` skips the `<synthetic>` placeholder assistant lines that Claude Code writes, so the session-log stamp keeps the last real context reading. A transcript with only placeholders gives unknown, never 0.

## Deviations
None. The skip is on the model name `<synthetic>`, not on a zero total, as the ticket says. @backend found no other source of false zeros.

## Decisions
- The skip happens inside the existing tail loop, which still grows the window ×4 and still stops at 4 MB. No new read path was added.
- Readers of the stamp were checked and none was changed: `latestContextUsage` in the renderer's `session-log.ts` skips entries without a number; the peaks in `run-metrics.ts` take the maximum, so 0 never raised one; `foldRun` averages the peaks, and a run with only false zeros now becomes null and is left out, which is correct. Old log entries are not rewritten.

## Touches
- apps/maestro/src/core/session-usage.ts
- apps/maestro/test/core/session-usage.test.ts (4 new tests)
- plugins/maestro/scripts/lib/maestro-session.cjs (rebuilt)
- plugins/maestro/.claude-plugin/plugin.json: 0.16.158 to 0.16.159 (one patch bump; the version is retaken if another task merges first)

## Sibling impact
The `.claude/scripts/lib/maestro-session.cjs` mirror waits for the host's `pnpm refresh:runtime` at the landing. Until then, only the parity test's two mirror checks fail. Merge order with the parallel "shorter show" task is as the ticket says: that task first, then this one brings in main and rebuilds.

## Questions
None.
