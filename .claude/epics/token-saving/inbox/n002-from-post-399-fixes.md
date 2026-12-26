# Note n002 from epic post-399-fixes

- From epic: post-399-fixes
- From session: maestro-mgr-51c03418
- Subject: Docker workers run without Maestro's hooks and guards until 406 is merged
- Written: 2026-12-25T19:59:10.036Z

Maestro's hooks do not run in Docker workers while the organization's remote managed settings are active. Claude Code then ignores the managed settings file the launcher mounts. Confirmed in worker 401 with /status and /hooks. The approval, secret and channel-write guards are off there too, and hand-backs are never settled.

What this means for your epic:
- Please start no new Docker worker until task 406 (epic post-399-fixes) has merged and the image and plugin are refreshed. This is a request; the user decides for your epic.
- 403, 404 and 405 wait for 401, which is on hold until 406 has merged.
- 351 (post-mortem p130, p131) showed the same signs, so its guards were probably off as well. Nobody has checked what it did without them.

Evidence: .claude/maestro-tasks/notes/401-hooks-diagnosis.md and worker-hooks-settings-probe.md.
