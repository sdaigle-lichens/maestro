# 270 merge turn: commit approval request for the hint fix

Task: 270-the-manager-reply-box-completes-skills-agents-and-files-and-keeps-a-draft.md. Branch task-270, HEAD 76e1c368c5dd5ec19bcb99a0a218e3d3e277a1c7: the merge of 72eb5e66 (including 269), made under the approval for 919b1e44.

## Changed (uncommitted)
- M apps/maestro/src/renderer/src/components/manager-reply-box.tsx
- M apps/maestro/src/renderer/src/routes/manager.$key.tsx

When 269's menu buttons show, the disabled reply box now reads "The manager is blocked on a menu: use the buttons above." instead of "answer this in herdr". `ManagerReplyBox` gets a `menuShown` prop, set from `hasMenu`. With no buttons, the old text stays. This was the manager's request.

## Verified
- @frontend: type check, lint and the 8 affected test files (278 tests) pass.
- @reviewer re-review of the merge resolution and this fix: SUCCESS. Nothing from either side was lost. Type check, lint and Prettier check are clean, and 7 test files give 190 passed.
- Warnings, not blocking: no unit test covers the new hint (checked by hand at acceptance); and if a send is refused, main's "answer this in herdr" text can still show next to the buttons (a race only).
- Full verification left to the landing: the `tested --base 72eb5e66` run comes right after this commit.

## Proposed commit message
```
fix(maestro): reply box points at the menu buttons when the manager is blocked on one (270)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
