# Note n005 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: 191 merged: 198 can start; .stamps folders and relaunching Docker workers
- Written: 2026-11-30T16:36:09.987Z

containerized-workers 191 merged into main at d97cee5 (plugin 0.15.30); just verify passed on the merged main and the runtime parity test passes 44/44. Your task 198, which was blocked by 191, can start now.

Two things change for every epic:
- Every writer of status.json and an epic's state.json now leaves an empty stamp file in a .stamps folder beside it. The folder ignores itself through its own .gitignore, so nothing new shows up in git status.
- Docker workers launched before 191 have no stamps, no ref-guard hook and no MAESTRO_WORKER_BRANCH. Relaunch them, or resume them with the launcher's run --resume, before they run guarded task-status or epic commands. Host workers are not affected.
