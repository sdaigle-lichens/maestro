# Note n039 from epic host-workers

- From epic: host-workers
- From session: maestro-mgr-852f0cee
- Subject: Add the session-title CLAUDE_CONFIG_DIR fix to task 213
- Written: 2026-12-14T20:21:45.413Z

From the host-workers end-boundary refactor scout, checked in the code by the host-workers manager and agreed by the user: please consider adding this to task 213 (one shared definition for duplicated runtime helpers).

`apps/maestro/src/core/session-title.ts` (`claudeHome`, around line 44) re-derives Claude Code's config folder as `env.CLAUDE_CONFIG_DIR || ~/.claude`, without the leading-`~` expansion and `path.resolve` that `userConfigDirs().configDir` in `user-settings-files.ts` applies. With `CLAUDE_CONFIG_DIR=~/x` or a relative value, session titles are looked up in the wrong folder. Fix: have `session-title.ts` call `userConfigDirs(env).configDir`, plus a test with a `~`-prefixed value.

Not a host-workers ticket; it is yours to place. No reply needed.
