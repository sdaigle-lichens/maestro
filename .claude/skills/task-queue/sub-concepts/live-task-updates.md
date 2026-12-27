# Live updates on the `/maestro-tasks` route

`tailTasks` (`tasks.ts`) is a main-process poller, not `fs.watch`, for the reason in `log-view`. It re-runs `listTasks` on an
interval and pushes only when the serialized result changes, so a status change, a new task file and a claim created, released
or reaped all arrive through the one poll.

The `tasks:subscribe`/`tasks:unsubscribe`/`tasks:init`/`tasks:update` channel (`src/main/ipc.ts`, `src/shared/ipc.ts`,
`src/preload/index.ts`) mirrors `log:subscribe`: one owner per `webContents.id`, retargeted on project switch
(`taskTails`/`taskSubscribers`). The two tails are deliberately not shared: a common one would have to be generic over both data shapes.

Unlike the session log's tail, it is **not** in a root-level provider: `maestro-tasks.tsx`, its only reader, subscribes on mount
and unsubscribes on unmount, so no poll loop outlives the route.

The Epics tab (`236`) has no tail: the page re-reads `epics:list` on every `tasks:init` and `tasks:update`. A change that touches
only an epic's folder (a new report, an edited `EPIC.md`) therefore shows at the next task change, not at once.
