# Tailing and the Log tab (`443`)

Per-window stream: `session-logs.ts` (main) and `session-log-tail.ts` (renderer). Replaces the old multi-session tails and `worktree-log:*`.

- **Open.** `sessionLog:open(ref)` resolves the ref (`checkSessionLogRef`, `locateSessionLog` or `locateOtherSessionLog`) and starts the window's one tail with a new token. The tail replaces the window's previous tail; the previous token's events are dropped.
- **Close.** `sessionLog:close`, the window's `destroyed` event, or quit stops the tail. Nothing is left polling for a closed tab.
- **Events.** `sessionLog:init` (first read, may carry `cut` when the file was longer than `SESSION_LOG_MAX_BYTES`), `sessionLog:entries` (appended lines, polled every `SESSION_LOG_POLL_MS`), `sessionLog:gone` (the folder or file is no longer there).
- **Renderer order.** The panel subscribes before it calls `open`, because main may push `init` first. Events with a token are held (at most `MAX_HELD_PUSHES`, 50) until `open` names this token; another token is dropped.
- **Reducer.** `reduceLogTail` folds the events into `LogTailState`: `status` (opening, live, gone, refused), `entries`, `truncated`, `message`.
- **Layout.** `logPaneLayout(width)` picks three, two or one pane from the tab's width (`LOG_TWO_PANES_MIN_WIDTH` 600 px).
- **Trap.** A ref is a new open: `sessionLogRefKey` keys the panel, so a changed ref remounts with fresh state.
