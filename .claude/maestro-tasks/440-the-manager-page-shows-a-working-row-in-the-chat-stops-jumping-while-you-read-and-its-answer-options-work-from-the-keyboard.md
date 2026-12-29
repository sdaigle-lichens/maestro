# The manager page shows a working row in the chat, stops jumping while you read, and its answer options work from the keyboard

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Desktop app, manager page (the page opened from a manager's avatar). A renderer change in source code, its renderer tests, and two skill documents. No change to the main process, the page's data contract, the reply/pick/menu rules or the guarded core files: everything shown comes from the page data already loaded (`live`, `state`, `entries`, `pinnedQuestion`) and the route's own memory.

1. Working row. Remove the line "The manager is working: it reads your message during or after its current turn." from under the reply box (constant, its use in the reply hint, its tests). Instead, while the page is live and its state is `working`, show a small animated row reading "Working…" at the very end of the conversation, after the waiting rows, on the manager's side. It goes away when the state is waiting, blocked or null, or the manager is not live. It is not a conversation entry and claims nothing about which tool runs. The other reply hints (blocked, not running) and the pick hint shown while the manager works stay.

2. No jumping. Today every new row scrolls the conversation to the bottom. Follow new rows only when the user is already at (or within a small margin of) the bottom. Otherwise keep the reading position and show a small "New messages" button over the end of the conversation; clicking it goes to the bottom, and it disappears once the bottom is reached by any means. Opening a manager's page starts at the bottom, and the user's own send or pick always goes to the bottom. The working row appearing or disappearing never raises the button by itself.

3. Shorter label under a sent message still waiting for its transcript row: "Sent · not confirmed as read", whatever the state at send time. It still never says the manager read it, nor that it is unread.

4. Old refusals clear. The sentence shown after a refused pick stays until the user leaves the page. Clear it on a successful send or pick, when a new pick starts (as today), and when the open question later changes. Keep what task 436 needs: a refusal causes a reload that can itself replace or remove the question, and the sentence must survive that reload. So compare with the question shown after that reload, not with the one that was picked.

5. Answer options from the keyboard (user request: control the answers with the arrows and Tab). The option list already handles Up, Down and Enter, but only once it has focus. Add:
- From the reply box, when it is empty, its `/` and `@` list is closed and options are shown, Up or Down moves focus to the option list. With any text in the box, arrows keep moving the caret; with the completion list open, they keep moving in that list.
- In the option list, Tab goes to the next option and Shift+Tab to the previous one, as Down and Up do. Tab on the last option leaves the list forward to the reply box, and Shift+Tab on the first leaves it backward, by the browser's normal focus order, so keyboard focus is never trapped. Entering the list by Tab starts on the first option, and by Shift+Tab on the last.
- Enter picks the highlighted option, through the existing pick path and its checks. Escape returns to the reply box without picking.
- The list never takes focus by itself when a question arrives, so an Enter meant for the reply box never picks an answer. The focused list and its highlighted option are clearly visible, and a short hint names the keys.
The Approve/Reject and Allow/Deny buttons keep their present behaviour: no new shortcut there.

Put the decisions (show the working row, follow or not, clear the refusal, what a key does in the box and in the list) in pure helpers beside the page's existing ones, so they are tested without a browser. A key helper the route and both components share has one owner: the page's helper module, or a new module beside it if that reads better.

6. Skill documents. Bring the managers-rail skill up to date with all of the above. Also add to the workers-and-landing skill's manager-page sub-concept what task 436 left out: a pick is also refused unless herdr names a waiting status (`idle` or `done`), and while the manager has a menu (`AskUserQuestion`) open in the transcript read. Check both against the code before writing them.

User decisions (2026-12-29): all of the above approved. Left out on purpose: showing which tool the manager is using live, message times, loading older messages.

## Acceptance criteria

- [ ] The old working line is gone from the page and from the source; the reply box shows no text in its place while the manager works, and still accepts a message
- [ ] While the page is live and `working`, one "Working…" row shows after the last conversation and waiting row; none shows when waiting, blocked, not live or with a null state
- [ ] The working row's animation stops when the system asks for reduced motion, its meaning does not depend on colour or motion, and it is announced politely at most once per working period, not on every page refresh
- [ ] New rows scroll the conversation only when the user was at the bottom; otherwise the position is kept and a keyboard-reachable "New messages" button goes to the bottom, then disappears
- [ ] Opening a page starts at the bottom, and the user's own send or pick goes to the bottom; the working row alone never raises the button
- [ ] A waiting sent message reads "Sent · not confirmed as read" in both states
- [ ] A refused pick's sentence survives the reload that refusal causes, even when that reload changes or removes the question, and is cleared by a later question change or a successful send or pick
- [ ] From an empty reply box with options shown, Up or Down moves focus to the options; with text in the box or the completion list open, the arrows behave as today
- [ ] In the options, Up/Down and Tab/Shift+Tab move the highlight, Enter picks, Escape returns to the reply box; Tab on the last option and Shift+Tab on the first leave the list, so focus is never trapped
- [ ] A new question never moves focus by itself, and a disabled list (manager working) never sends a pick from the keyboard
- [ ] The rules above are covered by renderer tests of the pure helpers; tests that asserted the old line and old label are updated, not deleted without a replacement
- [ ] No file under the app's main process or core changes, and no guarded file changes
- [ ] The managers-rail skill describes the new behaviour, and the manager-page sub-concept of workers-and-landing states 436's two extra pick refusals, both matching the code
- [ ] The done report lists the short hand checks the user must do in the app, since no worker can see it: the working row, reading older messages while new ones arrive, and answering a question with only the keyboard

## Touched surfaces

- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/components/manager-reply-box.tsx
- apps/maestro/src/renderer/src/components/manager-question-options.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts (or a new helper module beside it)
- apps/maestro/test/renderer/manager-page-268.test.ts and the other manager page renderer tests, plus a new one
- apps/maestro/.claude/skills/managers-rail/SKILL.md
- .claude/skills/workers-and-landing/sub-concepts/manager-page.md

## Blocked by

None — can start immediately
