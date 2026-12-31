# Reply to other sessions and to workers from their chat in the app

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The chat of a session under "Other sessions" and the chat of a worker's tab get the manager chat's reply box, in place of their "Read only" line. What the user types goes verbatim to that session's herdr pane, as the user's own message. This knowingly changes the earlier rule that these two views are read only.

TESTED on the host, 2026-12-30: `herdr agent prompt <pane> "<text>"` on an idle Docker worker is refused: `agent_not_ready`, "agent w1:p2Q is no longer the pane foreground process". The pane's foreground program is `docker`, with Claude inside the container, so herdr refuses it for every Docker worker. `herdr pane run <pane> "<text>"`, which the manager's own messages use, does reach a Docker worker. herdr lists a Docker worker's pane as a Claude agent with a status and no session id, and reads its screen. Decided by the user: a Docker worker gets its reply through `herdr pane run`, with the added checks below; the manager, host workers and other sessions keep `herdr agent prompt`.

Docker send. `herdr pane run` has none of herdr's own refusals (blocked agent, program in front), so the app makes every check itself. In both lookups, herdr's process information for the pane (`herdr pane process-info --pane <pane>`, JSON) must show in front a `docker` program whose container name is exactly the one the launcher gives this worker (observed for a started worker: `docker run ... --name maestro-worker-<worker name> ...`; check what a resumed worker shows, and derive the name from the launcher's own function, never from a loose match on the text). Anything else, or an unreadable answer, refuses. That output holds the whole launch command: read only what the check needs, never log, show or pass it to the renderer. The text is folded to one line, as the manager's messages are, since each line could be sent as its own message: the waiting row shows and matches the folded text, and the box says so when the text has several lines. A text that starts with a dash must reach the worker as text, never as an option of herdr. The state, screen and menu checks are the same as for the other chats.

One checked send in core, shared by the three kinds of chat: take the manager reply's sequence (named target found again, state, screen clearly shows no menu, fresh lookup, same pane and session, state again, then the send: herdr's agent prompt, or the Docker send) out into a function that takes a target lookup. The manager's reply keeps its channel, rules, messages and results. One new channel replies to a worker or an other session, named by the existing typed session reference; the renderer never sends a pane id. Option picks, approval buttons and menu answers stay manager only and still refuse a worker or an other session.

Lookups, each run in full both before the screen read and just before typing, each asking herdr for its pane list uncached (never the rail's cached list, which is kept for a few seconds):
- Other session: its id is in the list computed at that moment, with a live pane carrying that session id. No herdr pane: the box is disabled and says why. A Docker worker whose manager is closed is listed there without a pane, because its pane carries no session id: decided by the user, it stays read only, with the true reason (its herdr pane can't be matched to this session), never "no herdr pane".
- Worker: ongoing, and every pane check its tab uses (recorded, live, not the manager's pane, same checkout, not shared). A host worker's pane must carry a session id. A Docker worker's pane that carries a session id is refused: it is another session on the host, and the worker's record can be written from a container.
- For every worker and other session, send only when herdr names the status idle, done or working. A missing or unknown status refuses (unlike the manager's reply): a pane left with only a shell reads as unknown, and text must never run there as a command.

Text that opens with the `[manager message]` marker (any case, leading spaces) is refused with the reason, for workers and other sessions, because the session and the chat would read it as the manager's.

The app writes no approval record. A reply counts exactly as the same text typed in herdr; a signed record is needed only where the worker's settings require one. The worker's manager is not told of the message, as when the user types in herdr today: a short hint by the worker's box says so.

Display: a sent message shows at once as a waiting row until the transcript holds it, in both chats, including a message the session reads mid-turn (the other sessions' chat does not read those today). A custom command or skill, the ones the `/` list offers, also gets a waiting row, matched to its recorded command (same name and arguments, recorded after the send), arguments containing `<` included. Any other text starting with `/` (a built-in such as `/clear`, which starts a new session id) gets no waiting row once the send succeeded. The same slash command rule applies in the manager's chat, its only change. A refused send keeps the draft and shows the reason. Drafts are kept per chat. The `/` and `@` completions accept the same typed session reference and use the session's own checkout root, its linked worktree included. "Open in herdr" on a worker's tab stays.

Also update, in the project's skills, code comments and page strings, the text that says these views are read only, the tests that assert it, and the guarded-files list for any module that now decides where text is typed. Guarded code: a cold review is due.

## Acceptance criteria

- [ ] From an other session with a pane and from a worker's tab, a typed message is sent verbatim to that pane (folded to one line for a Docker worker) and shows as the user's: first as a waiting row, then once from the transcript, also when it is read mid-turn
- [ ] Nothing is typed, and the draft and a reason stay, when: the target is blocked, a menu is open, the screen can't be read or is unclear, the pane or session changed between the checks, the status is missing or unknown, the worker finished, any worker pane check fails, a Docker worker's pane carries a session id or does not show that worker's own container in front, or the session has no pane
- [ ] Both lookups of a send read herdr's pane list uncached: a test through the path the main process uses, where the pane, session or status changes between the two reads, types nothing
- [ ] Text opening with the [manager message] marker is refused for workers and other sessions
- [ ] A Docker worker whose manager is closed stays read only and shows the true reason
- [ ] The manager's reply behaves as before except the slash command waiting row; its picks and menu answers are unchanged and refuse workers and other sessions
- [ ] A custom command or skill's waiting row goes when its recorded command appears, arguments containing < included; a built-in command such as /clear leaves no waiting row after a successful send; tests cover both
- [ ] A Docker worker's reply goes through herdr's pane run, only after both checks of its container's name; a test covers another container, a plain shell, an unreadable answer, a container that changes between the two checks, a text of several lines and one starting with a dash; every other chat still uses agent prompt
- [ ] The pane's process information is never logged, shown or sent to the renderer
- [ ] No channel accepts a pane id from the renderer
- [ ] Completions for a session in a linked worktree come from that worktree
- [ ] Tests cover each refusal with a fake herdr and assert that no text was sent
- [ ] No text in the project's skills, comments or pages still calls these views read only, except the cases that stay so, and none claims that every worker stop needs a signed record
- [ ] The done report lists the user's hand checks: one reply to an other session, one to a host worker if one runs, and one to an idle Docker worker

## Touched surfaces

- apps/maestro/src/core: herdr-client.ts (two new calls), manager-page.ts, worker-conversation.ts, live-sessions.ts, manager-completions.ts, contracts.ts, a new shared send module (owner: this task)
- apps/maestro/src/main: ipc.ts, managers-rail.ts, session-logs.ts; src/preload; src/shared/ipc.ts
- apps/maestro/src/renderer: manager-reply-box, worker-chat, the session and manager routes, the reply and manager-page utilities, dev-stub/session-log.ts
- the tests of all of these, including those of 442 and 443 that assert read only
- apps/maestro/.claude/skills/managers-rail; .claude/skills/workers-and-landing/sub-concepts/manager-page.md; .claude/skills/guard-design/guarded-files.txt
- no plugin version or generated library change expected
- parallel OK with 452 (shared: the workers-and-landing skill) and 453 (no shared file listed): whichever lands second brings in main

## Blocked by

None — can start immediately
