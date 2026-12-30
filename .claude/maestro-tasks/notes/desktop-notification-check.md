# Desktop notification check (task 448, item 4)

Result: **shown**. macOS displayed a test notification from the branded app, and a click on it reached the app.

- When: 2026-12-30T20:42:22Z, run by the user on their Mac.
- macOS 26.6.2, Electron 40.10.6, the branded copy in `apps/maestro/node_modules/.cache/branded-electron/`
  (bundle id `maestro.desktop.dev`, not re-signed after its Info.plist is edited).
- Script: a main process that shows one `Notification` with `silent: false`, with its own `userData` folder.
- Events received, in order: `show`, `click`. No `failed`.

Not checked: whether the sound was heard (Electron reports no event for it), a click with no window open, and
Do Not Disturb or Focus modes. The user checks the first two by hand on the finished build.
