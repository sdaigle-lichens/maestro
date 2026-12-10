# The task page has an Epics tab listing every epic with its tasks and the command to start its manager, and a Tasks tab filterable by epic

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The desktop app's /maestro-tasks page today is one list of tasks (open/closed filter) with a detail pane; a task's epic shows only as a small badge, and the app never reads the epic list. Refactor the page into two tabs. Epics tab: a list of every epic (from .claude/epics), each showing its slug, goal, recorded manager name, task counts by status (done, ready, blocked) and the number of unacknowledged inbox items; selecting an epic shows its tasks (selecting one opens it in the Tasks tab or shows its detail) and a copy button with the command that starts its manager in a Claude Code session, /maestro:maestro-manager <slug> (verified in the ticket review, 2026-12-10: the plugin skill is registered under that name). Task 267 (epic manager-sidebar) adds a main-process module that finds each epic's live manager in herdr; this tab does not depend on it, but if 267 has merged first, show whether the manager is live next to the copy button through that module instead of reading herdr again. Tasks tab: today's list and detail pane unchanged in behaviour, plus an epic filter (All, No epic, and each epic) combined with the open/closed filter. Data sources: the epic list (slug, goal from EPIC.md, manager name, unacknowledged count) comes from a new read-only IPC channel built in this task over the existing epic core functions (listEpicSummaries, and showEpic or the same state reads), following the existing typed IPC contract, preload bridge and thin main-process adapter pattern; it never writes epic state. The per-epic task counts and the epic's task list come from the tasks already loaded on the page grouped by their epic field, so they always agree with the Tasks tab, and refresh live through the existing task subscription; the epic list itself is re-read when the task subscription fires. An epic with no tasks still appears with zero counts. A project with no epics shows an empty state in the Epics tab explaining that epics are created by /to-maestro-tasks or /maestro-manager. Includes the IPC channel, preload and main adapter, the core read function's tests under test/core, the page refactor into components, and the app's tests for the tabs and filter.

## Acceptance criteria

- [ ] The /maestro-tasks page has an Epics tab and a Tasks tab
- [ ] The Epics tab lists every epic with slug, goal, manager name, done/ready/blocked counts and unacknowledged count; an epic with no tasks shows zero counts
- [ ] Selecting an epic shows its tasks and a copy button whose text is the command that starts that epic's manager
- [ ] The Tasks tab keeps today's list, detail pane, run, close, delete and copy-prompt behaviour, and adds an epic filter (All, No epic, each epic) combined with open/closed
- [ ] Epic list data comes from a new read-only IPC channel over the existing epic core; counts come from the loaded tasks grouped by epic and update live with the task subscription
- [ ] A project with no epics shows an explanatory empty state in the Epics tab
- [ ] Typecheck, lint and the full test suite are green

## Touched surfaces

- apps/maestro/src/renderer/src/routes/maestro-tasks.tsx (split into components)
- apps/maestro/src/renderer/src/components/ (new epic list / tab components; epic-badge.tsx reused)
- apps/maestro/src/renderer/src/utils/maestro-tasks.ts or a sibling epics util
- apps/maestro/src/shared/ipc.ts, apps/maestro/src/main/ipc.ts, apps/maestro/src/preload (new read-only epics channel)
- apps/maestro/src/core/epics.ts (read only; a small read helper may be added, owned by this task)
- test/core and app tests for the new read and the tabs
- No plugin change, no plugin version bump

## Blocked by

None — can start immediately
