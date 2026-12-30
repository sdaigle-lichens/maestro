# The app's manager page

Code side of the desktop app's manager page (`268`-`270`). Not part of the worker or landing flow. Behaviour:
`managers-rail` (in `apps/maestro/.claude/skills`).

| File | What it holds |
| --- | --- |
| `manager-page.ts` | `loadManagerPage`, `replyToManager`, `pickManagerOption`, `focusManager`, `answerManagerMenu` (presses a button's keys), `openManagerReview` (injected `ReviewOpener`). `resolveManagerKey` is the one key-to-project resolver; the epic must exist. Herdr is injected as `HerdrPort`. |
| `manager-menu.ts` | The pure half of the menu buttons (`recogniseMenu`, `keysFor`, `pageMenu`, `sameScreen`), and the review-file readers (`latestReviewFile`, `isSafeReviewFile`, `copyReviewFile`, 4 MB cap). |
| `manager-completions.ts` | The reply box's completion lists for the manager's own project: skills, project and user `.claude/commands`, agents, tracked files up to `COMPLETION_FILES_MAX`. Read-only, never throws. |

- **A reply is typed into the manager's pane while it waits or works** (`414`, `replyRefusal`); a pick of the pinned
  question's option only while it waits (`pickRefusal`), and only when herdr names that status `idle` or `done`
  (`WAITING_STATUSES`, `436`: a missing or other status is refused as `status-unknown`). A pick is also refused while the
  manager has a menu (`AskUserQuestion`) open in the transcript read (`menu`), and is refused (`changed`) when the open
  question or the pane is no longer the one the page showed. Blocked or not live refuses both. That text is never an approval.
- **The page never writes an approval record.** Approve/Reject and Allow/Deny press real menu keys in the
  manager's pane; the human-review-gate hook signs the record from that pick, as when the user picks in herdr.
- **`recogniseMenu` fails closed**: exactly one pending tool call, exactly one `1.` run with one cursor
  (`❯`/`›`, never `>`), and for an approval the screen must list the marked question's own options in order plus
  `Type something else`. The keys come from that re-read. `answerManagerMenu` re-reads the screen and refuses
  (`changed`) when it differs from what the page showed.
- **The menu keys are a recorded precondition.** A single digit picks a numbered option with no Enter, and `esc`
  denies a permission prompt (Claude Code v2.1.352, herdr 0.9.5). A Claude Code release that changes either
  breaks the buttons silently; re-check them there.
- **An approval question's option labels must start `Approve` and `Reject`** (exactly one each), or the page
  shows no buttons.
- **The app never hands the OS a worker-writable path.** "Open review file" re-derives the file from the key and
  the transcript (never a renderer path), checks it through one descriptor (`withSafeReviewFd`: single-link
  regular file, `O_NOFOLLOW`, real parent folders, same inode), copies it into a fresh `0700` folder under the
  app's userData, and opens the copy. Rules: `guard-design` row 8.
- **Worker tabs are read only (`442`).** `worker-conversation.ts` resolves a manager key plus a worker name to a
  `WorkerTarget`, which no typing function takes. A host worker's conversation comes only from its recorded, live pane's
  session after the relay's pane checks; a Docker worker's from its kept transcript folder, read with no link followed,
  a size cap and malformed lines skipped. A `[manager message]` line shows as the manager's, never the user's.
  Messages read mid-turn come from `441`'s `absorbedRows`; one whose author is not proven (`unclearQueuedPrompt`)
  shows as unattributed, never the user's; the launcher's opening prompt as "Launch prompt" (q006). A pane that is the
  manager's own is refused. Details: `managers-rail`, "Worker tabs".
- **Tabs (`442`).** The header shows the manager's tab, then one tab per unfinished worker (task number, title, state). A finished worker's tab goes; an open one returns the page to the manager's tab with one line. Sources: the epic state or lone-task scopes, and herdr's live panes. Expected update delay: about 5 s for a working worker's new messages (`WORKER_STAMP_POLL_MS`), about 0.3-1 s at a status change. Only the open tab's conversation is read.
