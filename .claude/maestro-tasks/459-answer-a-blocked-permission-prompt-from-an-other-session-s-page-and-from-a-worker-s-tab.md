# Answer a blocked permission prompt from an other session's page and from a worker's tab

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

When a session under "Other sessions" or a worker is blocked on a Claude Code permission prompt, its chat in the app shows that prompt with "Allow once" and "Deny", as the manager's page does. This knowingly changes 454's rule that menu answers are manager only: permission answers now reach workers and other sessions. Approval buttons (approve, reject) and option picks stay on the manager's page.

OBSERVED, 2026-12-31: a regular session was blocked on a Bash prompt while two Bash calls of the same turn were waiting. Its page showed only "blocked". Two causes: these two pages never show a prompt, and the recognition returns nothing unless exactly one call is waiting. The closing part of that screen, to use as a redacted fixture: a plain rule; the title "Bash command"; the call's description; a dashed rule; the command, each line behind a " │ " bar and wrapped at the pane's width with a hanging indent; a dashed rule; a PreToolUse hook's reason behind the same bar, continued on a line of its own; "Do you want to proceed?"; "1. Yes" under the cursor; "2. No"; the footer "tab to amend · ctrl+x r to report unwanted prompt · esc to cancel"; the closing rule that carries the session's name. Both calls showed "Waiting…" above it. The text comes from the user's paste, not from herdr's own output. Whether today's block reader accepts this screen is assumed, unverified: test it first.

Which prompts get buttons on the two new pages. Only a prompt with a recorded footer whose block ends the screen, whatever the number of waiting calls; the older whole-screen rule is never used there. At least one call must be waiting. A question or approval menu is refused from the block that ends the screen itself (its footer or its "Ask ·" title; quoted text higher up does not count), as well as from the transcript.

