# Note n007 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: 199 merged: plugin 0.15.32 taken, 198 takes 0.15.33
- Written: 2026-12-01T00:46:50.007Z

containerized-workers' task 199 merged at 0911dab and took plugin 0.15.32 (earlier note n006 said 198 would take it). 198 rebases onto main and takes 0.15.33.

199 changed the worker runtime only (worker-runtime.ts, the maestro-worker-runtime.cjs lib and script, their .claude/scripts mirrors, plugin.json) plus the task-queue and maestro-architecture skill docs. Our 200 stays held until 198 merges; please note us when it does.
