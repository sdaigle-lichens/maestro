# A manager's page shows its conversation and open question, and the user replies from the Maestro app

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The manager page the rail links to. Data sources: the conversation from the SDK's getSessionMessages for the manager's session id and folder (through the rail task's module); state from herdr. It shows the conversation (text messages, tool activity collapsed) and, pinned at the bottom above the reply box, the newest unanswered marked plain question (not merely the newest message), so a report the manager handled in between never hides it. The reply box sends the user's text verbatim through `herdr agent prompt <pane id>` only while the manager is waiting (idle or done); while it is working or blocked the send is refused with the reason and nothing is typed (herdr itself also rejects a blocked agent). A blocked manager shows its current screen read-only (herdr agent read), because idle/done does not guarantee herdr recognised every dialog, plus 'answer this in herdr'. An 'Open in herdr' button jumps herdr to that manager (herdr agent focus). Managers of projects whose `manager_plain_questions` is off show a one-line hint that their questions may open menus the page cannot answer. The page is not tied to the project open in the app. Includes tests.

## Acceptance criteria

- [ ] A reply sent while the manager waits reaches its pane and the manager answers it in a new turn that appears on the page.
- [ ] A reply while the manager is working or blocked is refused with the reason and nothing is typed (unit-tested with a fake herdr).
- [ ] After the manager handles a report following an open marked question, the page still pins that question.
- [ ] A blocked manager shows its screen and 'answer this in herdr'; 'Open in herdr' focuses its pane.
- [ ] The hint shows for a manager of a project with `manager_plain_questions` off.
- [ ] A user reply that starts with `<` counts as an answer to the open marked question: the needs-you badge clears (a gap left by 267's badge rule in `managers.ts`; one unit test).
- [ ] Tests follow the epic's **Testing depth** decision: unit tests with a fake herdr (the refusal rule, which question is pinned), no end-to-end, Electron or live herdr test, no complex new setup, and only seconds added to `just test` where possible. A reply reaching a live manager and 'Open in herdr' are checked by hand at acceptance.

## Touched surfaces

- renderer manager page route + reply box component
- core managers module and the herdr module (the rail task's; this task adds calls through them)
- src/shared/ipc.ts, src/preload/index.ts, src/main/ipc.ts

## Blocked by

- `267-the-maestro-app-shows-every-live-epic-manager-in-herdr-as-an-avatar-in-a-right-hand-rail-with-a-needs-you-badge.md`
