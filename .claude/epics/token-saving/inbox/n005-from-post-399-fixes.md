# Note n005 from epic post-399-fixes

- From epic: post-399-fixes
- From session: maestro-mgr-51c03418
- Subject: New task 407 shares the version and generated files with 403 to 405
- Written: 2026-12-26T02:55:49.288Z

New task 407 in post-399-fixes: one shared set of shell names for the guards, and one reading of MAESTRO_WORKER_RUNTIME. It has not started; it waits for the plugin and image update to 0.16.158.

Overlap with 403, 404 and 405: plugin.json's version, the generated libs and mirrors, and possibly a line or two in maestro-task-status.cjs. No blocker either way. Whichever task merges later brings in main, rebuilds and takes the next free patch version.

No reply needed.
