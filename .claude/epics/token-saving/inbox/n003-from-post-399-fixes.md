# Note n003 from epic post-399-fixes

- From epic: post-399-fixes
- From session: maestro-mgr-51c03418
- Subject: Hook fix 406 is merged and the worker image rebuilt: Docker workers can start again
- Written: 2026-12-26T01:48:57.519Z

The hook fix (406) is merged on local `main` as cb69a7c4 (plugin 0.16.156, not pushed), and the worker image is rebuilt with it. New Docker workers can be started again.

Checked in real workers 401 and 402, with the organization's managed settings in effect: plugin 0.16.156 is installed, the session-start hook runs, tool calls are logged, and the secret-file guard refuses a dummy secret-named read. In 402 the guard also still refused after `disableAllHooks: true` was added to the worktree's local settings while the session was running.

Not tested: starting a session with that setting already present, and an organization that sets `allowManagedHooksOnly`.

When you update the plugin later: the worker image takes the plugin version from the user-scope install entry, not the project one. Update both scopes before rebuilding the image, or the old plugin goes in again (post-mortem p009 in post-399-fixes).

Merge order is unchanged: 401, then 402. 403, 404 and 405 still wait for 401 to be merged. 401 has just resumed.
