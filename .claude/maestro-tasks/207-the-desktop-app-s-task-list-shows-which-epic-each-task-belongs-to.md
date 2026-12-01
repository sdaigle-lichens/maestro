# The desktop app's task list shows which epic each task belongs to

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In the desktop app's Maestro tasks page, show each task's epic as a small badge beside its status and claim badges, both in the task list rows and in the selected task's detail header. A task with no epic shows nothing (no placeholder). Data source: the `epic` value the task list already receives for each task (read from the tracker status.json, owned by setTaskEpic); no new data source or IPC call. Includes a renderer test and app code only (no plugin change, so no plugin version bump).

## Acceptance criteria

- [ ] Each task row in the Maestro tasks list shows the task's epic slug as a badge beside its status and claim badges
- [ ] The selected task's detail header shows the same epic badge
- [ ] A task with no epic shows no epic badge and no placeholder
- [ ] The badge reads only the epic value the task list already loads; no new IPC call or data source
- [ ] A renderer test covers a task with an epic and one without; full suite green

## Touched surfaces

- apps/maestro/src/renderer/src/routes/maestro-tasks.tsx
- apps/maestro/test/renderer/ (new test)

## Blocked by

None — can start immediately
