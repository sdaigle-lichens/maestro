# A picked answer leaves the manager's chat at once and can't be sent twice

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In the desktop app, on a manager's page, the open question's numbered options show as a pick list above the reply box. After a pick, the list stays on screen for about a second, and the same answer can be sent twice. Make the pick optimistic in the user interface: the list goes at once and the answer shows in the chat at once.

Cause, read in the code: during the send the list is only disabled. When the send returns, its local sending flag is cleared before the page has reloaded, so the list is enabled again with the old page's data until a reload shows the manager working or the question answered. A reload may also still report the question as open and pickable for a moment, because herdr's status and the transcript can lag behind the typed text (assumed, unverified).

Behaviour:
- On a click or Enter that starts a pick, the list is hidden immediately, together with its keys hint and its section above the reply box. A second pick for that question is refused synchronously, not only after the next render.
- The hidden state belongs to the picked question's id and is held by the page, not by the list component, so it survives reloads and a switch to a worker's tab and back. It ends only when the pick is refused or fails. A different question is never hidden by it, and a late result of the earlier pick never hides, re-enables or puts a refusal on the newer question. Losing this state when the page itself is closed is accepted, as for the waiting rows today.
- The picked answer shows at once as a user row labelled "Sending…", with the option's own reply text (the `reply` field the page already carries for each option). When main confirms, that row becomes the existing waiting row, using the text and send time main returns; the transcript match then replaces it as today. While it is still sending it has no send time from main and must not be matched against the transcript; if the transcript row arrives before main's answer, the text must still show only once.
- On a refusal or a failed call, the sending row goes, the existing refusal sentence shows, and the list comes back usable if that question is still the open one.
- While the list is hidden, the question's message in the conversation shows its option lines again (today they are left out because the list shows them), so the choice stays readable.
- Keyboard focus that was in the list moves to the reply box when the list goes, never to the document body. The arrow keys in an empty reply box do not try to reach a hidden list.

This is a renderer change with its tests and the matching text in the project's skill and code comments. Main's own pick checks stay exactly as they are. Out of scope: the Approve / Reject and Allow / Deny menu buttons, and the typed reply path.

## Acceptance criteria

- [ ] The list is gone on the click or Enter itself, before main answers
- [ ] A double click, or a click followed by Enter, calls the pick channel once
- [ ] After a successful pick the list stays hidden for that question through every reload, even one that still reports the question as open and pickable, and after switching to a worker's tab and back
- [ ] The answer shows exactly once at every stage: sending, waiting, then recorded in the transcript, also when the transcript row arrives before main's answer
- [ ] A refused or failed pick removes the sending row, shows its reason and brings the list back, usable, if the question is still open
- [ ] A new question shows its own options normally, even while an earlier pick is still being sent, and the earlier pick's late result does not change it
- [ ] While the list is hidden, the question's message in the chat shows its options, and focus that was in the list moves to the reply box
- [ ] Tests cover a slow send, a double pick, a stale reload, a refusal, a failed call and a new question during a send
- [ ] The managers-rail skill and the code comments describe the new behaviour
- [ ] The done report lists one hand check for the user: pick an option on a live manager's page and see the list go at once

## Touched surfaces

- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/components/manager-question-options.tsx
- apps/maestro/src/renderer/src/components/manager-chat.tsx (the waiting row, if it needs the sending label)
- apps/maestro/src/renderer/src/utils/manager-page.ts, manager-page-view.ts
- apps/maestro/test/renderer: the manager page tests
- apps/maestro/.claude/skills/managers-rail/SKILL.md
- no core, plugin version or generated library change expected
- parallel OK with 437 and 453 (no shared file listed)

## Blocked by

None — can start immediately
