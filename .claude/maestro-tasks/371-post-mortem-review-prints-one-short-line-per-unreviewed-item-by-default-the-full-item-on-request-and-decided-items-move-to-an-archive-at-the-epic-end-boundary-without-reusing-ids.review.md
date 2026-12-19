# Manager review — task 371 (round 1, direction brief)

## Goal
Make `post-mortem-review` print one short line per unreviewed item by default, add a full-item command, and at the epic end boundary move decided items to `post-mortem-archive.json` without reusing ids.

## Deviations
- None from the ticket. The full-item command chosen is `post-mortem-show <slug> <id>... [--json]` (the ticket allowed either it or `--full`), so the manager opens only the ids it needs.
- Group sources are now shown as task numbers (`x2; 301, 302`), not full task file names. This is part of the shortening.

## Decisions
- Archiving runs only at the end boundary, as the ticket says. An item decided after the boundary has run moves on the next `boundary <slug> end` call, which retries the archive even when the boundary already ran. It also runs on a finished epic that has no end skills.
- If the archive fails, the boundary line says `Post-mortem archive NOT done: …` instead of throwing, because the boundary is already claimed.
- Deciding an archived id is refused as "already decided (<status>) and archived", and nothing is written.
- `--json` review output is unchanged.

## Touches
- apps/maestro/src/core/epics.ts (post-mortem block), apps/maestro/src/core/epic-boundary.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts, plugins/maestro/scripts/maestro-epic.cjs (usage), regenerated lib maestro-epic.cjs
- plugins/maestro/skills/maestro-manager/references/post-mortem-review.md
- plugin.json 0.16.130 → 0.16.131
- tests: post-mortem-items-252 (output text only), new post-mortem-archive-371

## Measured
On token-saving's real post-mortem.json (50 items), `post-mortem-review` output went from 29,294 bytes (224 lines) to 7,193 bytes (54 lines), about 75% less.

## Sibling impact
Same epics.ts and lib bundle as 365 and 368: this task merges after them, merges main in and rebuilds the libs. The `.claude/scripts` mirrors need a host `pnpm refresh:runtime` before the commit; until then the parity test is red only for that reason.

## Questions
None.

## Verified
No commit yet (direction check only). Type check, lint, format check and the affected post-mortem and boundary tests pass. Parity is red pending the host refresh. Full verification left to the landing.

## Proposed commit (commit stop)

Base / current HEAD: bc84c00f965af68611864fc2f26c3592f69f1147. Files staged by path (17): .claude/maestro.json, .claude/scripts/lib/maestro-epic.cjs, .claude/scripts/maestro-epic.cjs, .claude/skills/task-queue/sub-concepts/delete-and-postmortems.md, .claude/skills/task-queue/sub-concepts/epics.md, .claude/skills/workers-and-landing/SKILL.md, apps/maestro/src/core/epic-boundary.ts, apps/maestro/src/core/epics.ts, apps/maestro/src/core/plugin-entries/maestro-epic.ts, apps/maestro/test/core/post-mortem-items-252.test.ts, apps/maestro/test/core/post-mortem-archive-371.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-epic.cjs, plugins/maestro/scripts/maestro-epic.cjs, plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/skills/maestro-manager/references/post-mortem-review.md, scribe-output/workers-and-landing.ast.json.

Verified before commit: type check, lint and format check green; parity, post-mortem-archive-371, post-mortem-items-252 and epic-boundary-cli: 118/118 passed after the host refresh:runtime. Reviews: reviewer-cold SUCCESS, test SUCCESS (11 archive tests), reviewer SUCCESS. Full verification left to the landing (the merge turn's tested run). The .claude/maestro.json change is only runtimeVersion 0.16.129 → 0.16.131, written by refresh:runtime.

```
feat(epics): short post-mortem-review lines, post-mortem-show, archive decided items at the epic end (371)

post-mortem-review prints one short line per unreviewed item (id, priority,
topic, 100 chars of description, no evidence); post-mortem-show <slug> <id>...
prints the full item from post-mortem.json or post-mortem-archive.json. The
epic end boundary (also on an already-ran re-run) moves decided items to
post-mortem-archive.json, the outcome on its own line; ids count across both
files and deciding an archived item is refused. On token-saving's real file the
review output drops from 29,294 to 7,193 bytes. Libs rebuilt, mirrors
refreshed, plugin 0.16.131, manager reference and dev skills updated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
