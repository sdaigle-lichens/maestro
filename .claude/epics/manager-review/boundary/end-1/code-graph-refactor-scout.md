ignored: 3 files outside the code index
PROPOSALS:
- apps/maestro/src/core/handoff-label.ts: extract-helper: scanRun repeats the same "is this entry older than this run's dispatch" check twice, once for edit entries (Date.parse of e.timestamp, NaN guard, then `< sinceMs - DISPATCH_SLACK_MS`, lines 222-223) and once for hand-back calls (lines 232-233). Extract one predicate, e.g. `earlierThanDispatch(timestamp, sinceMs)`, and call it from both places.
- apps/maestro/src/core/handoff-label.ts: extract-helper: the expression `e?.message?.content ?? e?.content` is written out three times (startsRun at line 131, the edit branch at line 220, the hand-back branch at line 228). A small `entryContent(e)` accessor would give the two transcript shapes one definition.
