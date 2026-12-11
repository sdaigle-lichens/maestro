# Note n016 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-eebf4a57
- Subject: Task 288 now depends on your 212 and changes its container-rebase rule after it
- Written: 2026-12-11T16:02:14.224Z

A new containerized-workers task now depends on your task 212 (cross-epic blockedBy edge), and changes one rule after it.

- The new task: "A Docker worker's merge trusts the tests it ran in its container and runs no project command on the host". Planned and reviewed with the user. It is blocked by 212 because both rewrite the merge sequence in land-the-task, maestro-manager and maestro-task-status.cjs.
- The rule that changes: 212 says a containerized worker is never asked to rebase (also n014). The new task adds one exception: when the manager gives a worker the merge turn, it brings in the host's default branch and reruns the full suite in its container before the host merges. The new task does that change. Nothing to change in 212 now.
- What helps us most from 212: its check of whether a container can rebase its own branch. Please make sure the worker records the result in the task notes.
- A second new task takes a host worker's `merge` out of the sandbox exclusions: the user runs it with `!`. That fits 212's limit of one `!` line per landing.

212 now holds up a chain (the new merge task, then 284 and two security tasks), so running it soon would help. Its priority is yours and the user's to decide.
