## Goal
When the approval guard hook refuses approve/approval-escalate from a session that is not any epic's recorded manager, the refusal names the recorded manager, this session's stored name, and says to ask the user, then run set-manager <slug>. The epic CLI's own refusal gets the same ask-the-user wording.

## Deviations
None. No new tests yet (@test step owns them).

## Decisions
- Hint helper renamedManagerHint lives in approval-guard.ts and is exported through the maestro-epic plugin entry; the hook picks the epic from --task, else lists every epic with its manager.
- No hint for a recorded worker or a session with no stored name.
- maestro-manager skill left unchanged.

## Touches
approval-guard.ts, plugin-entries/maestro-epic.ts, maestro-approval-guard.js, maestro-epic.cjs, generated lib maestro-epic.cjs, plugin.json (0.16.28).

## Sibling impact
Same guard code as 237 and 234; plugin version and libs may need a rebase and rebuild at merge.

## Questions
None.
