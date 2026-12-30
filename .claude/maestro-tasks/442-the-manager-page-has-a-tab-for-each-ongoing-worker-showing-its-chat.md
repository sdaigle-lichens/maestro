# The manager page has a tab for each ongoing worker, showing its chat

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Desktop app, manager page. A change in the app's core and main-process source code (a new read-only way to read a worker's conversation, live updates), the renderer (tabs and shared chat components), its tests, the managers-rail skill and the manager-page sub-concept.

User's words (2026-12-29): "in the manager's header we can add the tab of each ongoing worker with the same display as the manager chat". Plan reviewed and approved by the user: .claude/epics/manager-sidebar/plan-chat-and-log-tabs.md, section A. The next task adds a log view to every tab and removes the session log page; do not start on that here.

Build:
- Tabs in the manager page's header: the manager first, then one per ongoing worker. Ongoing means recorded for this manager with no finish time: the epic's workers, or a lone-task manager's worker. Data source: the epic state (or lone-task record) the page already reads, plus herdr's live panes for the state shown. Label: task number and title, plus the state. A worker whose pane is gone shows "not running". When a worker finishes its tab goes; if it was the open tab, the page goes back to the manager's tab with one line saying so.
- A worker's tab shows its conversation with the same display as the manager's chat, through shared components extracted from the current page, never a copy.
- Read only: no reply box, no answer options, no approval or permission buttons on a worker's tab. It has an "Open in herdr" button instead.
- A separate read-only path in core takes the manager key and the worker name and checks both against the recorded state. It never returns a target that the reply, pick or menu functions accept, and the existing manager resolver keeps refusing workers.
- Host worker: its recorded pane, then the live herdr pane, then that pane's session id. The pane must be live, in the same main checkout, and not recorded for another unfinished worker. Otherwise the tab says there is no readable conversation and "Open in herdr" is disabled.
- Docker worker: the transcript folder the launcher keeps for it on the host, found with the existing helpers, newest session as the existing resume rule picks it. Look first at how the previous task (441) reads a transcript through the SDK and reuse that. Assumed, unverified: the SDK's alpha session store can read this folder read-only. Write a tolerant parser of our own only if it can't.
- Worker transcripts are untrusted input: follow no symbolic link, cap the size read, skip malformed lines, and render text exactly as safely as the manager's chat does.
- Messages in a worker's chat keep their real author: a line typed by the manager into the worker's pane (marked as a manager message) must not look like the user's own message.
- Live updates: the shown workers' panes are watched too. Only the open tab's conversation is read, and a worker's event does not cause the manager's transcript to be read again. State the expected delay in the skill.

The manager's own tab, its pinned question, reply, pick, menu and approval behaviour do not change. The core page module is guarded, so the change gets the cold review; prefer a new module for the worker reader, and add it to the guarded-files list if it decides who a message is from or which session a name resolves to.

## Acceptance criteria

- [ ] The header shows the manager's tab and one tab per unfinished worker, for an epic manager and for a lone-task manager, with task number, title and state; finished workers have no tab
- [ ] When the open tab's worker finishes, the page returns to the manager's tab with one line saying why
- [ ] A worker's tab shows its conversation through the same components as the manager's chat, with no reply box, answer options or approval and permission buttons
- [ ] Tests show that the reply, pick and menu functions refuse a worker, including when given a worker's name or key directly, and that the existing manager resolver still refuses workers
- [ ] Host worker: one test for each refusal (pane gone, pane in another checkout, pane recorded for another unfinished worker, no session id), each showing "no readable conversation" with "Open in herdr" disabled
- [ ] Docker worker: its newest conversation is read from the kept transcript folder; tests use redacted recorded examples and cover a symbolic link, an oversized file, malformed lines and a missing folder
- [ ] A manager message typed into a worker's pane is not shown as the user's own message
- [ ] Only the open tab's conversation is read, and a worker's event does not re-read the manager's transcript (tests)
- [ ] The manager tab's question, reply, pick, menu and approval tests pass unmodified
- [ ] The managers-rail skill and the manager-page sub-concept describe the tabs, the data sources, the read-only rule and the expected update delay
- [ ] The done report lists the hand checks for the user: tabs appear and go as workers start and finish; a Docker worker's chat updates while it works; "Open in herdr" goes to the right pane; the header in wide and narrow windows with several workers

## Manager direction

2026-12-29, review m014:

- Messages a worker reads mid-turn must show in its tab, from the user and from the manager alike. Task 441 (merged, in this
  task's base) already does this for the manager's chat, so it is not an SDK limit. Same display means the same here; the
  manager's directions usually arrive while a worker is busy.
- Their author stays true: the manager's message is marked as the manager's, only a proven human message as the user's. One
  whose author is unclear is never shown as the user's.
- Tests cover both authors and the unclear case, for a Docker worker and for a host worker.
- Hiding the tab row when there is no unfinished worker is fine.
- Host transcripts without a link or size check of our own are fine, as in the manager's chat: name it as a known limit in the
  managers-rail skill and the done report.

## Touched surfaces

- apps/maestro/src/core/manager-page.ts (guarded)
- a new core module for reading a worker's conversation (owner: this task)
- apps/maestro/src/core/managers.ts
- apps/maestro/src/core/managers-live-updates.ts and apps/maestro/src/main/managers-rail.ts
- apps/maestro/src/shared/ipc.ts, src/main/ipc.ts, src/preload
- apps/maestro/src/renderer/src/routes/manager.$key.tsx and chat components extracted from it (owner: this task)
- apps/maestro/test/core and test/renderer manager page tests
- apps/maestro/.claude/skills/managers-rail/SKILL.md, .claude/skills/workers-and-landing/sub-concepts/manager-page.md
- .claude/skills/guard-design/guarded-files.txt (if a new module decides authorship or resolves a session)
- plugins/maestro/scripts/lib and plugin.json (version) only if a changed core file is in a plugin entry's graph (whoever merges bumps)

## Blocked by

- `441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q006 (2026-12-30T03:55:12.683Z)

Question:

> # 442: two cold-review doubts (no blocker found)
>
> Blocked: nothing yet. @test is running in parallel. An answer that needs a code change loops back to @backend before @reviewer.
>
> 1. A worker's first prompt is sent by the launcher without the "[manager message]" prefix, so it passes isUserReply and shows as the user's message in the worker tab. Manager direction: "only a proven human message as the user's". Options:
>    a) Label the first launcher prompt as unattributed or "launch prompt", never the user's. This is a small core change in worker-conversation / manager-absorbed, plus tests.
>    b) Keep it as the user's, since the user approved the launch, and name it as a known limit.
>    My pick: a. If unanswered, I assume a.
>
> 2. A worker's recorded pane comes from epic state, which workers can write. If a worker records the manager's own pane, its tab shows the manager's chat. This is display only, nothing can be sent, and the shared-pane check already covers other workers. Options:
>    a) Also refuse a pane that is the manager's own pane (one more refusal plus a test).
>    b) Name it as a known limit.
>    My pick: a, because it is cheap. If unanswered, I assume a.

Answer:

> 1: a. Label it "Launch prompt", never the user's message; the same for a prompt the launcher sends on a resume. If a launcher prompt cannot be told apart for certain, show it as "sender not confirmed". 2: a. Refuse the manager's own pane, same result as the other refusals ("no readable conversation", "Open in herdr" disabled), with its test. Both changes go through the cold review and the tests again before @reviewer.
