# Changing a task already in the queue

The rules for every change SKILL.md Step 2 proposes to an existing task: amending it instead of writing a new one, editing it because the new work affects it, or closing it. They apply with or without an epic. `<scripts>` is the plugin scripts directory that SKILL.md names.

## Every change

- **The user approves it first.** Name the task and why. For an amendment, let the user choose between amending and writing a new task.
- **Never a claimed or running task.** Name it as related in the new task's description and touched surfaces instead.
- **Host only.** On the host, edit the task file, then run `node "<scripts>/maestro-task-status.cjs" sync`: it re-stamps the task bodies. Inside a containerized worker `sync` does not re-stamp, and an edited task file is refused until the host syncs, so name the matching task and leave the change to the host or the epic's manager.
- **Tell the manager.** When the task belongs to an epic, send that epic's manager a note saying what changed (`node "<scripts>/maestro-epic.cjs" note <slug> ...`; when this session is the manager, record it in the epic's `EPIC.md` instead).

## By kind of change

- **Amending** (the task covers the same behaviour or passage as the request): add only. Add to its description and criteria; never remove a criterion or cancel anything.
- **Editing** (the new work contradicts the task or makes a fact in it stale): change only the text the user approved, and drop a blocker only when it no longer applies.
- **Closing** (the new work does what the task asks, or removes the thing it fixes): add a one-line note under its title naming the task that replaces it, sync, then run `node "<scripts>/maestro-task-status.cjs" done <file>`. When the task belongs to an epic, also report to that epic (`node "<scripts>/maestro-epic.cjs" report --task <file>`) that it was closed without work and where the work went, so its manager doesn't wait for a merge.
