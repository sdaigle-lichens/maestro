# Permission prompt screens, recorded for 450

Five real permission prompts of one Claude Code session in herdr, recorded 2026-12-30 (Claude Code 2.1.358, herdr 0.9.5,
permission mode `default`) with `herdr agent read`, one reading a second. The session ran in a scratch folder, not as an
epic manager. Only each prompt's closing block is kept, exactly as herdr returned it (widths, numbering, cursor, labels);
the conversation above is left out, except the numbered list of prompt 5.

## Findings

- Status: `blocked` in every reading with a prompt open. No other status was seen with a prompt
  (48 readings). Two readings said `blocked` just after a prompt closed: the status alone does not prove a prompt.
- The current rule (`menuForStatus`, main at 2bf07624), replayed on these screens with the one waiting call, recognises all
  five: allow `1`, deny `esc`.
- List above: prompt 5 is recognised only because the list's first line starts with the message mark (`⏺ 1. Apple`), which
  is not read as a numbered line. With the list moved under an intro line (`  1. Apple`; an EDITED copy, not recorded) the
  rule returns null: no buttons.
- Subagent: the web fetch ran in a subagent. The main session's waiting call is `Agent`, the block's title is
  `Fetch · from the web-fetch agent`. A rule that wants the block's tool to equal the waiting call removes these buttons.
- Option lists differ by kind and hold variable text (`curl *`, `example.com`). Plain Yes is always `1.` and exactly `Yes`.
  The No option is last: `No`, or `No, and tell Claude what to do differently`.
- The footer differs by kind, and by cursor position (prompt 5, second reading).
- The block opens with a plain rule; the footer is the last line. No session-name rule after it (this session had no name).
- Not recorded: an MCP tool, a direct WebFetch, a named session, a narrow pane. Two calls waiting: see `459` below.
- The app itself was not watched, and no key was sent by it.

## Known flaw of the recorder

It listed the Edit call as waiting after it was answered. Its reader forgets an answer when the call's line comes again later.
`pendingToolUses` collects all answers first, so by reading the code it is not affected; not checked on the transcript.

## 1. Bash (`blocked` about 16 s; waiting call `Bash`)

```text
───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 Bash command
 Fetch HTTP response headers from example.com

╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 curl -sI https://example.com
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌

 Do you want to proceed?
 ❯ 1. Yes
   2. Yes, and don’t ask again for: curl *
   3. Yes, and switch to auto mode · auto mode handles these prompts for you
   4. No

 tab to amend · ctrl+x r to report unwanted prompt · esc to cancel
```

## 2. Write (`blocked` about 8 s; waiting call `Write`)

```text
───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 Create file
 notes.txt

╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
  1 hello
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌

 Do you want to create notes.txt?
 ❯ 1. Yes
   2. Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session (shift+tab)
   3. No

 tab to amend · ctrl+x r to report unwanted prompt · esc to cancel
```

## 3. Edit (`blocked` about 8 s; waiting call `Edit`)

```text
───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 Edit file
 notes.txt

╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 1 -hello
 1 +goodbye
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌

 Do you want to make this edit to notes.txt?
 ❯ 1. Yes
   2. Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session (shift+tab)
   3. No

 tab to amend · ctrl+x r to report unwanted prompt · esc to cancel
```

## 4. WebFetch in a subagent (`blocked` about 10 s; waiting call `Agent`)

```text
───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 Fetch · from the web-fetch agent                                                                                                   ctrl+x r to report unwanted prompt
 Claude wants to fetch content from example.com

╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 url: https://example.com/
 │ prompt: What is the page's <title> text, and what is the main heading (h1) text? Report both exactly as they appear. If the <title> element is not present or not
 │ visible, say so and report the main heading instead.
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌

 Do you want to allow Claude to fetch this content?
 ❯ 1. Yes
   2. Yes, and don't ask again for example.com
   3. No, and tell Claude what to do differently

 enter to confirm · esc to cancel
```

