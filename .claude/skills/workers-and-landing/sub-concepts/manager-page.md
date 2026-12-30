# The app's manager page

Code side of the desktop app's manager page and its worker tabs. Not part of the worker or landing flow.
Display, resolution order and accepted limits: `managers-rail` (in `apps/maestro/.claude/skills`).

| File | What it holds |
| --- | --- |
| `manager-page.ts` | `resolveManagerTarget`, `loadManagerPage`, `replyToManager`, `pickManagerOption`, `focusManager`, `answerManagerMenu` (presses a button's keys), `openManagerReview` (injected `ReviewOpener`). Herdr is injected as `HerdrPort`. |
| `manager-menu.ts` | The pure half of the menu buttons (`recogniseMenu`, `looksForMenu`, `menuForStatus`, `keysFor`, `pageMenu`, `sameScreen`), `screenMenuCheck`, and the review-file readers (`latestReviewFile`, `isSafeReviewFile`, `copyReviewFile`, 4 MB cap). |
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
- **`recogniseMenu` fails closed**: an approval is looked for under `blocked`, `idle` or `done` with one pending marked `AskUserQuestion`; a permission prompt under `blocked` only, on the whole screen. The approval is judged on the block that ends the screen; text above it is ignored. Exactly one `1.` run with one cursor (`❯`/`›`, never `>`), and an approval's digits come from the marked question's own options, in order, plus `Type something else`. The keys come from that re-read. `answerManagerMenu` re-reads the screen and refuses (`changed`) when it differs from what the page showed.
- **Page load and button press share one rule** (`menuForStatus`).
- **While an approval is recognised under `idle` or `done`**, the page says the manager needs the person and the reply box is disabled. The badge source is the pending marked question in the transcript.
- **Collapsed screen (`449`).** Only an approval menu starts the raw screen collapsed (`screenStartsCollapsed`); a permission prompt and a page with no buttons show it open.
- **Permission prompts are a known limit.** They are looked for under `blocked` only, on the whole screen. Lifting that needs a real recording of a permission prompt with herdr's status.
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

One read-only tab per unfinished worker. Tab display, update delays and labels: `managers-rail`, "Worker tabs".

- A manager key plus a worker name resolves to a `WorkerTarget`, never a `ManagerTarget`: no reply, pick, menu or
  approval function may take one.
- A host worker's conversation comes only from its recorded, live pane's session after the relay's pane checks. A pane
  that is the manager's own is refused.
- A Docker worker's comes from its kept transcript folder, which is untrusted input (`readKeptTranscript`): no link
  followed, a size cap, malformed lines skipped.
- **A row whose author is not proven is never shown as the user's.** A `[manager message]` line shows as the
  manager's; a message read mid-turn (`absorbedRows`) with no proven author (`unclearQueuedPrompt`) as unattributed;
  the launcher's opening prompt as "Launch prompt".
