# Report r321: 404-the-session-log-no-longer-records-0-percent-context-when-the-last-transcript-line-is-a-synthetic-message.md

- Task: 404-the-session-log-no-longer-records-0-percent-context-when-the-last-transcript-line-is-a-synthetic-message.md
- Written: 2026-12-26T03:23:01.182Z
- From session: token-saving-404

# 404 done: the session log no longer stamps 0 percent context after a synthetic transcript line

## Outcome
`deriveUsage` (apps/maestro/src/core/session-usage.ts) skips assistant lines whose model is `<synthetic>` and keeps looking back within its existing tail search, which still grows the window ×4 from 64 KB and still stops at 4 MB. A transcript with only synthetic lines stamps unknown, never 0. The skip is on the model name, not on a zero total: no other source of false zeros was found, and a real model with zero usage still stamps 0.

## Commit
7a8cc7b43589c08e61ce0662032a8f51d8e7de0d on task-404 (parent 6ea94f4f). It includes the rebuilt plugins/maestro/scripts/lib/maestro-session.cjs, its .claude/scripts mirror and the version stamps from the host's refresh:runtime, and plugin.json 0.16.158 -> 0.16.159 (the version is retaken in the merge turn if another task lands first).

## Run on it
- vitest test/core/session-usage.test.ts: 14/14 passed (8 existing, 6 new)
- vitest test/core/parity.test.ts: 44/44 passed (after the host refresh)
- typecheck, Prettier check, ESLint: clean
- full verification left to the landing (the tested run in the merge turn)

## Readers of the stamp checked (acceptance criterion)
- Session log badge and detail line: `latestContextUsage` in apps/maestro/src/renderer/src/utils/session-log.ts (about line 449) skips entries without a number, and components/context-usage.tsx renders nothing when there is no stamp. No change needed. A false 0 used to show as "~0%"; now the reading before it shows.
- Per-agent and per-run peaks: core/run-metrics.ts:185, 359 and 393 check for null or a number and take the maximum, so a 0 never raised a peak. No change needed.
- Average in the totals (`foldRun`): it averages each run's peak. A run with only false zeros used to average in as 0; now it is null and left out, which is correct.
- dev-stub/session-log.ts uses a truthy check but only writes dev data. Not changed.

## Findings
- Task 350's kept log has 861 entries, 71 with ctx_pct 0, and all 71 name the `<synthetic>` model, which confirms the cause. That task's transcript is not kept, so deriveUsage was run on test transcripts and on the generated bundle (with the old bundle as a check: it stamped 0 where the new one stamps the real reading or nothing), not on a real transcript.
- Old log entries keep their 0 stamps, as the ticket says.

## Post-mortem
Clean session: nothing recorded.

## Suggested ticket changes
None.
