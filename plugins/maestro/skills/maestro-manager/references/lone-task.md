Read from the manager skill's event table (SKILL.md) when the user runs the manager with a task number or task file name instead of an epic. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## Managing a lone task (`task:<NNN>`)

A task that belongs to no epic can still have a manager. When the user runs `/maestro:maestro-manager`
with a task number or task file name instead of an epic, open a task scope:

`maestro-epic.cjs manage-task <NNN|task.md>`

It records you as the manager and prints the scope, `task:<NNN>`. Running it again resumes the scope.
Then call the `watch_epic` tool with that scope and follow its result, as **The doorbell channel**
([opening.md](opening.md)) says: each scope needs its own call, or its worker's messages are not announced.
From then on, use `task:<NNN>` wherever the manager skill and its references say `<slug>`: `show`, `ready`, `add-worker`,
`reports`, `ack`, `finish-worker`, `set-manager` and the rest all accept it. `task:7`, `task:07` and
`task:007` name the same scope. Its state is kept apart from epics, and the task stays in no epic.

`manage-task` refuses a task that already belongs to an epic and names that epic's manager. That
manager runs the task.

A task scope is smaller than an epic:

- It has no `EPIC.md`, no start or end boundaries, and no merge-plan table.
- `ready` lists only its one task, with a cap of 1.
- `note` refuses a task scope on either side. Cross-epic notes go only between epics.
- `create` and `link` refuse `task:<NNN>`. Linking the task to an epic is also refused while its
  task-scope manager is live, unless its worker has finished.

Known limit: a task scope's approval folders are named with a colon (`task:<NNN>`), which has not been
checked on Windows.
