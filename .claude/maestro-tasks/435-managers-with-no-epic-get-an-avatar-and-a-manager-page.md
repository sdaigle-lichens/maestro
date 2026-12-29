# Managers with no epic get an avatar and a manager page

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today the desktop app's managers rail shows only managers recorded on an epic. A live manager session that manages lone tasks, or has no task yet, must also get an avatar and a working manager page. This changes app source code (core rules, main process, renderer), unit tests and the managers-rail concept skill.

**Who is a non-epic manager.** It is identified by its Claude session, not by a task. After the epic matches, a remaining live herdr pane in the project is one when any of these holds: its session id is recorded as the manager of a lone-task scope; its title equals the manager name recorded on a lone-task scope (the epic rule's title fallback, for a manager after /clear); or the session's own stored name record has the role manager. A session that also manages an epic appears only under the epic.

**One avatar per session.** A session's lone tasks are all the scopes that match its pane by id or, failing that, by title, and together they form one avatar. The existing re-run set-manager hint shows while any of them matches only by title.

**Key.** The key is the project's main checkout plus the live session's id, in a form that can never equal an epic key. Colour, seen state, unsent reply draft and an open page therefore survive the manager taking another task. After /clear the session id changes and those reset. Accepted limit: a manager with no task has no record to match after /clear, so it is missing until it runs /maestro-manager again.

**Data sources.** The tasks come from the lone-task scopes' state files; the latest is the one whose manager was set most recently. A task's title comes from its task file, or is the file name when that is unreadable. Add no title field to the task tracker. The session name comes from the session's stored name record, else the recorded manager name, else the pane title.

**What is shown.** The avatar shows the latest task's number. With no task it shows initials from the session name; for a generated name (maestro-mgr-<id>) it shows the first two characters of the id part. The tooltip and the page show the session name, the latest task's number and title, and the other tasks' numbers. The epic wording ("Epic", "Epic manager", the reply box label) is used only for epic managers.

**The page** works as for an epic manager: conversation, pinned question and options, reply, pick, menu answers, completions, open in herdr, needs-you badge and unread dot. The review file is that of the task named in the pending approval question, as today. The key check stays strict, because it decides which pane receives typed text and approval keys: a session key is accepted only when that session is a recorded non-epic manager in that project by the rule above, or now manages one of its epics, and every action finds the live pane again by the session.

**When the session changes role or ends.** When the session now manages an epic, its old key opens that epic's page and the unsent draft moves to the epic's key. An ended session that a lone-task scope still records loads as not running, like an epic manager. When an ended session is recorded nowhere any more, a page already open keeps the conversation it last showed, says the manager is not running and refuses every send.

**Known limit to state on the page.** The plugin's plain-question gate covers only sessions recorded on an epic or a lone task, so a manager with no task may ask through a menu the page cannot answer. Show the existing plain-questions hint for it, worded so it is true for this case: answer in herdr. Do not change the gate.

**Out of scope.** Closed non-epic managers are not listed under "Not running" and get no start command. The plugin and the code bundled into it are not changed: call the existing scope and session-name helpers as they are.

The manager page's core module is on the guarded list, so the change needs a cold review. Epic testing rule: simple, cheap unit tests with a fake herdr port and temporary folders; no Electron, Playwright, live herdr or real Claude session.

## Acceptance criteria

- [ ] A live session recorded as manager of several lone tasks has exactly one avatar, showing the number of the most recently recorded one.
- [ ] A live session with the stored role manager and no task has one avatar with initials from its session name, and maestro-mgr-d07df4be and maestro-mgr-c82c53c2 give different text.
- [ ] A session that manages an epic and a lone task appears once, under the epic; epic avatars, keys and colours are unchanged.
- [ ] A worker session, and any pane that is not a recorded manager, has no avatar, and its session key is refused by every page action.
- [ ] The key is the same before and after the session is recorded on another lone task, and an already open page still loads.
- [ ] After /clear, a manager of two lone tasks still has one avatar with both tasks and the right latest number, with the re-run hint, both before and after set-manager runs on one of them; the hint goes once both match by id.
- [ ] Reply, pick, menu answer, focus, completions and review file work with a session key, under the same refusals as for an epic manager.
- [ ] A session key whose session now manages an epic opens that epic's page, and the unsent draft is there.
- [ ] An ended session that a lone-task scope still records loads as not running; for one recorded nowhere, the open page keeps its last conversation, says not running and refuses every send.
- [ ] The tooltip, page header and reply box label show the session name and its tasks for a non-epic manager, with task titles read from the task files, and keep the epic wording for an epic one.
- [ ] The page of a manager with no task shows the hint that its question menus are answered in herdr.
- [ ] No closed non-epic manager is listed under "Not running".
- [ ] The managers-rail skill describes the new rule and no longer says task-scope managers are left out.
- [ ] The generated plugin libraries and the plugin version are unchanged.
- [ ] The done report lists one check for the user to do by hand in the running app: their live non-epic managers each show one avatar, and a reply sent from the page reaches the session.

## Touched surfaces

- apps/maestro/src/core/managers.ts
- apps/maestro/src/core/manager-page.ts (guarded: cold review)
- apps/maestro/src/core/manager-completions.ts
- apps/maestro/src/core/contracts.ts
- apps/maestro/src/main/managers-rail.ts
- apps/maestro/src/renderer/src/components/managers-rail.tsx
- apps/maestro/src/renderer/src/components/manager-reply-box.tsx
- apps/maestro/src/renderer/src/utils/managers.ts
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/src/renderer/src/utils/reply-box.ts
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/test/core/managers.test.ts, a manager-page core test, apps/maestro/test/renderer/managers-rail-267.test.ts (or new files beside them)
- apps/maestro/.claude/skills/managers-rail/SKILL.md
- parallel OK with 434, merge order 434 then this task, this task rebases (routes/manager.$key.tsx, utils/manager-page.ts, managers-rail/SKILL.md)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q005 (2026-12-29T15:34:14.128Z)

Question:

> # 435: new merge turn needed
>
> Blocked: merge refused because the default branch moved since 432ea2c0 (.claude/maestro-tasks/notes/431-landing-cost-report.md changed).
> A containerized worker may bring the default branch in only by merging a SHA handed over in a merge turn; my view of main is stale and I must not merge or rebase on my own.
> Need: a new merge turn (approve --merge-turn 435 --base <current default-branch SHA>).
> My plan on it: approval-check commit for tip 996e8dd2c63d2857e353eeef463b56896cbd010c; git -C /Users/samuel-d/Documents/gits/maestro-task-435 merge <sha>; tested --base <sha>; new merge approval request.
> Assumption otherwise: I wait, changing nothing.

Answer:

> The new merge turn is given: base 999cf9c87a2c89e470cbf746c5a6fce99f398870 (its [manager message] is in your pane). Your plan is right: approval-check for the commit stop at 996e8dd2c63d2857e353eeef463b56896cbd010c, request the commit approval if it fails, then merge that base, run tested --base on it, and request the merge approval for the new commit. This answer is not an approval.
