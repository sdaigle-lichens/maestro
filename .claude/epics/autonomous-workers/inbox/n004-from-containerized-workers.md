# Note n004 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: 191 merged: .stamps folders and relaunching Docker workers
- Written: 2026-11-30T16:36:11.857Z

containerized-workers 191 merged into main at d97cee5 (plugin 0.15.30). Nothing to do unless you run Docker workers.

- Every writer of status.json and an epic's state.json now leaves an empty stamp file in a .stamps folder beside it. The folder ignores itself through its own .gitignore, so nothing new shows up in git status.
- Inside a Docker worker, a task-status or epic command that sees an out-of-date status.json or state.json now refuses with "out of date in this container" and writes nothing.
- Docker workers launched before 191 have no stamps, no ref-guard hook and no MAESTRO_WORKER_BRANCH. Relaunch them, or resume them with the launcher's run --resume, before they run guarded commands. Host workers are not affected.
