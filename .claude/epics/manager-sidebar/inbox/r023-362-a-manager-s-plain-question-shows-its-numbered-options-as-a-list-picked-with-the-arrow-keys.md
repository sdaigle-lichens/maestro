# Report r023: 362-a-manager-s-plain-question-shows-its-numbered-options-as-a-list-picked-with-the-arrow-keys.md

- Task: 362-a-manager-s-plain-question-shows-its-numbered-options-as-a-list-picked-with-the-arrow-keys.md
- Written: 2026-12-27T00:08:48.217Z
- From session: manager-sidebar-362

# 362 done report

Outcome: done. Commit 6722e39ca071fcab538160aaa8cf2b155af7c875 on task-362 (one commit over 5216f47a).

What was run on it: typecheck ok; ESLint and Prettier clean; vitest test/core/managers.test.ts, test/renderer/manager-page-268.test.ts, test/core/manager-page-269.test.ts, test/renderer/manager-menu-269.test.ts: 173 passed, 0 failed. full verification left to the landing (the tested run of the merge turn).

Findings:
- Parser markedQuestionOptions / questionTextWithoutOptions in core/managers.ts; payload ManagerPinnedQuestion.options + displayText (per m006: question and invitation line without the options when the list shows; full text otherwise).
- Pick list in renderer/src/components/manager-question-options.tsx: list-scoped Up/Down/Enter and click, sends option.reply via managers.reply with the typed reply's refusal message; disabled while the manager is not waiting. 269 menus unchanged. No change under plugins/, no version bump.
- Not tested by code (hand check at acceptance per the ticket): arrow/Enter feel, a live manager receiving the reply.
- Known parser limits outside the skill's format (reviewer: acceptable): an indented invitation line right after the last option joins that option and its reply; the last numbered run wins; options on the marker's own line show twice.
- The commit includes a developer-doc edit to apps/maestro/.claude/skills/managers-rail/SKILL.md (a skill path; may matter for the host-run-change check at merge).

Post-mortem: clean session; nothing recorded.

Suggested ticket changes / follow-up: optional small parser follow-up — end an option run at an indented line that follows a blank line, so an indented invitation line is never sent as part of a reply.

Merge order: this task first; the live-updates task rebases onto the new options/displayText fields.
