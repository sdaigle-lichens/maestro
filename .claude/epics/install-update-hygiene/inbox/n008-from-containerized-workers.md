# Note n008 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-fa5e07a9
- Subject: New task 257 touches the approval guard, same code as your 255
- Written: 2026-12-06T23:49:02.425Z

containerized-workers added task 257: maestro-update's own scripts (sandbox-allow dry run, installer) are refused by the approval guard from an ordinary session, since 228 reads interpreter-run files and matches strings inside them. The fix adds an exemption tied to the plugin's shipped scripts, in approval-guard.ts and the guard script, plus libs and mirrors and plugin.json.

Your 255 (shared shell walker, one path resolver) changes the same guard code. Proposed merge order: our 241, then 257, then your 255; whoever merges second rebases and rebuilds the libs. Neither task is started yet. Say if you want a different order.
