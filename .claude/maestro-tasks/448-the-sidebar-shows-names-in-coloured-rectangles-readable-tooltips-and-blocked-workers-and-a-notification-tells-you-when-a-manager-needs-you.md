# The sidebar shows names in coloured rectangles, readable tooltips and blocked workers, and a notification tells you when a manager needs you

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

App code, its tests and its skill docs for the managers sidebar. No guarded file changes: which menu gets buttons and which keys are sent stay as they are.

1. **Tooltips (bug, confirmed by the user: none appear).** Cause, from reading the code: the sidebar scrolls vertically, so CSS also clips it horizontally, and the tooltip opens outside its left edge. Draw tooltips outside the scrolling area, inside the window, on hover and on keyboard focus.

2. **Rectangles with names.** Each round avatar becomes a rectangle with rounded corners showing the name (epic slug, manager's session name, or other session's name), cut with an ellipsis when too long, and its state in words under it. The sidebar is about 180 px wide, with no collapse control. A manager with a lone task shows the task number before its name; when its name is a generated one (`maestro-mgr-<id>`), the task's title replaces the name. With no task, the generated name stays. Managers keep their colours. Each entry under "Other sessions" gets its own stable colour: core computes it with the managers' colour function from the session id and sends it as a field; the renderer never copies the palette. The needs-you badge, unread dot, re-run hint and the "Not running" group with its Copy button keep their meaning. Text is readable on every palette colour.

3. **Blocked worker badge.** A manager's rectangle shows a distinct badge with the number of its ongoing workers that are blocked, without its page being open. Source: the workers recorded for that manager with no end date, and herdr's status of their panes in the pane list the sidebar's poll already reads. A worker counts only when the existing live-pane check for workers accepts its pane (no session needed). Compute it outside the managers module, which must not import the worker-conversation module (import cycle), and call that guarded module without editing it. The badge may be up to the 15 s backstop poll late. Known limit to document: an approval menu open in a worker may read as idle in herdr (recorded for managers) and then does not count.

4. **Desktop notification with sound.** Precondition: `.claude/maestro-tasks/notes/desktop-notification-check.md` says a test notification from the branded app was shown on the user's Mac. The main process shows one when a manager starts to need the user (the same facts as the red badge) or one of its workers becomes blocked.
   - The baseline is the first snapshot with herdr ok: nothing already present in it notifies. Unavailable snapshots are ignored, and a manager or worker missing from a snapshot keeps its last state.
   - For an open question or a pending approval, notify once per question: remember its id (the question's message id, or the approval's tool call id) for that session, and never notify again for an id already notified or present in the baseline. The snapshot carries that id; today it holds only booleans. For `blocked`, a manager or worker re-arms when herdr reports another status for it.
   - None while an app window has the focus. It names the manager, the project and the reason, never message text. A click brings the app forward on that manager's page, and opens a window when none is open. A refusal by macOS (Electron's `failed` event) is logged.
   - The sound is the system's notification sound. A small control in the sidebar turns notifications and their sound on or off separately; both start on and are kept in the app's own data folder.

Out of scope: loading older messages, permission prompt buttons, message times, the terminal screen, a play button.

## Acceptance criteria

- [ ] In the built app a tooltip is fully visible for a manager, a not-running manager and an other session, on hover and on keyboard focus, including with the sidebar scrolled; an automated check covers that it is not drawn inside the clipped area.
- [ ] Every sidebar entry is a rounded rectangle showing its name and state; a long name is cut, and complete in the tooltip; a lone-task manager shows its task number, and the task's title in place of a generated name (tests).
- [ ] Each other session gets a stable palette colour computed in core from its session id, the same after a restart (test).
- [ ] A manager with a blocked worker shows the count badge without its page ever being opened, and loses it at the next poll after the worker is unblocked or finished (test).
- [ ] A worker whose recorded pane is the manager's own, is shared with another unfinished worker, or is in another checkout does not count (tests).
- [ ] Tests show no second or false notification for: a state already present at app start, herdr unavailable at start, herdr unavailable then back, one older transcript read during a pending approval, and two older reads in a row during it.
- [ ] Tests show: one notification per new question, approval or blocked status; none while a window is focused; none when turned off; a silent one when only the sound is off; a click opens that manager's page, also with no window open; a refusal is logged.
- [ ] The two choices survive an app restart; an unreadable settings file reads as both on (tests).
- [ ] No file listed in the guarded files list is changed.
- [ ] The managers-rail skill and the manager-page notes describe the new sidebar, badge and notifications, and the badge's known limit.
- [ ] The done report lists the hand checks the container could not do: tooltips, a real notification with sound, its click, and the look of the sidebar on macOS.

## Touched surfaces

- apps/maestro/src/renderer/src/components/managers-rail.tsx, utils/managers.ts, utils/other-sessions.ts
- apps/maestro/src/core/managers.ts, live-sessions.ts, contracts.ts, a new module for the blocked worker count and one for the notification decision
- apps/maestro/src/main/index.ts, managers-rail.ts, ipc.ts, a new notifications module; src/shared/ipc.ts; src/preload/
- apps/maestro/.claude/skills/managers-rail/SKILL.md, .claude/skills/workers-and-landing/sub-concepts/manager-page.md (skill edits: commit and merge stops go to the user)
- plugins/maestro/scripts/lib/ (generated) and plugins/maestro/.claude-plugin/plugin.json, only if the rebuilt libs change; whoever merges bumps the version
- parallel OK with the message times task of this batch (shared: contracts.ts, both skill files, generated libs), either merge order, the later one brings in main
- parallel OK with 447, either merge order, the later one brings in main

## Blocked by

None — can start immediately
