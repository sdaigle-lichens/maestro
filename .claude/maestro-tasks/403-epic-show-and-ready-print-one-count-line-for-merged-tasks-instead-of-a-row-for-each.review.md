# Manager review — 403 (round 1)

## Goal
`epic show` and `epic ready` print one count line naming `--all` for settled tasks (done + landed merged + not flagged unmerged + no live session + no active worker), instead of one row per merged task. `--json` and every decision (what is ready, slots, waits) stay unchanged.

## Deviations
- None from the ticket's scope. The builder also wrote the tests (`epic-fold-403.test.ts`), because the ticket asks for them. @test will review them and add to them.
- `epics.ts` was not split (now about 3,970 lines). The roughly 60 added lines sit next to the formatting code they extend. The obvious split (post-mortems) is a concern this task doesn't touch.

## Decisions
- `formatEpic(view, fold?)` and `formatReady(view, fold?)` take an optional `FoldFacts`, built by a new `foldFactsFor(projectRoot, slug)` from the tracker, the claims and the worker records. Without `fold`, the output is byte-identical to before: that is what `--all` does, and what every existing caller and test gets.
- Done tasks with no landing record get their own count line. `pr-opened` and `refused` rows always stay. A `task:<NNN>` scope always prints its row. `show` prints the count of finished workers, and their names only with `--all`.
- Size on a fixture with 60 merged tasks: `show` goes from 5,694 to 887 bytes and `ready` from 4,433 to 1,018.
- Plugin version goes from 0.16.158 to 0.16.159 (one patch bump). The libs are rebuilt. The `.claude/scripts` mirrors wait for the host's `pnpm refresh:runtime`, so parity fails on 2 tests until then.

## Touches
apps/maestro/src/core/epics.ts (formatEpic, formatReady, foldFactsFor); plugin-entries/maestro-epic.ts; plugins/maestro/scripts/maestro-epic.cjs (--all, usage text); scripts/lib/maestro-epic.cjs (generated); skills/maestro-manager/SKILL.md (both size-cap tests pass); plugin.json; apps/maestro/test/core/epic-fold-403.test.ts.

## Sibling impact
404 and 405 (the same batch) may also touch maestro-manager SKILL.md, epics.ts and plugin.json. The ticket says this one merges first, and the one that merges second takes the next version number.

## Questions
None.
