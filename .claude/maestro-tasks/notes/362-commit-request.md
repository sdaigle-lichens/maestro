# 362 — commit request (stop: commit, on top of 5216f47aec409277ca77c4fe539dc0319a2aebb8)

## Proposed commit message
```
feat(maestro): pick a manager's plain-question options from a list (362)

Parse the numbered options of the open [maestro-question] message in core
(markedQuestionOptions, questionTextWithoutOptions) and carry them in the
manager page payload (options, displayText). The manager page shows them as a
list: Up/Down moves the highlight, Enter or a click sends "<number>. <text>"
through the existing managers.reply path with the typed reply's refusal rule.
Questions with no parsable options show as plain text, as before.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files (staged by path)
- apps/maestro/src/core/managers.ts, contracts.ts, manager-page.ts
- apps/maestro/src/shared/ipc.ts
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/components/manager-question-options.tsx (new)
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/test/core/managers.test.ts, apps/maestro/test/renderer/manager-page-268.test.ts
- apps/maestro/.claude/skills/managers-rail/SKILL.md (developer doc: the concept skill for the manager page; a skill change, so it may need the user's answer under rule 3)

## Did
- @backend: option parser + page payload. @frontend: pick list; manager direction m006 (displayText without the options). @test: 13 parser/displayText tests, 2 page tests, 4 key-state tests. @reviewer: SUCCESS, no blockers. @scribe: managers-rail skill updated.

## Deviations
- None from the ticket. No change under plugins/, no version bump. Known parser limits (outside the skill's format): indented invitation line joined into the last option; last numbered run wins; options on the marker line show twice.

## Verified
- On the uncommitted tree over 5216f47aec409277ca77c4fe539dc0319a2aebb8: typecheck ok; ESLint and Prettier clean; vitest managers.test.ts, manager-page-268, manager-page-269, manager-menu-269: 173 passed, 0 failed.
- full verification left to the landing (the tested run of the merge turn).
