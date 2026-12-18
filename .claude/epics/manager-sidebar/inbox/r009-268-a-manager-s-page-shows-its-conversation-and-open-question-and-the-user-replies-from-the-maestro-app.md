# Report r009: 268-a-manager-s-page-shows-its-conversation-and-open-question-and-the-user-replies-from-the-maestro-app.md

- Task: 268-a-manager-s-page-shows-its-conversation-and-open-question-and-the-user-replies-from-the-maestro-app.md
- Written: 2026-12-18T14:46:56.117Z
- From session: manager-sidebar-268

# Done report: task 268 (worker manager-sidebar-268)

## Outcome
Done. The manager page at /manager/$key shows:
- the conversation, with tool activity collapsed;
- the newest unanswered marked question, pinned above the reply box;
- a reply box that sends through `herdr agent prompt` only while the manager is idle or done, and otherwise refuses with the reason and types nothing;
- a blocked manager's screen (`herdr agent read`) with "answer this in herdr";
- "Open in herdr" (`herdr agent focus`);
- a hint when the project has `manager_plain_questions` off.

A reply starting with `<` now clears the needs-you badge, using the same openQuestionIndex rule as the pin.

## Commit
0b40a20d1a7f346922b852a3bf09fe9374cc436b on task-268 (base c695e7a2). 13 files under apps/maestro; nothing under plugins/, so no version bump and no refresh:runtime.

## Verification
- `just typecheck` (apps/maestro) ok. Prettier and ESLint clean.
- vitest on test/core/managers.test.ts, test/renderer/manager-page-268.test.ts and test/renderer/managers-rail-267.test.ts: 107 passed, 0 failed (run by @test, then again by @reviewer, on the same code as 0b40a20d).
- Full verification left to the landing (the `tested` run in the merge turn).

## Findings
- Workflow: default. Every step ended in success. Manager review m003 was on-track, and guard-diff-check printed skip.
- Known gap: the `description` in the managers-rail SKILL.md frontmatter still omits the manager page. The auto-mode check refused the scribe's frontmatter edit; the body is updated.

By-hand acceptance list (manager m003 note):
- A reply sent to a live, waiting manager reaches its pane and is answered in a new turn shown on the page.
- 'Open in herdr' focuses the manager's pane.
- A reply starting with '-' sent to a live manager: check that herdr doesn't read it as an option (if it does: a follow-up ticket, not a blocker).
Accepted as is (m003): a closed tag pair reply like <b>2</b> keeps the badge; manager messages shown as plain text; no render test of the page.

## Post-mortem
p003: the stale epic view in the container needed a --resume restart.
p004: the reviewer's Skill tool and the scribe's frontmatter edit were refused.
p005: mark-task-done was in the plan, so the first `done` refused.

## Suggested ticket changes
- Possible follow-up, only if the hand check shows herdr reads a reply starting with `-` as an option.
- Add the manager page to the managers-rail skill's frontmatter description.
