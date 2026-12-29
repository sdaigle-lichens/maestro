# Report r051: 440-the-manager-page-shows-a-working-row-in-the-chat-stops-jumping-while-you-read-and-its-answer-options-work-from-the-keyboard.md

- Task: 440-the-manager-page-shows-a-working-row-in-the-chat-stops-jumping-while-you-read-and-its-answer-options-work-from-the-keyboard.md
- Written: 2026-12-29T18:53:32.085Z
- From session: manager-sidebar-440

Outcome: done
Task: 440-the-manager-page-shows-a-working-row-in-the-chat-stops-jumping-while-you-read-and-its-answer-options-work-from-the-keyboard.md
Commit: fe8acc81fb37bc60494a26e5adeb0f43dea5987b on task-440 (base a65afb7248b2)
Ran on it: just typecheck pass; just affected-tests 620 passed / 0 failed (13 files), run on the identical tree just before the commit. Full verification left to the landing (tested in the merge turn).

Built: items 1-5 + manager layout item (compact one-row header, wider chat). Working row replaces the old line; follow-only-at-bottom with "New messages" button (a waiting row replaced by its own transcript row doesn't raise it, per m012 ruling); "Sent · not confirmed as read"; refusal clears on question change, send or pick, and survives the 436 reload; keyboard options (arrows from empty box, Tab/Shift+Tab, Enter, Esc, no focus trap, disabled list never picks). Pure helpers in new utils/manager-page-view.ts; moveOptionHighlight (manager-page.ts) owns the one-step move. unmatchedPendingReplies one-to-one match unchanged (441).
Docs: managers-rail SKILL.md (stamped 1.9) and workers-and-landing sub-concepts/manager-page.md (436's idle/done status and open-menu refusals), checked against code.
Tests: new manager-page-view-440.test.ts (44); manager-page-268.test.ts 2 tests updated in place, none deleted.
No main-process, core, guarded or plugins/ file changed: no version bump.
Host-run paths changed: .claude/skills/** (workers-and-landing sub-concept) and apps/maestro/.claude/skills/** (merge needs the user's recorded answer).

Findings / doubts:
- Reviewer round 1 FAIL (duplicate Up/Down rule) -> @refactor -> @frontend fix -> re-review pass.
- just affected-tests refused by a hook to @reviewer and @refactor (not read-only); they relied on builder/tester runs on the same tree.
- No DOM tests: route scroll, focus, notice clearing and layout classes are unverified by automation.
- git commit printed "Unable to create .../.git/packed-refs.lock: Read-only file system"; commit and branch ref are fine.
- scribe: extract + apply skipped (managers-rail not in scribe.config.json).

Hand checks for the user in the app: working row shows and hides with the state; scroll up while new messages arrive (New messages appears, clears at the bottom); answer a question with only the keyboard (Down from empty box, Tab, Enter, Esc); header and message width in wide and narrow windows.

Suggested follow-up: a DOM-level test setup for the manager route (scroll and focus).
