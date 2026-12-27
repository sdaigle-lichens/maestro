# The manager page can send a message while the manager is working

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In the desktop app, a person on an epic manager's page can send a message while that manager is working, not only while it waits. This is a code change to the app (the reply rule, the page data, the renderer) with tests and the developer skill that documents the rule. It reverses, at the user's request, the criterion of task 268 that a reply while the manager is working is refused; the refusals for a blocked manager and for one not running in herdr stay exactly as they are.

The reply still goes verbatim through `herdr agent prompt` to the pane found fresh at send time. The herdr help text for that command says it rejects an agent that is already blocked before any input is sent, and describes submitting to an agent that is already working; that is the documented behaviour, not one observed here. Claude Code then holds a message typed mid-turn and reads it during or after the current turn.

Start by checking how a message sent mid-turn is recorded in the session transcript and whether the reader the page uses (the Agent SDK's getSessionMessages, through the managers module) returns it, before and after the manager reads it. This is assumed, unverified: it may be recorded as a queue entry or an attachment that the reader leaves out, or arrive wrapped in other text. The answer decides where the conversation row comes from.

The sent message must show in the conversation at once, marked as waiting until the manager has read it, then as an ordinary reply, and never twice. Data source: the transcript when it holds the message; until then, the text the page itself just sent successfully, kept in the app for that manager only while it is open. If the transcript never exposes a mid-turn message in a usable form, keep the app-side row, and say in the done report what it can and cannot show. Do not claim that the manager has read a message without evidence from the transcript.

The pinned question's numbered options stay usable only while the manager waits, so a click cannot answer an outdated question. Since the option list and the reply box share the same send path and the same page flag today, the two need separate conditions. The state can change between the page load and the send: main judges it again at send time, and an option pick made against a manager that has since started working is still refused with nothing typed.

The page's disabled-box hint (`replyHint` in the renderer, added in commit 080200e4) must stay free of the words of a refused send: 'Nothing was sent' appears only after a send that really failed.

## Acceptance criteria

- [ ] With a working manager, the reply box is enabled and a send types the text verbatim into the manager's pane exactly once (tested with a fake herdr).
- [ ] While the manager works, the box says so and says that the message will be read during or after the current turn.
- [ ] A reply to a blocked manager, or to one not running in herdr, is still refused with the reason, nothing is typed and the draft is kept (tested with a fake herdr), including when the state changes to blocked between the page load and the send.
- [ ] A message sent while the manager works shows in the conversation at once, marked as waiting, becomes an ordinary reply once the transcript shows it was read, and is never shown twice (tested with recorded transcript shapes).
- [ ] The pinned question's numbered options can be picked only while the manager waits; a pick that reaches main while the manager is working is refused and nothing is typed (tested).
- [ ] 'Nothing was sent' is shown only after a send that failed or was refused, never as the state hint of the box (tested).
- [ ] The managers-rail developer skill describes the new reply rule, the separate rule for option picks, where the waiting row comes from, and no longer mentions the removed preview line or its colour marking.
- [ ] The done report states how a mid-turn message is recorded in the transcript and how that was checked, and lists the hand check for the host: a message sent from the app during a live manager's turn reaches that manager once.

## Touched surfaces

- apps/maestro/src/core/manager-page.ts (guarded file: cold review)
- apps/maestro/src/core/managers.ts (only if a mid-turn message needs recognising as a reply)
- apps/maestro/src/core/contracts.ts, src/shared/ipc.ts, src/preload and src/main/ipc.ts (only if the page or reply contract changes)
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/components/manager-reply-box.tsx and manager-question-options.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/test/core/managers.test.ts and apps/maestro/test/renderer/manager-page-268.test.ts
- apps/maestro/.claude/skills/managers-rail/SKILL.md

## Blocked by

None — can start immediately