Several waiting calls (every page, the manager's included). With two or more calls waiting, the same recorded block is required, and only a Bash prompt can get buttons: its whole command must equal the command of exactly one waiting call. Because of the wrapping, the comparison removes the bars and ignores whitespace. Not equal in full (a cut command, a prefix), two waiting commands equal under that rule, another tool, a subagent's prompt, or a question among the waiting calls: no buttons. No marker of a cut command is looked for. With exactly one waiting call no match on its content is asked, as today, so a subagent's prompt keeps its buttons. The manager's page keeps its rule for one waiting call and its approval menu.

Display. While herdr reports the session blocked, its chat shows a card above the reply box with the prompt's text read from the pane's screen. Recognised: with the two buttons. Not recognised: the text without buttons, and a line saying to answer in herdr. Screen unreadable: a line that says so. The status can stay "blocked" after a prompt has closed, so the card never says a prompt is open only because of the status. "Always allow" options are never offered as a button. After a click the card locks until a fresh read. The three pages share one card. Known limit, to state in the skill: a closing rule the reader does not know (for example a session name with a space) gives the text only.

Answer. One new channel takes the typed session reference that the reply channel uses, the button (allow or deny only) and the screen the user saw; the renderer never sends a pane id. An approve or reject, or a screen that ends with a question or approval menu, is refused in the main process, not only hidden. The targets and their checks are those of the 454 reply (other session, host worker, Docker worker with its own container in front), with status blocked required. Order: find the target, read the transcript, find the target again from herdr's uncached pane list (same pane, same session, still blocked), read the screen last, compare it with what the user saw, recognise the prompt again, then press. The manager's own menu answer gets the same order. The comparison covers only the closing prompt block, from its top rule to its footer, on the two new pages and on the manager's page when several calls wait, so lines moving above it do not refuse the press; the manager's page keeps the whole-screen comparison for one waiting call and for its approval menu. A short window between the last read and the key press remains: the project's skills say so.

Docker workers. herdr reads a Docker worker's screen, but its agent commands refuse that pane for text (both tested on the host for 454). For keys, use herdr's `pane send-keys`, which like `pane run` targets the pane itself. That it works there is assumed, unverified, so Docker buttons have a precondition: a recorded host check that it presses one digit and one esc in a Docker worker's pane. The worker building this can't run it and asks for it through its manager. Not run or failed: Docker workers show the text only, and the rest ships. A Docker worker's transcript can be written from its container. The transcript is never proof: it can decide whether the content match runs, but no button appears unless the screen alone ends with a recorded permission prompt.

The app writes no approval record: the key press counts exactly as the same key typed in herdr.

Also update the project's skills, code comments and page strings that say no menu reaches a worker or an other session, the tests that assert it, the reply box's reason for a blocked session, and the guarded-files list for any new module. Record the two-calls screen in the note on recorded prompts. Guarded code: a cold review is due.

## Acceptance criteria

- [ ] A blocked other session and a blocked worker show the prompt's text in their chat, with Allow once and Deny when it is recognised; the button presses the key in that session's pane
- [ ] A redacted fixture of the observed screen, with two Bash calls waiting, gives Allow once and Deny for the right call, on all three pages
- [ ] With several calls waiting there are no buttons when: no command matches in full, the screen shows only a prefix of it, two waiting commands are identical or differ only in spacing, the prompt is another tool's or a subagent's, a question is among the waiting calls, or the footer is not a recorded one; a test covers each
- [ ] On the two new pages a prompt without a recorded footer never gets buttons; tests cover a forged transcript with one waiting call, and a Yes/No question left out of the transcript: no button, and no key sent
- [ ] An unrecognised prompt, one with an unknown closing rule included, shows its text without buttons and says to answer in herdr; an unreadable screen says so
- [ ] No key is pressed, and a reason shows, when: the status is not blocked, the prompt block changed since the user saw it, the pane or session changed between the two lookups, the pane checks of the 454 reply fail, or a Docker worker's own container is not in front; tests use a fake herdr and assert that no key was sent
- [ ] Lines that change above the prompt block do not refuse the press on the two new pages, nor on the manager's page with several calls waiting; a test covers it
- [ ] In the main process, approve and reject are refused for workers and other sessions, and so is a screen that ends with a question or approval menu, whatever the renderer sends
- [ ] The screen read is the last read before the key press, on the manager's page too; a test where the next prompt replaces the first before the press sends nothing
- [ ] No option that allows for longer than once is ever offered or pressed
- [ ] On the manager's page, what gets buttons with one waiting call, and its approval buttons, are unchanged
- [ ] Docker workers get the buttons only if the host check of the key press is recorded in the task's notes as passed; otherwise their tab shows the prompt's text only, and the done report says so
- [ ] No channel accepts a pane id from the renderer
- [ ] No text in the project's skills, comments or pages still says that no menu reaches a worker or an other session, and the skill states the known limits
- [ ] The done report lists the user's hand checks: Allow once and Deny on an other session with two commands waiting, once on a host worker if one runs, and once on a Docker worker if it has the buttons

## Touched surfaces

- apps/maestro/src/core: manager-menu.ts, manager-page.ts, session-reply.ts, checked-send.ts, live-sessions.ts, worker-conversation.ts, herdr-client.ts, contracts.ts, a new shared menu-answer module if needed (owner: this task)
- apps/maestro/src/main: ipc.ts, managers-rail.ts, session-logs.ts; src/preload; src/shared/ipc.ts
- apps/maestro/src/renderer: worker-chat, the session and manager routes, the manager-page utilities, a shared prompt card, dev-stub/session-log.ts
- the tests of all of these, including those of 450 and 454 that assert no menu answer
- apps/maestro/.claude/skills/managers-rail; .claude/skills/workers-and-landing/sub-concepts/manager-page.md; .claude/skills/guard-design/guarded-files.txt; .claude/maestro-tasks/notes/permission-prompt-screen.md
- no plugin version or generated library change expected
- parallel OK with 456 (shared: main/ipc.ts, preload, shared/ipc.ts, where 456 only removes a channel): whichever lands second brings in main

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q013 (2026-12-31T15:53:18.187Z)

Question:

> # 459: does `herdr pane send-keys` answer a Docker worker's permission prompt? (host check)
>
> Task 459 gives a blocked worker's tab Allow once / Deny buttons. A host worker's keys go through `herdr agent send-keys`
> (recorded in 450). A Docker worker's pane runs `docker exec`, so herdr may not see it as an agent; the app would press
> its keys with `herdr pane send-keys <pane> <keys>` instead. That call is unverified, so Docker workers get a text-only
> card: `DOCKER_PANE_KEYS_CHECKED = false` in `apps/maestro/src/core/manager-menu.ts`.
>
> ## Run on the host (herdr 0.9.5 or the version in use)
>
> 1. `herdr pane send-keys --help`: confirm the form `herdr pane send-keys <pane-id> <key>...` and that `esc` and `1`
>    are accepted key names. Note the exact syntax if it differs.
> 2. Start a throwaway Docker worker (a scratch task) and make it ask a harmless permission prompt, e.g. a Bash `echo hi`
>    outside its allow-list. Wait until `herdr pane list` shows its pane `blocked`.
> 3. `herdr pane send-keys <its pane id> 1`, then `echo $?`.
> 4. Make it ask a second harmless prompt; `herdr pane send-keys <its pane id> esc`, then `echo $?`.
>
> ## Pass
>
> - Both calls exit 0 and print no herdr `error` JSON.
> - Step 3: the prompt closes and the command runs, exactly as typing `1` in the pane would.
> - Step 4: the prompt closes as denied, exactly as pressing Esc would.
> - Nothing else is typed into the pane (no stray characters on the input line after).
>
> ## On a pass
>
> Record the herdr and Claude Code versions and the date in `.claude/maestro-tasks/notes/permission-prompt-screen.md`,
> then set `DOCKER_PANE_KEYS_CHECKED` to `true` (and the argv in `herdr-client.ts` `paneSendKeys` if step 1 showed
> another syntax). Until then a Docker worker's card shows the text and "answer it in herdr".

Answer:

> Host check PASSED. Run by the user 2026-12-31T15:52Z, herdr 0.9.5, Claude Code 2.1.358 (container).
> - Syntax: herdr pane send-keys PANE_ID KEY... ; "1" and "esc" accepted (help: esc is canonical, escape also accepted).
> - "1" on an open Bash prompt: exit 0, no output, prompt closed, command ran (its file exists).
> - "esc" on a second Bash prompt: exit 0, no output, prompt closed, command did not run, input line empty after.
> - Closing footer seen: "tab to amend · ctrl+x r to report unwanted prompt · esc to cancel". Option 2 read "Yes, and always allow access to PATH from this project": never offer it.
> Setup differences, record them: a throwaway Claude started with docker exec -it in your container (a real worker's pane runs docker run -it), permission mode default, own HOME, state-file variable unset, so no status relay.
> Not proven: herdr status was "unknown" at both prompts, because the relay was off. That a real worker's pane says "blocked" rests on reading worker-herdr-relay.ts only (Notification permission_prompt gives blocked). Keep requiring blocked; do not loosen it to accept unknown. Keep the Docker Allow once / Deny hand check in the done report.
> Do: record this in permission-prompt-screen.md and the task's notes, set DOCKER_PANE_KEYS_CHECKED to true; keep the tests for the text-only path. This is not an approval of any stop.
