# Commit 455 on task-455

Commit the optimistic question pick on the manager page: the list goes on the click, the answer shows at once as "Sending…", and it can't be sent twice.

Files (staged by path):
- apps/maestro/.claude/skills/managers-rail/SKILL.md
- apps/maestro/src/renderer/src/components/manager-chat.tsx
- apps/maestro/src/renderer/src/components/manager-question-options.tsx
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/test/renderer/manager-page-455-dom.test.ts
- apps/maestro/test/renderer/manager-pick-455.test.ts

Message: feat(maestro): a picked answer leaves the manager's chat at once (455)

Deviation accepted at manager review m025: when the question's message isn't loaded, the "Sending…" row hides on a matching user row timed no earlier than the click, read from the renderer's clock. This assumes the same machine's clock (local herdr managers only). It is stated in the `visiblePendingRows` comment and in the managers-rail skill.

Changes a skill: apps/maestro/.claude/skills/managers-rail/SKILL.md (the app's own docs skill, text only). Per the approval rules, a change to skills needs the user's answer.

Checks on the final tree (HEAD 2ac479e4 + working changes, write-tree 00ed04f1): `just typecheck` passed; `just affected-tests` 18 files, 604 passed, 0 failed; `just check` passed. Review: SUCCESS (round 2, after removing debug logs from a test). Full verification left to the landing (the merge turn's `tested` run).
No core, main, plugin, version or generated-lib change. No sandbox-skipped path touched.
Hand check for the user: pick an option on a live manager's page and see the list go at once.
