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

## Commit request (land-the-task step 2)

Commit on task-403. Base: 6ea94f4ff03a8a67675b059d3b62e181bf95c255 (no commit on the branch yet).

### Verified
On the working tree at base 6ea94f4ff03a8a67675b059d3b62e181bf95c255 plus these changes: `just typecheck` ok, `just lint` ok, `just check` ok (from the final review). After the host refresh, `parity.test.ts` passes 44 of 44, and the affected tests pass 251 of 251 across 18 files (epic-fold-403, the epics and epic tests, and both maestro-manager size-cap tests). Full verification left to the landing (the `tested` run in the merge turn).

### Files (staged by path)
- .claude/agent-forks.json
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/maestro-epic.cjs
- .claude/skills/task-queue/SKILL.md
- apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md
- apps/maestro/src/core/epics.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/maestro-epic.cjs
- plugins/maestro/skills/maestro-manager/SKILL.md
- scribe-output/plugin-libs-parity.ast.json
- scribe-output/task-queue.ast.json
- apps/maestro/test/core/epic-fold-403.test.ts

This touches .claude skill files (task-queue, plugin-libs-parity), the published maestro-manager skill, .claude/scripts mirrors, .claude/maestro.json and .claude/agent-forks.json (version stamps written by the host refresh).

### Proposed message
```
feat(epic): show and ready fold merged tasks into one count line (403)

By default the text output of `maestro-epic.cjs show` and `ready` replaces every settled task
(done, landed merged, not flagged unmerged, no live session, no active worker) with one count
line naming the new `--all` flag. Done tasks with no landing record are counted on their own
line. pr-opened and refused landings, running, ready, unmerged and active-worker rows stay.
show prints the finished-worker count, with names under --all. A task:<NNN> scope always prints
its row. --json and the command decisions are unchanged. On a 60-merged-task fixture: show
5,694 -> 887 bytes, ready 4,433 -> 1,018.

Updates the maestro-manager skill (within its size caps), the task-queue and plugin-libs-parity
concept skills, plugin 0.16.159, the rebuilt lib and the .claude/scripts mirrors.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
