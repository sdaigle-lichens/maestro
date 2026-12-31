# 455 — manager review brief (round 1)

## Goal
On a manager's page, picking a question option hides the pick list at once and shows the answer at once as a "Sending…" row. The same answer can't be sent twice. Renderer only.

## Deviations
- To show the answer once when the question's message isn't in the loaded conversation and the transcript row arrives before main's answer, the "Sending…" row hides when a matching user row has a time no earlier than the click. The click time comes from the renderer's clock. This assumes the manager's Claude Code runs on the same machine's clock (true for local herdr managers).
- The builder found no other departure from the ticket.

## Decisions
- The route (page), not the list component, holds the hidden state, keyed by the question id. A second pick is refused synchronously. A refusal or a failed call ends the hidden state.
- On a pick, the section above the reply box goes too. When the question's message isn't in the conversation, the question text goes with it, as the ticket asks.
- Main's pick checks, core, the plugin version and the generated libs are unchanged.

## Touches
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/components/manager-question-options.tsx
- apps/maestro/src/renderer/src/components/manager-chat.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/.claude/skills/managers-rail/SKILL.md

## Sibling impact
None expected. The ticket says this can run in parallel with 437 and 453, which list no shared file.

## Questions
- Is the same-clock assumption for the transcript-before-main case acceptable?

Checks so far: `just typecheck` passed; `just affected-tests` passed (575 tests, 0 failed) on uncommitted tree 98c9811a. Acceptance tests come in the test step.
