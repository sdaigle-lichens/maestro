# post-mortem-review prints one short line per unreviewed item by default, the full item on request, and decided items move to an archive at the epic end boundary without reusing ids

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today `post-mortem-review` already lists only unreviewed items, grouped and counted, but prints each item's full description and evidence. Change its default output to one short line per item: id, topic, priority or status, and about 100 characters of the description, with no evidence. Add a way to get the full item (`post-mortem-review --full`, or `post-mortem-show <slug> <id>`; pick one and name it in the manager's post-mortem review reference). At the epic end boundary, items already decided move from `post-mortem.json` to `post-mortem-archive.json` beside it. Ids keep counting across both files: a new item never reuses an archived id, and show and decide find an archived item (decide on an archived item says it is already decided). Code changes in the epics module's post-mortem block and the epic boundary step, the hand-written `maestro-epic.cjs` CLI (parsing and usage text) with its `.claude/scripts` mirror, the plugin-entry source, regenerated libs, tests, the post-mortem review reference, and a plugin.json patch bump. State the saving against today's `post-mortem-review` output on token-saving's real file, measured.

## Acceptance criteria

- [ ] post-mortem-review's default output is one short line per unreviewed item, with no evidence; the full item is one named command away.
- [ ] At the epic end boundary, decided items move to post-mortem-archive.json; unreviewed items stay.
- [ ] A test shows a new item after an archive gets an id higher than every archived id.
- [ ] A test shows show (or --full) and decide find an archived item.
- [ ] The existing post-mortem test (post-mortem-items-252) is updated only for the new default output; its other checks still pass.
- [ ] maestro-manager/references/post-mortem-review.md uses the new output and names the full-item command.
- [ ] The done report states the measured output size before and after on token-saving's post-mortem.json.
- [ ] Libs rebuilt, mirrors refreshed (host refresh:runtime), parity test green, plugin.json patch bump; full verification green at the landing.

## Touched surfaces

- apps/maestro/src/core/epics.ts (post-mortem block)
- apps/maestro/src/core/epic-boundary.ts (end boundary)
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- plugins/maestro/scripts/maestro-epic.cjs and its .claude/scripts mirror
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/skills/maestro-manager/references/post-mortem-review.md
- apps/maestro/test/core/post-mortem-items-252.test.ts and new tests
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK; merge after 365 and 368 (epics.ts, libs); whoever merges later merges main in, rebuilds libs and has the host run refresh:runtime

## Blocked by

None — can start immediately
