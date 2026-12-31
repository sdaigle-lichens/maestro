# The app's manager page

Code side of the desktop app's manager page and its worker tabs. Not part of the worker or landing flow.
Display, resolution order and accepted limits: `managers-rail` (in `apps/maestro/.claude/skills`).

| File | What it holds |
| --- | --- |
| `manager-page.ts` | `resolveManagerTarget`, `loadManagerPage`, `replyToManager`, `pickManagerOption`, `focusManager`, `answerManagerMenu` (presses a button's keys), `openManagerReview` (injected `ReviewOpener`). Herdr is injected as `HerdrPort`. |
| `manager-menu.ts` | The pure half of the menu buttons (`recogniseMenu`, `looksForMenu`, `menuForStatus`, `keysFor`, `pageMenu`, `sameScreen`), `screenMenuCheck`, and the review-file readers (`latestReviewFile`, `isSafeReviewFile`, `copyReviewFile`, 4 MB cap). |
| `session-prompt.ts` | `459`: `answerSessionPrompt`, the one press of a blocked worker's or other session's card (`sessions:answer`, by typed ref). Guarded (`guard-design`). |
| `manager-question-memory.ts` | `createQuestionMemory`: the open question, kept across reads. |
| `manager-absorbed.ts` | The messages the manager read mid-turn, as rows. |
| `manager-completions.ts` | The reply box's completion lists for the manager's own project: skills, project and user `.claude/commands`, agents, tracked files up to `COMPLETION_FILES_MAX`. Read-only, never throws. |
| `worker-conversation.ts` | The worker tabs' conversations. Guarded (`guard-design`). |
| `core/manager-blocked-workers.ts` | `448`: `liveWorkersOf`, the blocked-worker count per manager (ongoing workers that pass `checkWorkerLivePane`, with herdr's state). Kept out of `managers.ts` (import cycle). |
| `core/manager-notifications.ts` | `448`: the notification decision (`createNotificationDecider`), `notificationText`, `managerLabel`, and the two choices' file (`readNotificationSettings`, `writeNotificationSettings`). Pure. |
| `main/notifications.ts` | `448`: shows Electron notifications, the click (`openManagerPage`, `takePendingOpen`), logs the OS refusal (`failed`), the settings IPC bodies. |

## Keys and typed text

- **`resolveManagerTarget` is the one resolver of a page key (`435`)**, for the page, the completions and the worker
  tabs. A key names an existing epic, or a non-epic manager's session (`<main checkout root>#session:<session id>`)
  that is live as a manager or still recorded by an epic or a lone-task scope; anything else is refused. Keep it
  strict: the target decides which pane gets typed text and approval keys. Every action finds the pane again from a
  fresh pane list (`lookUp`, `livePaneOf`), never from a kept pane id. `loadManagerCompletions` needs `herdr` in its
  options to resolve a live manager with no task.
- **When text is typed (`414`, `436`).** A reply while the manager waits or works (`replyRefusal`); a pick of the
  pinned question's option only while it waits (`pickRefusal`) and herdr names the status `idle` or `done`
  (`WAITING_STATUSES`; else `status-unknown`), with no `AskUserQuestion` pending in the transcript (`menu`). Blocked
  or not live refuses both. Both need a screen that clearly shows no menu (`screenMenuCheck` = `no-menu`): `menu`,
  `cannot-tell` and a failed read refuse. The pane is looked up once more just before typing; another pane or
  session, or for a pick another open question, is `changed`. A menu can still open after that lookup. Typed text is
  never an approval.
- **The open question comes from a memory, not from one read (`436`).** After a channel event the SDK returns an older
  transcript view for a few seconds. One `createQuestionMemory` instance in main, for the badge, the page and the
  pick, keeps a question open until newer evidence closes it. It never weakens a pick: the fresh read must still
  contain the question.
- **Absorbed messages are display only (`441`).** They become `user` rows for `conversationEntries`, never evidence of
  an answer or an approval: the question, reply, pick, menu and approval rules read only the SDK reader's `messages`.
  Authorship (`humanQueuedPrompt`) is judged by the entry's structure, never its text, and fails closed. An
  unreadable transcript adds no rows.

## Menu buttons and the review file

- **The page never writes an approval record.** Approve/Reject and Allow/Deny press real menu keys in the
  manager's pane; the human-review-gate hook signs the record from that pick, as when the user picks in herdr.
- **`recogniseMenu` fails closed**: an approval is looked for under `blocked`, `idle` or `done` with one pending marked `AskUserQuestion`; a permission prompt under `blocked` only (with several waiting calls, `459`, below): with a recorded footer on the screen, its closing block alone (`450`, below), else the whole screen (`269`). The approval is judged on the block that ends the screen; text above it is ignored. Exactly one `1.` run with one cursor (`❯`/`›`, never `>`), and an approval's digits come from the marked question's own options, in order, plus `Type something else`. The keys come from that re-read. `answerManagerMenu` re-reads the screen and refuses (`changed`) when it differs from what the page showed.
- **Page load and button press share one rule** (`menuForStatus`).
- **While an approval is recognised under `idle` or `done`**, the page says the manager needs the person and the reply box is disabled. The badge source is the pending marked question in the transcript.
- **Collapsed screen (`449`).** Only an approval menu starts the raw screen collapsed (`screenStartsCollapsed`); a permission prompt and a page with no buttons show it open.
- **Permission prompt block (`450`).** When a recorded footer (`PERMISSION_PROMPT_FOOTERS`, `permissionPromptBlock`) is on the screen, the screen must END with the prompt block: from its opening plain rule to the footer, which is the last line. After the footer only blank lines and at most one closing rule with a session name. Text above the block (a numbered question, a quoted prompt) is ignored, with no fallback. Buttons need one `1.` run from 1 with no gap or repeat, one cursor, exactly one plain `Yes` and exactly one option starting `No`; other options are never pressed. A wrapped line joins its option's label, so a wrapped one-time `Yes` gives no buttons, and a wrap indented less than the option's label column gives none. A numbered line in the block's content, a footer inside the block, or other text after the footer gives none. A quoted recorded footer above a prompt whose own footer is not recorded gives no buttons. With no recorded footer on the screen, the `269` whole-screen rule applies.
- **Recorded prompts (`450`).** Claude Code 2.1.358, herdr 0.9.5, permission mode `default`; five prompts in `.claude/maestro-tasks/notes/permission-prompt-screen.md`: Bash, Write, Edit, a subagent's WebFetch (waiting call `Agent`, title `Fetch · from the web-fetch agent`, buttons kept), Bash under a numbered list with the cursor on 1 and on 3. All `blocked`. Recorded footers: `tab to amend · ctrl+x r to report unwanted prompt · esc to cancel`, `ctrl+x r to report unwanted prompt · esc to cancel`, `enter to confirm · esc to cancel`.
- **Not recorded (`450`).** A permission prompt in a named herdr session (the closing session-name rule is by analogy with `445`); the wrap indent of a narrow pane (a hanging indent at the label column is assumed); an MCP tool's prompt; any prompt screen from a herdr or Claude Code version other than those above. Tests: `test/core/manager-permission-450.test.ts`, fixtures `test/core/manager-permission-screens-450.ts`.
- **Two records, kept apart.** The layout was seen on the recording's versions (Claude Code 2.1.358, herdr 0.9.5). The menu keys (a single digit picks a numbered option with no Enter; `esc` denies a permission prompt) were last checked on Claude Code 2.1.352 and herdr 0.9.5. A Claude Code release that changes either breaks the buttons silently; re-check them there. No claim is made for newer versions.
- **An approval question's option labels must start `Approve` and `Reject`** (exactly one each), or the page
  shows no buttons.
- **The app never hands the OS a worker-writable path.** "Open review file" re-derives the file from the key and
  the transcript (never a renderer path), checks it through one descriptor (`withSafeReviewFd`: single-link
  regular file, `O_NOFOLLOW`, real parent folders, same inode), copies it into a fresh `0700` folder under the
  app's userData, and opens the copy. Rules: `guard-design` row 8.

## Sidebar badge and notifications (`448`)

- The blocked-worker count is computed by `liveWorkersOf` in `manager-blocked-workers.ts`, never in `manager-page.ts`
  (it imports `worker-conversation.ts`, which imports `managers.ts`). It calls the guarded `checkWorkerLivePane` and
  `ongoingWorkers` read-only; do not edit the guarded module for it.
- **Known limit:** an approval menu open in a worker may read as `idle` in herdr, so that worker is not counted as blocked
  (the same limit as the manager's menu, `445`).
- The notification rules, the two switches and the click are in `managers-rail` ("Sidebar, blocked badge and notifications").
  A click opens the manager's page through `notifications:openManager`, or `takePendingOpen` on a window opened by the click.

## Chat row times (`449`)

- Each row's `at` is the transcript's recorded time (the SDK reader's `timestamp`); a row with none shows no time. A tools row takes its first call's time.
- `rowTime` formats it: the time for today, else the date and time, the full date on hover (`RowTimeStamp`).

## Worker tabs (`442`)

One tab per unfinished worker, with a reply box (`454`: `session-reply.ts` through the shared `checked-send.ts`; rules in `managers-rail`, "Replies to workers and other sessions"). No pick or approval reaches a worker; a blocked worker's permission prompt gets Allow once and Deny (`459`, below). Tab display, update delays and labels: `managers-rail`, "Worker tabs".

- A manager key plus a worker name resolves to a `WorkerTarget`, never a `ManagerTarget`: no reply, pick, menu or
  approval function may take one.
- A host worker's conversation comes only from its recorded, live pane's session after the relay's pane checks. A pane
  that is the manager's own is refused.
- A Docker worker's comes from its kept transcript folder, which is untrusted input (`readKeptTranscript`): no link
  followed, a size cap, malformed lines skipped.
- **A row whose author is not proven is never shown as the user's.** A `[manager message]` line shows as the
  manager's; a message read mid-turn (`absorbedRows`) with no proven author (`unclearQueuedPrompt`) as unattributed;
  the launcher's opening prompt as "Launch prompt".

## Permission prompt on a worker's tab and an other session's page (`459`)

- **Card.** A blocked worker's tab and a blocked other session's page show one prompt card (`conversation.prompt`, `sessionPromptView` in `manager-menu.ts`): `recognised` (Allow once and Deny), `unrecognised` (the closing block's text, or the last 30 lines, and "answer it in herdr"), `unreadable` (a line saying so). `prompt` is `null` unless herdr says the reply pane is `blocked`; the card never says a prompt is open from the status alone. Never always-allow, never approve or reject.
- **New pages' rule** (`recogniseSessionPrompt`). Buttons only for a recorded footer whose block ends the screen (`permissionPromptBlock`), never the `269` whole-screen rule; at least one waiting call. A closing question or approval menu (the approval footer, or an `Ask ·` title: `closingBlockIsQuestion`) is refused, and so is a pending `AskUserQuestion` in the transcript.
- **Several waiting calls** (`severalCallsPermission`, every page, the manager's included). Recorded block only, and only a `Bash command` prompt: its whole command between the two dashed rules, bars removed and all whitespace ignored (`bashPromptCommand`), must equal exactly one waiting Bash call's command. Every waiting call must be a Bash call: no buttons when any waiting call is another tool (Write, Edit, WebFetch, an MCP tool, an `Agent`/`Task` subagent, an `AskUserQuestion`), nor for a cut command or prefix, duplicate commands, another tool's prompt, or an unrecorded footer. With one waiting call there is no content match (`450` unchanged).
- **Answer** (`sessions:answer`, `answerSessionPrompt` in `session-prompt.ts`): typed ref, button (`allow`/`deny`), the screen the card showed. Order: target found → transcript read → found again from an uncached pane list (same pane, same session, still `blocked`) → screen read last → closing block compared with the card's (`promptBlockText`; a whole-screen compare would refuse every spinner tick) → recognised again → keys pressed (`agent send-keys`; a Docker worker `pane send-keys`). The keys come from the fresh screen. No approval record is written.
- **Manager's answer** (`answerManagerMenu`) has the same order: transcript before the screen, a fresh uncached lookup (same pane and session), the screen read last. With several calls it compares the closing block only, else the whole screen as before.
- **Remaining window.** A prompt can close or change between the last screen read and the key press. The window is reduced, not closed.
- **Docker gate.** A Docker worker gets buttons only when `DOCKER_PANE_KEYS_CHECKED` is true. It is `true` since the host check of `herdr pane send-keys` passed (2026-12-31, recorded in `.claude/maestro-tasks/notes/permission-prompt-screen.md`); set to `false`, a Docker worker's card is text only and a press is refused (`docker-unchecked`). Not proven: that a real worker's pane is `blocked` at a prompt (the check ran with the status relay off, status `unknown`); the card and the answer still need `blocked`, never `unknown`.
- **Known limit.** An unknown closing rule (a session name with a space, say) leaves the screen not ending in the block: the card shows the text only.
- **Known limit.** A Docker worker under Other sessions gets no card: its pane carries no session id, so it cannot be matched to the session (read only since 454, manager m026). Its card is on its manager's worker tab.
- **Known limit.** The transcript is never proof. It can decide whether the content match runs (several calls), but no button appears unless the screen alone ends with a recorded permission prompt.
- **Lock.** After a press (refused or pressed) the buttons stay locked until a fresh read shows another screen (`sessionPromptLocked`, `utils/session-prompt.ts`). A refused or failed press also shows `LOCKED_ANSWER_IN_HERDR` ("answer this prompt in herdr").
