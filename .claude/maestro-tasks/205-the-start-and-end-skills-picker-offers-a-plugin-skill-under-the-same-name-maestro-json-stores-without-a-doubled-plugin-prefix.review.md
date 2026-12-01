## Goal

The start/end skills picker (all five lists) offers exactly the id discovery returns: `code-graph:refactor-scout` for a plugin skill, `confidence-check` for a Maestro skill. What is picked is stored in that form.

## Deviations

- `knownSkillIds` also accepts the `maestro:<id>` form of Maestro's own skills, so an entry already stored that way is not flagged missing. The ticket only required the qualified and bare forms to be known.
- A previously stored doubled id such as `code-graph:code-graph:x` is not recognised and shows as missing. This is intentional.

## Decisions

- The id logic moved out of the route into a pure module so it can be tested without React or Electron.
- The bare `maestro` orchestrator skill is still excluded from the offered ids.
- No `plugins/` change, so no plugin.json bump.

## Touches

- `apps/maestro/src/renderer/src/utils/skill-list-ids.ts` (new: `offeredSkillIds`, `knownSkillIds`)
- `apps/maestro/src/renderer/src/routes/maestro.tsx` (`skillListId` removed; `available` and `known` use the new functions)
- `apps/maestro/test/renderer/skill-list-ids.test.ts` (new, 6 cases)

## Sibling impact

None found. Nothing else referenced `skillListId`. `discovery.ts` is untouched. Tasks 202 and 204 share no files.

## Questions

None.
