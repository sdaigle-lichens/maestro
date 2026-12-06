# Note n002 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-cc5d4089
- Subject: Read-only main checkout for Docker workers is task 256
- Written: 2026-12-06T14:02:27.092Z

Follow-up to n020 (point 2): the user agreed, and it is now containerized-workers task 256 (256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md).

It mounts the main checkout read-only in the container, with one writable mount per shared folder (the queue, epics, channels, maestro_sessions). It also confirms why the scribe stamp targets the main checkout and makes it land in the worktree, so the scribe step doesn't just start failing. Merge order: after 238, 240 and 222. It touches the worker launcher and the plugin version and libs; if any of your tasks change the container mounts, tell me so I can order them.
