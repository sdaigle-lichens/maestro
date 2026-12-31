---
name: managers-rail
description: "The desktop app's managers rail and manager page: the herdr client, avatars, badges, Not running group, reply box, menu buttons, review file, the Chat / Log switch, and the Other sessions list with its /session/$id page. Use when editing herdr-client.ts, managers.ts or manager-*.ts, or when an avatar, badge, start command, reply or menu button misbehaves."
metadata:
  type: concept-skill
  version: "1.10"
  last-update: 6783e9669f4891be9a1c8270b195aa0ea52aa695
---

# Managers rail

The desktop app's live view of epic managers. Every manager that herdr shows as a live Claude pane,
across **all** herdr workspaces, gets an avatar in a right-hand rail. Under the avatars, the **open**
project's closed managers are listed as "Not running", each with a "Copy start command" button. The app
only reads herdr and copies a line; it never launches a manager. Task `267`.

**Scope:** an epic's manager has one avatar per epic. A non-epic manager (a session that runs a lone task, or a
session given the manager role with no task) also has one avatar per session, see "Non-epic managers" below (`435`).

## Files

| File | What it owns |
| --- | --- |
| `core/herdr-client.ts` | The app's one herdr client: `HerdrPort`, `nodeHerdr()`, `herdrOver()`, `parsePaneList()`. Bundled into the plugin's `maestro-epic.cjs`, so a change here bumps the plugin. |
| `core/herdr-events.ts` | The event subscription (app-only, `363`): `HerdrEventSource`, `herdrEventsOver`, `nodeHerdrEvents`, `parseHerdrEvent`, `parseSocketPath`, `HERDR_EVENTS_BUILT_AGAINST`. Never bundled into the plugin. |
| `core/managers-live-updates.ts` | The event driver's timing: the 250 ms debounce, the 15 s backstop poll, the reconnect backoff, `refreshPanes`, `managerKeysForPanes` (`363`). |
| `core/managers.ts` | The pure rules: key, initials, colour, git-root join, transcript facts, seen record, snapshot, Not running, start line, the marked-question option parser (`markedQuestionOptions`, `questionTextWithoutOptions`, `362`). |
| `main/managers-rail.ts` | The app-wide event driver's wiring, the cached snapshot, the transcript cache, the seen file, the IPC handlers' bodies. |
| `core/manager-blocked-workers.ts` | `448`: `liveWorkersOf`, the blocked-worker count per manager (ongoing workers that pass `checkWorkerLivePane`, with herdr's state). Kept out of `managers.ts` (import cycle). |
| `core/manager-notifications.ts` | `448`: the notification decision (`createNotificationDecider`), `notificationText`, `managerLabel`, and the two choices' file (`readNotificationSettings`, `writeNotificationSettings`). Pure. |
| `main/notifications.ts` | `448`: shows Electron notifications, the click (`openManagerPage`, `takePendingOpen`), logs the OS refusal (`failed`), the settings IPC bodies. |
| `renderer/src/components/managers-rail.tsx` | The rail: avatars, tooltip, badges, herdr-absent state, Not running group. |
| `renderer/src/utils/managers-context.tsx` | `ManagersProvider`: subscribes to pushes, seeds once, wraps `markSeen` and `copyStartLine`. |
| `renderer/src/utils/managers.ts` | Pure renderer helpers: tooltip lines, start-line toasts, readable text on a colour. |
| `core/manager-page.ts` | The manager page's rules: the reply and pick refusals, the conversation rows, the pinned question, `loadManagerPage`, `replyToManager`, `pickManagerOption`, `focusManager`. |
| `core/worker-conversation.ts` | `442`: the worker tabs: the ongoing workers (`ongoingWorkers`, `loadManagerWorkers`), the worker target (`resolveWorkerTarget`), the reply pane rule (`workerReplyPane`, `454`), the pane checks (`checkWorkerLivePane`), a Docker worker's kept transcript (`readKeptTranscript`), the authorship rule (`workerConversationEntries`), `loadWorkerConversation`, `focusWorker` and the stamp poll. Guarded (`guard-design`). |
| `core/manager-absorbed.ts` | `441`: the user's messages a manager absorbed mid-turn, as display rows: the authorship rule (`humanQueuedPrompt`), placement (`absorbedRows`), the chain cache and the refresh watcher. Guarded (`guard-design`). |
| `core/live-sessions.ts` | `443`: the Other sessions list (`listOtherSessions`), a Log tab's ref resolution (`checkSessionLogRef`, `locateSessionLog`) one other session's chat, and its reply pane rule (`otherReplyPane`, `454`). |
| `core/checked-send.ts` | `454`: the one checked send (`checkedSend`): target found again, state, screen shows no menu, a fresh lookup that must name the same pane and session, state again, send. Used by the manager's reply and by `session-reply.ts`. Guarded (`guard-design`). |
| `core/session-prompt.ts` | `459`: Allow once or Deny on a blocked worker's or other session's permission prompt (`answerSessionPrompt`, `sessions:answer`), by typed ref; order and window in `workers-and-landing`'s manager-page sub-concept. Guarded (`guard-design`). |
| `core/session-reply.ts` | `454`: the reply from a worker's tab or an other session's page (`replyToSession`), by typed ref. A Docker worker gets `herdr pane run` after two process-info checks of its container; others `herdr agent prompt`. Guarded (`guard-design`). |
| `core/reply-pending.ts` | `454`: which sent text gets a waiting row and how a transcript row matches it (a custom command's recorded `<command-name>` form). Import-free: the renderer imports it. |
| `main/session-logs.ts` | `443`: `sessions:other`, `sessions:otherConversation`, and the one log tail per window (`sessionLog:open` / `close`). |
| `renderer/src/components/chat-log-switch.tsx`, `utils/chat-log-view.ts` | `443`: the Chat / Log switch of each tab and its pure choice rules. |
| `renderer/src/components/session-log-panel.tsx`, `utils/session-log-tail.ts` | `443`: a chat view's Log tab (see `log-view`). |
| `renderer/src/utils/other-sessions.ts`, `renderer/src/routes/session.$id.tsx` | `443`: the sidebar entry's labels and the `/session/$id` page. |
| `renderer/src/routes/manager.$key.tsx` | The manager page an avatar click opens (`/manager/$key`). |
| `renderer/src/components/manager-chat.tsx` | `442`: the chat pieces both tab kinds render through (`ChatConversation` with `440`'s scroll rules, `AgentTextRow`, `UserRow`, `InputRow`, `ManagerMessageRow`, `ToolsRow`, `WorkingRow`, `OmittedNote`, `PAGE_COLUMN`; `455`: `PendingRow` marks a sending pick `data-sending`). |
| `renderer/src/components/worker-chat.tsx` | `442`: a worker's tab: its conversation, its reply box (`454`) and "Open in herdr". |
| `renderer/src/utils/manager-worker-tabs.ts` | `442`: pure tab rules: labels (`workerTabTitle`, `workerTabLabel`, `workerStateLabel`), `openTabAfterWorkers`, `workerFinishedNotice`, the activity filters, `tabForKey`, `MANAGER_MESSAGE_LABEL`. |
| `renderer/src/components/manager-reply-box.tsx` | The reply box: usable while the manager waits or works; disabled with main's reason when blocked or not live. Up or Down from an empty box, with options shown, moves focus to the options (`440`). `454`: the box itself is `ChatReplyBox` (draft key, hint, `send`, notes), shared by the worker tab and `/session/$id`; `ManagerReplyBox` wraps it over `managers.reply`. |
| `renderer/src/utils/session-reply.ts` | `454`: the worker and other-session boxes' pure pieces: `sessionDraftKey` (`worker:<key>#<name>`, `other:<id>`), `sessionReplyOutcome`, `sessionReplyHint` (main's `replyBlockedReason`), `foldNote` (a Docker worker's multi-line draft), `WORKER_MANAGER_NOT_TOLD_HINT`. |
| `renderer/src/components/manager-question-options.tsx` | The pinned question's pick list (`362`): the numbered options as a listbox; Up/Down and Tab/Shift+Tab move (`440`), Enter or click picks (`onPick`); `455`: the page sends `<number>. <text>` through `managers:pick` and hides the list. |
| `renderer/src/utils/manager-page.ts` | Pure page helpers: tool-activity summary, reply and pick outcomes, send gates, the hints, the waiting rows (`unmatchedPendingReplies`, `pendingReplyLabel`, `PENDING_REPLY_LABEL` (`440`); `455`: `SENDING_PICK_LABEL`, `visiblePendingRows`, `confirmedPick`), and for the pick list `highlightedOption`, `moveOptionHighlight`, `canPickOption` (`362`), and for the open question's display `QUESTION_INFO_CLASSES`, `QUESTION_OPTION_SELECTED_CLASS`, `conversationEntryText`, `isPinnedQuestionEntry` and `pinnedQuestionTextAboveBox` (`434`). |
| `renderer/src/utils/manager-page-view.ts` | The chat view's pure decisions (`440`): `showWorkingRow`, `workingAnnouncement`, `isAtBottom`, `rowChangeCause`, `scrollAfterChange`, `pickNoticeAfterLoad`, `replyBoxArrowTarget`, `optionListKey`, `optionOnEntry`, `OPTION_KEYS_HINT`. Imports `moveOptionHighlight` from `manager-page.ts`, which owns the one-step move. |
| `core/manager-question-memory.ts` | `436`: the open-question memory per manager key and session id (`createQuestionMemory`, `QuestionTracker`), shared by the badge, the page and the pick. Guarded (`guard-design`). |
| `core/manager-completions.ts` | The reply box's lists for the manager's project: skills, commands, agents, git-tracked files (`270`). |
| `renderer/src/utils/reply-tokens.ts` | Pure token grammar: `/name`, `@agent-<name>`, `@path`, quoted `@"path"`; matching, insertion, preview segments (`270`). |
| `renderer/src/utils/reply-box.ts` | The in-memory draft store, one per chat's draft key (`454`), and the completion options for the reply box (`270`). |
| `core/manager-menu.ts` | The menu recogniser (`menuOptions`, `recogniseMenu`, `looksForMenu`, `menuForStatus`, `keysFor`), `WAITING_STATUSES` (re-exported from `manager-page.ts`), the review-file lookup (`latestReviewFile`) and the checked copy (`copyReviewFile`). `459`: the several-calls rule (`severalCallsPermission`: every waiting call a Bash call, one whose command the block shows), the new pages' rule (`recogniseSessionPrompt`), the card view (`sessionPromptView`), `promptBlockText`, `DOCKER_PANE_KEYS_CHECKED`. |
| `renderer/src/components/manager-menu-card.tsx` | The menu card on the manager page: Approve / Reject or Allow once / Deny, the review file link, a refused answer's line. |

The rail sits at the far right of the root layout (`__root.tsx`), beside the session pane.

## herdr-client.ts and herdr-events.ts: the herdr callers for this epic

- **Explicit pane ids only.** Every call names `w<id>:p<id>` (`HERDR_PANE_ID`). Never `--current`, never a
  focused-pane default: the app is not inside a pane, so "current" is whatever the user touched last. A
  bare word such as `focused`, `current` or `1` fails the regex and is refused before any process runs.
- **Argv, never a shell.** `execFile(bin, args)`, so a prompt's text cannot become syntax.
- **GUI PATH.** `herdr` is found with `resolveOnPath` from `claude-cli.ts`, the same way the `claude` CLI is,
  and run with `claudeChildPath`. A desktop launch does not inherit the login shell's PATH.
- **Tolerant parse.** `parsePaneList` accepts a bare array, `{panes}`, `{result: {panes}}` or `{result: [...]}`,
  and a notice line before the JSON. Unknown fields are ignored, a missing field is `null`, and a pane with no
  valid id is dropped. Anything unreadable is "unavailable", never a throw.
- **Errors are values.** Missing binary, timeout, non-zero exit or herdr's own `error` JSON all become
  `null` (reads) or `{ok: false, error}` (actions).
- **Calls:** `listPanes` (`pane list`), `readPane` (`agent read`), `promptAgent` (`agent prompt`, refused by
  herdr for a blocked agent), `sendKeys` (`agent send-keys`), `focusPane` (`agent focus`).
- **Isolation.** The module imports `child_process`, so it is on the reviewed list in
  `test/isolation.test.ts` (see [`claude-session-bridge`](../claude-session-bridge/SKILL.md)).
  `worker-delivery.ts` keeps its own `herdr pane run` / `pane close` on the plugin side and is unchanged.

## herdr-events.ts: the subscription (`363`)

- **Event subscription** (`nodeHerdrEvents`, `herdrEventsOver`). One long-lived unix socket (a named pipe on Windows), path from the `socket:` line of `herdr status server`, read at each connection. The app sends `events.subscribe` with one `pane.agent_status_changed` entry per watched manager pane and waits for `subscription_started` (5 s, else unavailable). The stream is newline-delimited JSON; a line over 1 MiB ends it. A changed pane set replaces the connection; the same set does not.
- **Event parse** (`parseHerdrEvent`). Accepts the name with dots or underscores, needs an explicit pane id, ignores other fields, and never throws. Other events are dropped.
- **Version record.** `HERDR_EVENTS_BUILT_AGAINST = "0.9.5 / protocol 22"` (live check PASS, 2026-12-26).
- **Isolation.** The module imports `child_process` and `node:net`, so it is on the reviewed list in `test/isolation.test.ts`.

## managers.ts: the join, the badge, the lists

**Identity.** A manager's key is `<main checkout root>#<slug>` (`managerKey`; a slug never holds `#`).
Initials come from the slug's first letters (`managerInitials`). Colour is FNV-1a over the key into a fixed
10-colour palette (`MANAGER_PALETTE`). **Reordering the palette recolours every manager.** Both are stable
across restarts for the same project and epic.

**The join** (`joinPanes`, per main checkout):

1. Pane `cwd` → nearest `.git` (`gitRootOf`) → main checkout (`mainCheckoutRoot`) → `.claude/epics/*/state.json`.
   A subfolder of the repository still resolves.
2. **By id:** the pane whose Claude session id equals the epic's `manager.session_id`.
3. **By title, for epics no pane matched by id:** the pane whose title equals `manager.name`. Set
   `rerunSetManager` only when that pane has a session id that differs from the recorded one, so the avatar
   can say to re-run set-manager. A manager after `/clear` is shown, not dropped.

| Trap | Why it bites |
| --- | --- |
| Joining by cwd alone | A worktree or a subfolder maps to the wrong checkout unless the git root is found first. |
| Matching the same pane twice | `used` stops one pane from standing for two epics. |

**State.** `agent_status`: `working` → working, `blocked` → blocked, anything else → waiting.

**Badge and dot.** `needsYou = blocked || openQuestion`. `openQuestion` is `openQuestionIndex(messages) >= 0`: the newest marked question (manager text containing `MANAGER_QUESTION_MARKER`) with no user reply after it. Reports and status text in between do not close it. The badge and the page's pinned question share this one rule (`268`); change it only in `openQuestionIndex`. A pending approval under `idle` or `done` also sets `needsYou` (see "Needs the person" under the approval menu). `unread` is the smaller dot: not
`needsYou`, a newest manager message exists, and its id differs from the seen record's. An ordinary status
message therefore shows only the dot.

- **Manager text** is an assistant message with text, not from a subagent (`isManagerText`).
- **A user reply** is typed text from the person (`isUserReply`): not a tool result, not a subagent, not a
  `[manager message]` line the app or a worker typed, and not a block the harness wrapped in a tag
  (`opensWithHarnessTag`: an opening tag the same text closes). Text that only starts with `<` (`<3`, `<- the first one`)
  is a reply: the `268` fix, so such a reply clears the badge.
- **Message id** is the message's `uuid`, else its position (`#<index>`).

**Transcripts.** Read through the injected `readMessages`, which is `readStoredMessages` in `agent-sdk.ts`
(the SDK's `getSessionMessages`). Tried in the pane's `cwd`, then the main checkout. **Never walk
`~/.claude/projects`**; `agent-sdk.ts` is the only SDK importer.

**Seen record.** `markSeen` writes `managers-seen.json` in the app's userData folder as
`{ <key>: { at, lastMessageId } }`, atomically (temp file, then rename). `readSeen` is tolerant: missing or
malformed reads as empty, and a malformed entry is dropped. It survives a restart.

**Not running** (`closedManagers`, the open project only, no herdr needed). An epic is listed when:

- it has at least one task in the task tracker whose status is not `done`;
- its manager is not live by `isManagerSessionLive`;
- no avatar already stands for its key.

A manager live **outside** herdr therefore has no avatar and is also not listed: the app never offers a second
session of a live manager.

**The start line** (`startLine`, computed at click time). It calls `openManagerPlan()` from `epics.ts`, the same
function behind `maestro-epic.cjs open-manager`, and never builds the command or the channel flag itself:

| Case | Result |
| --- | --- |
| Manager live | `reason: "live"`, nothing copied, the UI says it is already running. |
| Normal | Copies `cd <launchFrom> && <command>`, both shell-quoted via `shellQuoteAlways`. |
| `channels: "unknown-marketplace"` | Copied without the flag, with the reason. |
| `channels: "on"` | Adds `CHANNEL_DIALOG_NOTICE`: Claude Code asks to confirm the flag at every start. |
| `channelsBlocked` set | Adds that a manager reported the channel as blocked by policy. |

Because the plan is computed at click time, a setting changed or a manager started since the list was drawn
counts. `epics.ts` and `manager-channels.ts` are read only here.

## Chat / Log switch and Other sessions (`443`)

- **Chat / Log switch.** Every manager-page tab (the manager's and each worker's) and each Other sessions page has `ChatLogSwitch`. On the manager page it sits in the header row, beside the title; the worker tabs, when there are any, take a row below. Each tab keeps its own choice while open. Log shows `SessionLogPanel` with a ref: `{kind: "manager", key}`, `{kind: "worker", key, worker}` or `{kind: "other", id}`. The renderer never sends a path. Folder resolution and the tail are in `log-view`.
- **Other sessions** is a sidebar section (`data-testid="other-sessions-group"`) under the avatars. It lists every other live Claude session: not a manager on the rail, not a worker of a live manager. It works with herdr unavailable too.
- **Sources** (`listOtherSessions`, `core/live-sessions.ts`). (1) herdr panes whose cwd is a git checkout of an open or recent project, or of one of its linked worktrees, and that carry a session id; (2) session folders in those checkouts whose session is live by a fresh heartbeat (`isSessionLive`), the whole list when herdr is unavailable. Roots come from the open and recent projects and `git worktree list` (cached 30 s).
- **Exclusions.** The rail's managers; the ongoing workers of each rail manager (a worker whose manager is not on the rail is listed); every session a final `SessionEnd` marked ended. A resumed session is listed again, since its start removes the mark.
- **Entry.** Initials, tooltip (name, project, worktree, state), and "(no herdr pane)" when the session has no pane. State labels: Working, Waiting, Blocked, Live.
- **Polling.** The provider asks `sessions:other` every `OTHER_SESSIONS_POLL_MS` (7 s) and on each rail push.
- **`/session/$id`** (`routes/session.$id.tsx`): the chat (`sessions:otherConversation`, read on open and every `OTHER_CHAT_POLL_MS`, 5 s), the Log tab behind the switch, and (`454`) a reply box (`sessions:reply`, see "Replies to workers and other sessions"). No pick, no focus; a blocked session's permission prompt card (`459`, Allow once / Deny through `sessions:answer`). The id is checked against the list computed at call time.
- **Ended.** Once a session is no longer listed the page says so and shows nothing of it. It returns if a later list has it again (for example after the computer slept).

## Non-epic managers (`435`)

A manager that belongs to no epic gets an avatar too: one per session, across all herdr workspaces of the project.

- **Key:** `<main checkout root>#session:<session id>` (`sessionManagerKey`, `SESSION_KEY_PREFIX`). An epic slug never
  holds `:`, so the two kinds never collide. `sessionIdOfSlug` reads the id back.
- **Join** (`joinCheckout`, per main checkout). It runs after the epic join has taken its panes: a pane whose Claude
  session id is a manager's and that no epic took is a session manager. A session an epic took is not one.
- **Data sources:** the lone-task scopes (`loneTaskScopesOf`: each epic state whose manager has a name), latest
  first by `set_at` then number; the session's stored name record; the pane title. The task title is the task file's
  first `# ` heading (`loneTaskTitle`).
- **Name** (`sessionManagerName`): the stored name, else the latest scope's manager name, else the pane title, else the
  first 8 characters of the session id.
- **Avatar text** (`sessionManagerInitials`): the latest task's number; with no task, the initials of the name, or for a
  generated name (`maestro-mgr-<id8>`) the id's first two characters.
- **Shown:** the page header reads "Manager" over the name, then the tasks: the latest task's number and title, then
  the others' numbers (`ManagerAvatar` and `ManagerPage` gain `kind`, `sessionName`, `tasks`). Within a project,
  epic avatars come first, then session managers, each by name.
- **Target** (`resolveManagerTarget`), tried in order: the key names an epic; a live pane that the join makes an epic's
  manager (answered as that epic); a live session manager; an epic that records the session (answered as that epic);
  a lone-task scope that records it (an ended session, not live). Anything else is refused. With herdr unavailable only
  the last two can resolve, so a no-task session manager is unknown.
- **Pane again:** every action finds the pane by session id (`livePaneOf`), never by a pane id kept from earlier.
- **Role change or end:** a session that no longer joins as a manager has no avatar. An open page whose key no longer
  resolves keeps its last conversation, shown as not running (`notRunningPage`, `gone`), and nothing can be sent.
- **Plain-questions hint:** a session manager with no task (`plainQuestionsUngated`) gets `PLAIN_QUESTIONS_UNGATED_HINT`,
  shown before the project-setting hint (`plainQuestionsOff`). Its text says the manager's questions may open menus the
  page cannot answer, so answer them in herdr.

## main/managers-rail.ts: poll, cache, seen file

- **One app-wide driver**, not one per window. `startManagersPoller` starts `managersLiveUpdates` with `nodeHerdrEvents`, and takes a getter for the open project root that is read at each refresh.
- **Events.** An event for a watched manager pane starts one fixed 250 ms window (`EVENT_DEBOUNCE_MS`) from the first event; later events in it are not extended. Its panes go to `refreshPanes`, which first waits for any refresh already running, then drops their cached transcripts and starts a refresh in the same step. An event for any other pane is dropped before a read.
- **Backstop poll.** `MANAGERS_POLL_MS = MANAGERS_FALLBACK_POLL_MS = 15_000`, in both modes. With no subscription it is the whole rail.
- **Reconnect.** A drop or refusal waits 1 s, 2 s, 4 s … capped at 30 s (`RECONNECT_BASE_MS`, `RECONNECT_MAX_MS`); going live resets it. Going live refreshes every watched pane once, because changes during the gap were never delivered. A drop never stops the rail.
- **One in-flight refresh.** Concurrent `refreshManagers()` calls share it; an event refresh waits for it, then starts its own.
- **Push only on change.** `publish` compares the JSON text and sends `managers:changed` to every window only
  when it differs.
- **Survives a project switch.** The snapshot is main-owned and is **not** retargeted on `project:changed`,
  the same counter-instance as the worktree log tabs (see [`electron-shell-invariants`](../electron-shell-invariants/SKILL.md)).
  Only `notRunning` follows the open project, because the getter is read each poll.
- **Transcript throttle.** `TRANSCRIPT_MAX_AGE_MS = 30_000`. A cached transcript fact is reused while the
  pane's session id, status and title are unchanged and the entry is younger than 30 s (`267` q002). Entries
  for keys with no avatar are pruned. An event refresh drops its panes' cached transcripts first, so a fast turn still reads its transcript.
- **Handlers.** `managers:copyStartLine` acts only on a key in the cached `notRunning` list and writes the
  clipboard here. `managers:markSeen` acts only on a cached avatar key, records its newest message, and pushes
  the snapshot with the dot cleared. Unknown keys change nothing.
- **IPC:** `managers:snapshot`, `managers:copyStartLine`, `managers:markSeen` and the events `managers:changed` and `managers:activity` (the manager keys to reload; sent after every event-driven refresh, even when the snapshot is unchanged). The manager page adds `managers:page`, `managers:reply`, `managers:pick`, `managers:focus`, `managers:completions`, `managers:answer` and `managers:openReview` (below).

## The manager page (`268`)

`core/manager-page.ts` builds the page for `managers:page`, `managers:reply`, `managers:pick` and `managers:focus`. It takes the injected `HerdrPort` and `readMessages`; nothing here spawns.

- **Key only.** The renderer sends `<main checkout root>#<slug>`. `resolveKey` checks the epic exists in that project. Each call re-derives the pane with `findLiveManager` (the same join); the renderer never names a pane id.
- **Reply rule** (`replyRefusal`): `waiting` (herdr idle or done) and `working` take a reply; Claude Code holds a message typed mid-turn and reads it during or after the turn. `blocked` and not-live are refused with a reason and nothing is typed. The state is read from herdr at send time, not from the cached snapshot. `436`: the screen is checked for a menu before typing (see below). Blank text is `empty`; herdr refusing the prompt is `failed`. A success returns the state and `sentAt`.
- **Pick rule** (`pickRefusal`, `managers:pick`): only `waiting`, and only while herdr names it `idle` or `done` (`WAITING_STATUSES`, `436`). A pick answers the question on screen, so `working` is refused, as are blocked and not-live. `pickManagerOption` re-reads the pane and the transcript, then looks the pane up once more as the last step before typing: `working`, blocked and not-live are refused again. `changed` when the open question is no longer the one the page showed, has no such option, or the pane or session differs from the one whose transcript was read. The window left is that last lookup. Nothing is typed on any refusal. The page's `canPickOption` and `pickBlockedReason` carry this rule; the pick list is disabled with `pickHint`.
- **Waiting row** (`414`): each send (a reply or a pick) adds one `PendingReply` to the route's state for that manager, kept only while its page is open. `unmatchedPendingReplies` drops it when a transcript `user` row has the same trimmed text and an `at` not before `sentAt`, one row per send, oldest first, so it never shows twice. A row with no `at` matches nothing. The user rows include the absorbed ones (below), so a send matches at most one row of either kind. Its label (`pendingReplyLabel`) says only that it was sent (and that the manager was working then) with no confirmation yet that it was read. `455`: a sending pick says `SENDING_PICK_LABEL` ("Sending…") until main answers.
- **Optimistic pick** (`455`, renderer only; main's pick checks unchanged): on the click or Enter itself the route hides that question's list, keys hint and section, and adds a `sending` row ("Sending…", `SENDING_PICK_LABEL`) with the option's `reply`. The hidden state is the route's (`pickedQuestions`, by question id, with a ref that refuses a second pick of that question synchronously), so it survives every reload, even one that still reports the question as open and pickable (herdr status and transcript lag, assumed), and a worker's tab and back; it is lost only when the page closes. A sending row has no `sentAt` and is never matched (`unmatchedPendingReplies` skips it); `visiblePendingRows` hides it while an unused `user` row with its text follows the question's entry (with that entry not among the entries: one whose `at` is not before the pick started, `pickedAt`, this machine's clock; this assumes one clock, as the manager runs in the local herdr on the app's own machine, the only managers the epic covers), so the text shows once. Main's success turns it into the waiting row with main's text and time (`confirmedPick`, same id). A refusal or failed call removes it, shows the sentence unless a different question is pinned by then, and shows the list again. A newer question is never hidden, and a late result touches only its own row and question. While hidden, the question's message shows its option lines (`conversationEntryText`'s `optionsShown`), focus that was in the list moves to the reply box, and the box's arrows do not reach the list.
- **Verbatim send:** `herdr.promptAgent(paneId, text)`. A sent reply drops that key's transcript cache and triggers a poll, so the badge catches up.
- **Conversation** (`conversationEntries`): manager text (marked questions flagged), the person's replies, other user-turn input, and consecutive tool calls merged into one `tools` row. Subagent messages and tool results are left out. The newest `MANAGER_PAGE_MAX_ENTRIES` (400) rows are kept; the rest are counted in `omittedEntries`.
- **Pinned question:** `openQuestionIndex`, the same rule as the badge, read through the question memory (`436`, below). It can be outside `entries` when the list is cut.
- **Row times** (`449`): every row of the manager, worker and other-session chats takes an optional `at` (the transcript's recorded timestamp, through the SDK reader's `timestamp`, which the SDK type does not declare). `rowTime` shows the time for today, else the date and time, in the user's locale, with the full date as hover. A row with no recorded time shows none; a tools row takes its first call's time.
- **Terminal screen** (`449`): `screenStartsCollapsed` is true only while the menu is `approval`. Then `<pre id="manager-screen">` stays rendered with `hidden` behind "Show terminal screen" (`terminalScreenToggleText`); it opens for a permission prompt and when there are no buttons. An opened screen closes again once the approval is gone.
- **Pinned question display** (`434`): its message is a normal conversation row in the info style `QUESTION_INFO_CLASSES` (primary tokens, never amber). While it has options shown above the box, `conversationEntryText` leaves the option lines out of that row (`displayText`); `455`: after a pick hid the list they show again. Above the reply box sits only the pick list (`ManagerQuestionOptions`), with no heading; the selected row uses `QUESTION_OPTION_SELECTED_CLASS`, which must differ from the box background. `pinnedQuestionTextAboveBox` puts the question text above the box only when its message is not among `entries`, and then shows `displayText` (or the full text with no options). Once answered it is no longer pinned and the message shows its full text again.
- **Pinned question options** (`362`): `pinnedQuestion` adds `options` (`{number, text, reply}`) and `displayText`. Only text after the `[maestro-question]` marker is read. A run starts at option `1.` and goes on while the numbers are consecutive; an indented line continues the current option, and a blank line is skipped; an unindented line, an option out of sequence or a code fence ends the run. The LAST run of two or more wins, so a numbered list in the question body is passed over. With no run, `options` is empty and the page shows `text` as before. With a run, `displayText` is the question without the option lines, so the invitation line stays. The renderer keys the list by the question id, so a new question starts at its first option. A pick sends `reply` through `managers:pick`, under its own rule (above).
- **Blocked screen:** a blocked manager's `herdr agent read` output is returned read-only; the reply box says to answer in herdr.
- **Plain-questions hint:** `plainQuestionsOff` when the project's `manager_plain_questions` is off.
- **Any project:** the page reads its own epic, transcript and pane, not the open project's.

The renderer: `routes/manager.$key.tsx` reads `managers.page(key)` on mount, on each rail push, after a reply or pick, and on each `managers:activity` push that names its key (`managers.onActivity`). `components/manager-reply-box.tsx` calls `managers.reply`. The manager's own tab has no "Open in herdr" button: `managers.focus` (`herdr agent focus`) stays in the IPC contract with no renderer caller. Only a worker's tab has the button.

## Absorbed messages (`441`)

A message the user typed while the manager worked, which the manager read mid-turn, shows as a `user` row. Display only: question, reply, pick and menu rules still read the SDK reader's messages alone.

- **Source.** The session's transcript file, read again read-only through `readTranscriptEntries` in `agent-sdk.ts` (the SDK's `@alpha` `importSessionToStore`, pinned 0.3.241). Tried in the pane's cwd, then the main checkout. Nothing is stored by the app. The SDK reader drops `queued_command` attachments, which is why the file is read.
- **Authorship** (`humanQueuedPrompt`, fail closed). All must hold: `type` `attachment` with a string `uuid`; `isSidechain` exactly `false`; not `isMeta`; no `teamName`; attachment `type` `queued_command`, `commandMode` `prompt`, not `isMeta`; `origin.kind` exactly `human`; `humanTurn` `true` or absent (`false` is never shown); prompt a string or text blocks only, non-empty. Channel, peer and other origins are refused. The text never decides.
- **Placement** (`absorbedRows`). By `parentUuid`, never by time: after the nearest ancestor the reader returned, on the branch the page shows. Only messages after the file's last compaction boundary count. A message whose `source_uuid` is already a reader message is left out.
- **Cache** (`cachedChainReader`). A session's chain is reused while its file stamp (size and mtime) is unchanged; `CHAIN_CACHE_MAX` is 8.
- **Refresh** (`absorbedWatcher`, `main/managers-rail.ts`). After each refresh, a working manager whose newest absorbed message changed gets a `managers:activity` push, so an open page reloads. The first check of a key only records.
- **Waiting row.** One-to-one with the user rows above: a waiting row is replaced by the matching `user` row, whether the reader's or an absorbed one.
- **Known limits.**
  - An absorbed message in a compaction's preserved segment does not show.
  - A new absorbed message appears at the next rail refresh, not at once.
  - An app-sent message and one typed in the terminal look the same.

## Worker tabs (`442`)

The page header has one tab per ongoing worker of the manager, beside the manager's own. Main and core side; the renderer's tabs are @frontend's.

- **Which workers:** the workers recorded for the manager (its epic's state, or a lone-task manager's task scopes) with no `finished_at`, one per name (`ongoingWorkers`). Label: task number (the task file's leading digits), title (`loneTaskTitle`) and state: herdr's `stateOf` for the worker's recorded pane, or `not-running` when no pane is recorded or herdr does not list it.
- **Target.** The renderer sends the manager key and the worker's recorded name; `resolveWorkerTarget` checks both against the recorded state (`unknown`, `finished`). A `WorkerTarget` is never a `ManagerTarget`: no pick or approval channel takes a worker (`459`: `sessions:answer` takes its permission prompt by typed ref), and `resolveManagerTarget` still refuses one. Its reply goes through `sessions:reply` (`454`).
- **Host worker:** the recorded pane, found again in a fresh pane list, then that pane's session through `readStoredMessages` (pane cwd, then the main checkout). Refused, each as "No readable conversation" with "Open in herdr" off: no pane recorded, pane gone, the manager's own pane, pane in another checkout, pane recorded for another unfinished worker (`otherWorkerOnPane`, the relay's rule), no session id.
- **Docker worker:** the newest session of its kept folder (`workerTranscriptDir`, `latestTranscriptSession`), read as untrusted input: no link at the folder or file (`inFolder`, `openCheckedFile`), at most 16 MiB from the end (`truncated`), malformed lines skipped. The SDK cannot read such a folder itself, so the lines are handed to `getSessionMessages` through a read-only `sessionStore` (`readMessagesFromEntries`, `agent-sdk.ts`), which builds the chain. "Open in herdr" needs the same pane checks, without a session.
- **Authors kept:** the worker's text is `worker`; a user-turn line opening `[manager message]` (any case) is `manager-message`, marker removed, never `user`.
- **Messages read mid-turn:** `441`'s `absorbedRows`, reused: a host worker's chain through a second `cachedChainReader` (`readWorkerChain` in `main/managers-rail.ts`), a Docker worker's from the same kept entries (`chainCollector`). Both pass `{ unclear: true }`: besides the user's proven prompts (`humanQueuedPrompt`, shown `user`), the chain keeps `unclearQueuedPrompt`s (another session's `peer` message, a missing or unknown origin, `humanTurn` not `true`; never a meta entry or a subagent's hand-back), which `conversationEntries` turns into `input` rows marked `unattributed` and the worker tab shows as `unattributed`, never `user`. Either kind opening `[manager message]` is `manager-message`: the manager's text reaches a host worker as a `peer` `SendMessage`, a Docker worker as a line typed into its pane. The manager page's own chain leaves `unclear` off and is unchanged.
- **Launch prompt (q006):** the launcher starts a worker with `/maestro .claude/maestro-tasks/<task file>` as the session's opening prompt (host `launchCommandFor`, Docker `workerRunArgs`); a resume sends none. That text (typed, or as Claude Code records the command, `isLaunchPrompt`) is `launch-prompt` ("Launch prompt") only when it is the read's first message and the read starts at the session's start (`launchPromptCheck`: not a cut Docker transcript); anywhere else it is `unattributed`. Never `user`.
- **The manager's own pane (q006):** a worker pane that is the manager's live pane (`livePaneOf`) or carries the manager's session (`transcriptSession`) is refused (`manager-pane`): "No readable conversation" and "Open in herdr" off, for a Docker worker too.
- **Known limit:** the `[manager message]` prefix decides the manager's label; it does not prove the sender (display only, never shown as the user's).
- **Known limit:** a host worker's transcript is read by the SDK with no link or size check of ours, as the manager's chat is; only a Docker worker's kept folder gets them.
- **Known limit:** a person who types the exact launch command as the first message reads as "Launch prompt", since the text alone cannot tell them apart.
- **Known limit:** a resume sends no prompt, so a resumed session has no "Launch prompt" row.
- **Known limit:** the tab row is hidden while the manager has no unfinished worker (no tab, no row).
- **Live updates:** `managers:workers` starts watching that key's workers, `managers:unwatchWorkers` stops. Their panes join the event subscription (`resync`); an event for one sends `managers:workerActivity` and never refreshes or re-reads a manager (`splitEventPanes`). While any tab is shown, each worker's transcript stamp is checked every 5 s (`WORKER_STAMP_POLL_MS`, no transcript read), and the 15 s backstop names every shown worker. Expected delay: about 0.3-1 s at a status change, within about 5 s for new messages while it works, 15 s at most otherwise. Only the open tab's conversation is read.
- **Renderer:** the tab list (`WorkerTabs` in the route) shows only when the manager has a worker: the manager's tab, then one per worker (dot, `#<number> <title>`, state; one row that scrolls sideways, each label cut with the full text on hover; Left/Right/Home/End move). The manager's tab stays mounted but hidden while a worker's is open, so its draft, notices and scroll survive; its `managers.page` read waits until the user comes back (only the open tab is read). `WorkerChat` mounts for the open worker only and reads on mount and on a `managers:workerActivity` naming it. A worker no longer listed, or a `finished` answer, returns to the manager's tab with one line (`manager-tab-notice`). A worker tab has a reply box (`454`) and a permission prompt card when blocked (`459`), but no options or approval; "Open in herdr" stays, disabled with the reason when the conversation is unreadable or `canFocus` is false. A `manager-message` row is `ManagerMessageRow` (labelled "From the manager", neutral card on the left), an `unattributed` row `UnattributedRow` (labelled "Message, sender not confirmed", dashed card on the left), a `launch-prompt` row `LaunchPromptRow` (labelled "Launch prompt", monospace), none `UserRow`.

## The chat view and keyboard control (`440`)

The decisions are pure, in `utils/manager-page-view.ts`. The route (`routes/manager.$key.tsx`) and the two components only apply them.

- **Working row.** `showWorkingRow`: the page is live and `working`. "Working…" sits after the last conversation and waiting row, on the manager's side. It is not an entry and names no tool. Its dots stop under reduced motion; the word carries the meaning. A `role="status"` region announces "The manager is working." once per working period (`workingAnnouncement`), so a refresh announces nothing. It replaced the reply box's line (`WORKING_REPLY_HINT`, now removed).
- **Following.** `rowChangeCause` names the change: `open`, `own-send` (a waiting row from the user's own send or pick), `new-row`, `working-row`, `replaced`. `scrollAfterChange`: opening and the user's own send go to the bottom; a new row follows only when the user was at the bottom (`isAtBottom`, 48 px margin). Otherwise the position is kept and a "New messages" button (`manager-new-messages`) shows. It goes to the bottom and disappears once the bottom is reached by any means. The working row and a `replaced` row never raise it.
- **Replaced, not new.** A waiting row that the transcript now shows (`unmatchedPendingReplies`, one row per send) is the same message: `replaced`, never "New messages". Task `441` (messages absorbed mid-turn shown as user rows) relies on this one-to-one match; keep it.
- **Waiting label.** `PENDING_REPLY_LABEL`: "Sent · not confirmed as read", in every state at send time.
- **Refusal sentence.** `pickNoticeAfterLoad`: the first page loaded after a refused pick fixes the question it is compared with, so the reload the refusal causes keeps the sentence even when it changes or removes the question. A later page with a different pinned question clears it, as do a successful send and a new pick. `455`: a late refusal for an earlier question shows no sentence once a different question is pinned.
- **Keys in the reply box** (`replyBoxArrowTarget`): Up or Down moves focus to the options only when the box is empty, its `/` and `@` list is closed and options are shown (Down to the first, Up to the last). With text, or the list open, the arrows behave as before.
- **Keys in the option list** (`optionListKey`, `optionOnEntry`): Up/Down and Tab/Shift+Tab move the highlight (the one-step move is `moveOptionHighlight`). Tab on the last option and Shift+Tab on the first leave the list by the browser's focus order, so focus is never trapped. Entering by Tab starts on the first option, by Shift+Tab on the last. Enter picks through `managers:pick` and its checks; Escape returns to the reply box. A disabled list (`canPickOption` false) sends nothing, and a new question never takes focus. `455`: a pick hides the list; focus that was in it goes to the reply box first. Approve/Reject and Allow/Deny have no shortcut. `OPTION_KEYS_HINT` names the keys under the list.
- **Layout** (`PAGE_COLUMN`, `mx-auto w-full max-w-6xl px-3`): the header, notices, conversation, options and reply box share one column. The header is one row (the title is cut, full text on hover) and shows no manager state; with herdr down, `replyHint` and `pickHint` say "herdr isn't running."; a session manager's task lines add one more such line.

## Open question, menu check and the older view (`436`)

- **Closing rule** (`closingIndexes`, `managers.ts`). A marked question closes only on a typed reply (`isTypedReply`) or on the manager's own `AskUserQuestion` answered with free text (`menuAnswerKind` reads the tool result's text). Never closing: a listed option; a dismissed, errored or refused menu; a multi-select or unreadable answer (`unknown`); a worker or channel message; a compaction summary (`This session is being continued from a previous conversation`); an interruption line (`[Request interrupted by user`).
- **Older view** (`manager-question-memory.ts`). Right after a channel event, `getSessionMessages` returns an older view for a few seconds. Reproduced with the real SDK (0.3.241). Why it happens is assumed, not traced: a channel event is an `isMeta` entry that the reader drops with the leaf, so an older branch wins until the next non-meta entry. In that view the newest question can be missing, an earlier reply can look newest, or an old question can look open again.
- **Question memory.** One `QuestionTracker` in main, keyed by manager key and session id. It keeps the newest marked question and whether it closed. A question missing from a read stays open. It closes only on closing evidence timed after it, or when a newer marked question replaces it. A new session id starts empty. Memory only: lost on restart.
- **Early re-read** (`olderViewRereads`, `managers-live-updates.ts`). A read that looks older than the previous one schedules a re-read of that manager after `OLDER_VIEW_REREAD_MS` (1500), at most `OLDER_VIEW_MAX_REREADS` (3) in a row, one pending per manager. A read that is not older cancels it and resets the count. `rereadManager` waits for a running refresh, drops the cached transcript, refreshes and notifies the page.
- **Menu check before typing** (`screenMenuCheck`, `manager-menu.ts`). `no-menu`: the input box is the last line on the screen. `menu`: a `menuOptions` run, or any numbered line with a cursor. `cannot-tell`: anything else. Only `no-menu` lets text through. A failed screen read is refused too.
- **Reply order** (`replyToManager`): state from herdr, screen check, last pane lookup. A reply never reads the transcript; the screen check alone decides it. Refusals: `menu` ("A menu is open"), `menu` ("cannot tell", `cannot-tell` or unread).
- **Pick order** (`pickManagerOption`): state (`working`, blocked, not live; `status-unknown` unless herdr says `idle` or `done`), transcript read, memory must hold the question in the fresh read (else `changed`, "try again"), a pending `AskUserQuestion` in that read refuses (`menu`), screen check, last pane lookup and state check again. Nothing is typed on any refusal.
- **Remaining window.** A menu can open between the last lookup and the typing. The window is reduced, not closed.
- **Accepted limits**
  - A typed rejection reason closes a question (it is a typed reply).
  - A reply absorbed mid-turn may leave the question on screen (it is a `queued_command` attachment, not a transcript row).
  - A question asked before a compaction is lost to an app opened later (no transcript evidence, no memory).
  - An app opened during the older-view seconds has no memory yet, so the question can be missing until the next read.
- **Accepted deviations**
  - Options are disabled for an unanswered menu question (a pending `AskUserQuestion` in the transcript) and for an unknown herdr status: the pick refuses with the same reason.
  - A reply never reads the transcript (see reply order).
  - A numbered-list draft with its cursor on a numbered line is refused as a menu (fails closed).
- **Tests and fixtures.** `test/core/manager-question-436.test.ts`, `manager-actions-436.test.ts`, `manager-cold-436.test.ts`, `managers-live-updates-436.test.ts`; `test/core/manager-screens-436.ts` (assumed screen fixtures, not captured from a live herdr); `test/core/fixtures/436-samples.json`; `test/renderer/manager-page-436.test.ts`.

## The reply box's completions and draft (`270`)

- **`managers:completions(key)`** answers the lists for the project of the manager the key names (`resolveManagerKey`,
  now exported from `manager-page.ts`), never the open project. The renderer sends no path. An unknown key answers
  `unknown` and reads nothing. Read it once per page open.
- **Lists** (`readCompletions`): `slash` is `discoverSkills`, then `.claude/commands` (project, then user; a name
  already listed is dropped); `agents` is `discoverAgents` with the bundled folder; `files` is `listTrackedFiles`
  (`git ls-files -z --cached`, sorted, capped at `COMPLETION_FILES_MAX`). A folder outside git gives `[]` files, never a throw.
- **Token grammar** (`reply-tokens.ts`): `/name` only as the first word; `@name` only at the start or after whitespace.
  An agent is inserted as `@agent-<name>` (the form Claude Code's own @ typeahead uses) and is colour-marked only when
  `<name>` is listed as an agent. Any other `@x` is a file, never checked on disk. A quoted `@"..."` is always a file.
- **Dropped files** become a file token relative to the manager's own root (`dropToken`), absolute outside it. The path
  comes from `shell.pathForFile` in the preload (see [`electron-shell-invariants`](../electron-shell-invariants/SKILL.md)).
- **Draft** (`utils/reply-box.ts`): one unsent reply per manager key in module memory. It survives the page remounting
  per key, is lost on app restart, is never written to disk, and a blank draft is forgotten. A send clears it.

## The approval and permission menu (`269`)

A blocked manager's menu gets buttons on the manager page. `core/manager-menu.ts` recognises the menu; `core/manager-page.ts` (`answerManagerMenu`) presses the keys. Page load and button press share one rule, `menuForStatus`.

| Menu | Status | Pending call | Buttons |
| --- | --- | --- | --- |
| approval | blocked, idle or done | one `AskUserQuestion` with the approval-escalation marker, pending | Approve, Reject: the digit of each option as asked |
| permission | blocked only | one other tool call | Allow once (the `Yes` digit), Deny (`esc`, never a digit) |

**Approval block.** The approval is judged on the block that ends the screen (`approvalMenuBlock`); text above it is ignored. Nothing inside that block is loosened: the rules below still apply to it.

**Needs the person.** While an approval is recognised under `idle` or `done`, the page and the badge say the manager needs the person (`ManagerPage.needsPerson`, `ManagerAvatar.approvalPending`) and the reply box is disabled. The badge source is the pending marked question in the transcript.

**Recogniser rules** (`recogniseMenu`, `looksForMenu`, fail closed):

- Digits come from the pending question's own options: an exact label match, then `Type something else`. A screen menu that differs in any label or order is refused.
- Exactly one cursor and one `1.` run in the closing block. A `>` in a description is never a cursor.
- Exactly one pending tool call in the transcript. None, or two, is refused.
- A permission prompt is recognised only under `blocked`. With a recorded footer on the screen (`450`), its closing block alone is judged, with no fallback; with none, the whole screen (`269`).

**Permission prompts (`450`).** Recorded on Claude Code 2.1.358 and herdr 0.9.5 (five prompts, all `blocked`): the closing block alone is judged when a recorded footer is on the screen. Not recorded: a named herdr session, MCP tools, two waiting calls. Details: `workers-and-landing`'s manager-page sub-concept.

**Versions, kept apart.** The layout was seen on the recording's versions: Claude Code 2.1.358, herdr 0.9.5. The keys were last checked on Claude Code 2.1.352 and herdr 0.9.5. No claim is made for newer versions.

**Send.** `answerManagerMenu` re-reads the screen just before it sends, after the transcript, and finds the pane again from an uncached list (same pane and session, `459`). With several waiting calls it compares only the closing block. It presses nothing when the screen changed (`sameScreen`), the status no longer allows that menu, or the menu is no longer recognised. The keys come from the fresh screen, never from the card. The app writes no approval record: the pick is a real menu pick, and the human-review-gate hook records it.

**Review file** (`latestReviewFile`, `managers:openReview`). The task's worktree is searched first, then the main checkout; the highest round that passes the safety check wins. The file is read through a checked no-follow descriptor (`withSafeReviewFd`) and copied into a fresh `0700` folder under userData `review-copies`. Only that copy goes to `shell.openPath`; the worker's path is never opened by the OS.

**Leftovers.** Review copies are never pruned: each open leaves one folder under `review-copies`.

## The renderer rail

- `ManagersProvider` subscribes to `onChanged` **before** seeding from `snapshot()`. A push that lands first is
  newer, so the seed does not overwrite it.
- Calls go through `callMain()` (see [`electron-shell-invariants`](../electron-shell-invariants/SKILL.md)).
- **Avatar:** initials on the fixed colour; tooltip with epic and project; state dot; the big needs-you
  badge or the small unread dot; the re-run set-manager hint. Click calls `markSeen` and navigates to the
  manager page, `/manager/$key` (see below).
- **herdr absent** (`herdr: "unavailable"`): one "herdr isn't running" state replaces the avatars. The Not
  running group still shows, because it needs no herdr.
- **Copy start command:** calls `copyStartLine`; the toasts come from `startLineToasts`. The app copies only.

## Things that bite

- **Adding a herdr call** means adding it to `HerdrPort` and `herdrOver`, with an explicit pane id and
  the same tolerant parse. Do not call `herdr` from anywhere else in the app; `herdr-events.ts` is the one exception (`herdr status server` and the socket).
- **Changing the subscription** means editing `herdrEventsOver` or `parseHerdrEvent` in `herdr-events.ts`.
- **Plugin graph.** Nothing in the plugin-entries import graph may import `herdr-events.ts`: `herdr-client.ts` is bundled into `maestro-epic.cjs`, and a change to a bundled file needs a plugin version bump. `herdr-events.ts` imports `isHerdrPaneId` from `herdr-client.ts` (one way only) and keeps its own `herdrNames` and PATH lookup, so a change to how herdr is found must be made in both files. Only `pane.agent_status_changed` is subscribed; a herdr upgrade re-checks `HERDR_EVENTS_BUILT_AGAINST`.
- **Refresh must start at once.** `refreshPanes` drops the transcripts and calls `refreshManagers` in one synchronous step, after any in-flight refresh has ended. Pass `refreshManagers` directly; a wrapper that awaits first lets a read in between put an older transcript back.
- **Adding a field to the snapshot** means changing the `ManagersSnapshot` type in `contracts.ts`; the push and the seed share it.
- **Building the start command again** in the rail, the poll or a test fixture is the failure this design
  forbids. Call `startLine` or `openManagerPlan`.
- **Session keys** are built by `sessionManagerKey` only and read by `sessionIdOfSlug`; a key is never assembled by hand. **Reordering `MANAGER_PALETTE`** or changing the hash recolours every manager. The fixed-key colour test in `managers.test.ts` pins it.
- **Changing the question rule** means editing `openQuestionIndex` only: the badge and the pinned question both read it.
- **Changing the option grammar** means editing `parseMarkedQuestion` in `managers.ts`; the pick list and `displayText` both read it. Known limits: an indented invitation line right after the last option is joined into that option; options written on the marker's own line are kept in `displayText` and also listed, so they show twice.
- **Writing a file token as `@agent-…`** for a file named `agent-x` is read as an agent when `x` is a listed agent. Quote it (`@"agent-x"`) to force a file.

- **Changing the menu rules** means editing `menuOptions`, `recogniseMenu`, `looksForMenu` or `menuForStatus` in `manager-menu.ts`; the send path and the card both read them.
- **Changing the follow, label or key rules** means editing `utils/manager-page-view.ts` (and `PENDING_REPLY_LABEL` in `manager-page.ts`); the route and both components read them.
- **Changing the reply or pick rule** means editing `replyRefusal` or `pickRefusal` in `manager-page.ts`; the page's `canReply` and `canPickOption` and the send read them. **Changing the waiting row** means editing `unmatchedPendingReplies` or `pendingReplyLabel` only.

## Sidebar, blocked badge and notifications (`448`)

- **Rectangles.** Each avatar is a rounded rectangle, 180 px wide sidebar, no collapse control: name (cut with an
  ellipsis; full name in the tooltip) and state in words under it. A lone-task manager shows `#<n>` before its name;
  a generated name (`maestro-mgr-<id8>`) is replaced by the task's title. With no task the generated name stays.
- **Other sessions colour.** Core computes `color` from the session id with the managers' colour function
  (`MANAGER_PALETTE`) and sends it; the renderer never copies the palette. Stable across restarts.
- **Tooltips** are drawn outside the scrolling area, inside the window, on hover and keyboard focus. Text is readable on
  every palette colour (`readableTextOn`).
- **Blocked badge.** A distinct count badge on a manager's rectangle, with no page open. Source: its workers with no
  `finished_at` (`ongoingWorkers`) whose recorded pane passes `checkWorkerLivePane` (no session needed). A worker
  does not count when its pane is the manager's own, is shared with another unfinished worker, or is in another checkout.
  State is herdr's status of that pane from the poll's pane list; it updates at the next poll (up to the 15 s backstop).
  **Known limit:** an approval menu open in a worker may read as `idle` in herdr and then does not count.
- **Notifications** (main process, `notifications.ts`):
  - Baseline: the first snapshot with herdr `ok`; nothing already present notifies. `unavailable` snapshots are ignored;
    a manager or worker missing from a snapshot keeps its last state.
  - Question or approval: once per id (the question's message id, the approval's tool call id), per session. Never again
    for an id already notified or in the baseline.
  - `blocked` (manager or worker) notifies on a change into blocked; it re-arms when herdr reports another status.
  - **Dropped, not queued:** an event while an app window has the focus, or with notifications off, is not shown later
    (the red badge still shows it).
  - A manager already blocked when first seen after the baseline notifies.
  - Text names the manager, project and reason, never message text. Sound off shows it silently.
  - A click opens that manager's page, and a window opens when none is.
  - A refusal by macOS (`failed` event) is logged, not retried.
- **Settings.** Two switches in the sidebar (notifications, sound), both on by default, stored in
  `notification-settings.json` under userData. Missing or unreadable reads as both on.
- **Tests.** `test/core/manager-blocked-workers-448.test.ts`, `manager-notifications-448.test.ts`,
  `manager-rail-names-448.test.ts`, `test/main/notifications-448.ipc.test.ts`, `test/renderer/managers-rail-448.test.ts`.
  `test/renderer/managers-rail-448-dom.test.ts` is opt-in (`// @vitest-environment jsdom`, jsdom is an exact devDependency
  of `apps/maestro`; the default environment stays node). jsdom has no layout: it checks the tooltip is not inside the
  clipped sidebar and its position against the trigger's stubbed rect. Real pixels are a hand check.

## Tests

- `test/core/herdr-events-363.test.ts`, `herdr-events-363-gaps.test.ts`: `parseHerdrEvent`, `parseSocketPath`, and `herdrEventsOver` over a fake socket (handshake, timeout, framing, pane-set replacement, unavailable answers).
- `test/core/managers-live-updates-363.test.ts`, `managers-live-updates-363-gaps.test.ts`: the debounce, the unrelated-pane filter, the 15 s poll, reconnect backoff, the going-live refresh and `refreshPanes`, with a fake event source and fake timers.
- `test/core/herdr-client.test.ts`: `parsePaneList` tolerance, explicit pane ids (no focused or current pane), refused session ids, and the argv each `herdrOver` call sends.
- `test/core/managers.test.ts`: listing across projects, subfolder and linked-worktree cwds, the id join and the title fallback with `rerunSetManager`, initials and colour, and the marked-question option parser (`362`). Runs over tmp dirs and a fake herdr port; no live herdr.
- `test/renderer/managers-rail-267.test.ts`: `readableTextOn`, `avatarTooltipLines` and `startLineToasts`.
- `test/renderer/manager-page-268.test.ts`: the page's helpers `toolActivitySummary`, `replyOutcome`, `canSendReply`, `replyHint`, `pickHint`, `pickOutcome`, `canPickOption`, `unmatchedPendingReplies` and `pendingReplyLabel`.
- `test/renderer/manager-page-434.test.ts`: `conversationEntryText`, `isPinnedQuestionEntry`, `pinnedQuestionTextAboveBox`, and `QUESTION_INFO_CLASSES` and the selected-option class (the selected class differs from the section background).
- `test/core/manager-permission-450.test.ts`: the permission prompt block (`450`): the recorded prompts, the text above, the wrapped options, the no-button cases and the page's key press; fixtures in `test/core/manager-permission-screens-450.ts`.
- `test/core/manager-menu-269.test.ts`: the recogniser, the keys, the review-file lookup and the checked copy.
- `test/core/manager-page-269.test.ts`: the answer refusals and `openManagerReview`.
- `test/renderer/manager-menu-269.test.ts`: the menu card's helpers in `utils/manager-page.ts`.
- `test/core/manager-approval-445.test.ts`, `test/renderer/manager-approval-445.test.ts`: the approval menu under `idle` or `done`, the closing block, the needs-the-person state (`445`); fixtures in `test/core/manager-screens-445.ts`.
- `test/core/manager-page-449.test.ts`, `test/renderer/row-times-449.test.ts`: the row times and the collapsed screen (`449`).
- `test/renderer/manager-page-view-440.test.ts`: the chat view helpers in `utils/manager-page-view.ts` (`440`).
- `test/renderer/manager-pick-455.test.ts`: the sending row, `visiblePendingRows` (the text shows once), `confirmedPick`, and the question's message while its list is hidden (`455`).
- `test/renderer/manager-page-455-dom.test.ts`: the pick hides the list at once (click, double click, click then Enter), the hidden state through reloads and a worker's tab, the slow send, refusal, failed call and new question during a send (`455`; jsdom, the DOM check of the page).
- `test/core/managers-435.test.ts`, `test/renderer/managers-rail-435.test.ts`: the non-epic manager rules (`435`).
- `test/core/live-sessions-443.test.ts`, `test/core/session-end-443.test.ts`, `test/renderer/chat-log-view-and-other-sessions.test.ts`, `test/renderer/session-log-tail.test.ts`: the Other sessions list, the log folder resolution, the ended marker and the Chat / Log switch (`443`).

## Replies to workers and other sessions (`454`)

- **Channel.** `sessions:reply(ref, text)` and `sessions:completions(ref)` take `{kind: "worker", key, worker}` or `{kind: "other", id}`, never a pane id or path (`main/session-logs.ts`).
- **One checked send** (`checkedSend`, `core/checked-send.ts`), shared with the manager's reply: target found again, state (idle, done or working; a missing or unknown status refuses), screen clearly shows no menu, a fresh lookup that must name the same pane and session, state again, send. Every lookup reads herdr's pane list uncached, never `latestPanes`.
- **Worker.** Ongoing and passing `checkWorkerLivePane`; a host pane needs a session id, a Docker pane carrying one is refused. A Docker worker gets `herdr pane run` with the text folded to one line, only after both lookups' `pane process-info` show a `docker` program in front whose container is exactly `containerNameFor(worker)`; anything else, or an unreadable answer, refuses. The process info is never logged, shown or returned. The answer read is herdr 0.9.5's `result.process_info.foreground_processes`, whose first entry is the front program (`docker`, then the launcher's `node`); any other shape refuses. The text goes as one argv word with no `--`: herdr takes a dash-leading text as text.
- **Other session.** Its id must be in the list computed from the same fresh pane list, with a live pane carrying that session id. No pane: the reply box is disabled with the reason (`otherReplyPane`); a Docker worker whose manager is closed reads "its herdr pane can't be matched to this session".
- **Text.** Sent verbatim (host and other sessions). Text opening with `[manager message]` (any case, leading spaces) is refused. The app writes no approval record; picks and approval buttons stay on the manager page; a permission prompt is answered by the card (`459`).
- **Waiting rows** (`core/reply-pending.ts`, the same rule on the manager page): a sent text waits until the transcript holds it, absorbed rows included (the other-sessions chat reads them through the unclear chain reader). A custom command or skill waits for its recorded `<command-name>`/`<command-args>` form; other `/` text gets no waiting row. Renderer: `pendingFor` and `unmatchedPendingReplies` (`utils/manager-page.ts`); the manager matches plain text against `user` rows only, a worker or other session against `user`, `input` and `unattributed` rows (`SESSION_TEXT_ROW_KINDS`); a command against any of those. The custom names are the box's completions' `slash` names, so while they load or after they failed every `/` text gets no row. `reply-pending.ts` is renderer-safe (`RENDERER_SAFE`, `tsconfig.web.json`).
- **Completions** use the session's own checkout: a host worker's live pane's git root, else its task worktree, else the main checkout; an other session's worktree, else its project.

## Permission prompt card (`459`)

- **Where.** A blocked worker's tab and a blocked other session's page show one card above the reply box (`SessionPromptCard`, `components/prompt-card.tsx`). Its source is `sessionPromptView` (`manager-menu.ts`), from one screen read; `prompt` is null unless herdr says the reply pane is `blocked`, so the card never says a prompt is open from the status alone.
- **Cases.** `recognised`: the text and Allow once / Deny. `unrecognised`: the closing block's text (or the last 30 lines) and "answer it in herdr". `unreadable`: a line saying the screen could not be read. Never an always-allow option, never approve or reject.
- **Answer.** `sessions:answer` takes a typed ref and `allow` or `deny`, never a pane id (`answerSessionPrompt`, `core/session-prompt.ts`). Order, the several-calls rule and the Docker gate: `workers-and-landing`'s manager-page sub-concept, "Permission prompt on a worker's tab and an other session's page (`459`)".
- **Known limits.**
  - A closing rule the reader does not know (for example a session name with a space) gives the text only.
  - A short window remains between the last screen read and the key press. The project does not close it.
  - A Docker worker under Other sessions gets no card: its pane carries no session id, so it cannot be matched to the session (read only since 454, manager m026). Its card is on its manager's worker tab.
  - The transcript is never proof: it can decide whether the content match runs, but no button appears unless the screen alone ends with a recorded permission prompt.
  - The Docker buttons rest on the q013 host check: herdr 0.9.5, `docker exec`, status relay off. The `blocked` status of a real Docker worker's pane was not proven there (the status was `unknown`), so the card still requires `blocked`.
  - After a click the card stays locked until a read shows a changed screen (manager m026).