## 5. Bash with a numbered list above (`blocked` about 8 s; waiting call `Bash`)

The lines above the block:

```text
⏺ 1. Apple
  2. Mango
  3. Blueberry

⏺ Bash(curl -sI https://example.org)
  ⎿  Waiting…
```

The block, first reading:

```text
───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 Bash command
 Fetch HTTP response headers from example.org

╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 curl -sI https://example.org
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌

 Do you want to proceed?
 ❯ 1. Yes
   2. Yes, and don’t ask again for: curl *
   3. Yes, and switch to auto mode · auto mode handles these prompts for you
   4. No

 tab to amend · ctrl+x r to report unwanted prompt · esc to cancel
```

The block after the cursor moved to option 3:

```text
───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 Bash command
 Fetch HTTP response headers from example.org

╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 curl -sI https://example.org
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌

 Do you want to proceed?
   1. Yes
   2. Yes, and don’t ask again for: curl *
 ❯ 3. Yes, and switch to auto mode · auto mode handles these prompts for you
   4. No

 ctrl+x r to report unwanted prompt · esc to cancel
```

## Two Bash calls waiting at once (`459`)

From a screen the user pasted (not a herdr read), redacted: paths, commands and the session name replaced. Claude Code
2.1.358, `blocked`. Two `Bash` calls wait in the transcript; only the second's prompt is open.

```
⏺ Bash(node scripts/check.mjs --all …)
  ⎿  Waiting…

⏺ Bash(git -C /work/repo status --short)
  ⎿  Waiting…

────────────────────────────────────────────────────────────
 Bash command
 Check the repository from outside the worktree

╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 │ git -C /work/repo log --oneline --decorate --graph --all --max-count=20 --
 │   apps/maestro/src
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 │ Hook PreToolUse:Bash requires confirmation for this command:
 │ the command reaches outside the worktree

 Do you want to proceed?
 ❯ 1. Yes
   2. No

 tab to amend · ctrl+x r to report unwanted prompt · esc to cancel
──── task-459-session ─
```

- The tool calls above the block show a cut command (`…`); the block shows the whole command, wrapped with a hanging
  indent inside `│` bars between two dashed rules. The hook's reason sits in a second barred part after them.
- The block does not say which waiting call it belongs to: `severalCallsPermission` matches its command, with bars and
  all whitespace removed, against each waiting Bash call's `input.command`, and needs exactly one equal.
- Closes with a named session's rule (`──── <name> ─`), the shape `445` assumed.
- Not recorded: two calls of other tools, a subagent's prompt among several calls, a narrow pane.

## Docker pane send-keys host check (`459`, q013): PASSED

Run by the user on the host, 2026-12-31T15:52Z: herdr 0.9.5, Claude Code 2.1.358 in the container.

- Syntax: `herdr pane send-keys PANE_ID KEY...`; `1` and `esc` accepted (`esc` is canonical, `escape` also accepted).
  Matches `paneSendKeys`'s argv (`pane send-keys <pane> <keys...>`).
- `1` on an open Bash prompt: exit 0, no output, prompt closed, the command ran.
- `esc` on a second Bash prompt: exit 0, no output, prompt closed, the command did not run, input line empty after.
- Closing footer seen: `tab to amend · ctrl+x r to report unwanted prompt · esc to cancel`. Option 2 read
  `Yes, and always allow access to PATH from this project`: never offered (only the exact `Yes` digit and `esc`).
- Setup differences: a throwaway Claude started with `docker exec -it` in the container (a real worker's pane runs
  `docker run -it`), permission mode `default`, its own HOME, the state-file variable unset, so no status relay.
- Not proven: herdr's status was `unknown` at both prompts (relay off). That a real worker's pane says `blocked` rests on
  reading `worker-herdr-relay.ts` (Notification `permission_prompt` gives `blocked`). The app keeps requiring `blocked`.
- Result: `DOCKER_PANE_KEYS_CHECKED = true`. The Docker Allow once / Deny hand check stays in the done report.
