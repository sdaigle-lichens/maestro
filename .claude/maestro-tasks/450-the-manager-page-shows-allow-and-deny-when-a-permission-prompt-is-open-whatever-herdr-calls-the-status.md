# The manager page shows Allow and Deny on a permission prompt with a numbered list above it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Guarded approval code, its tests and its docs. Today a permission prompt's menu is judged over every numbered line on the screen, so a numbered list above the prompt (the manager's own question, for example) hides Allow and Deny. Task 445 fixed the same limit for approval menus.

**Source:** `.claude/maestro-tasks/notes/permission-prompt-screen.md`, five real prompts recorded on Claude Code 2.1.358 and herdr 0.9.5. Never build from another assumed layout. It shows: the status is always `blocked` while a prompt is open, today's rule already recognises all five prompts, and it fails once a list sits under an intro line (shown on an edited copy).

**The change.** When the screen ends with a prompt block of the recorded shape, judge that block only and ignore all text above it. The block runs from its opening plain rule to a recorded footer as the last line; after the footer allow only blank lines and at most one closing rule with a session name in it, as 445 recorded for approval menus (no permission prompt was recorded in a named session: say so in the docs).

- Block found: no fallback. Buttons need options numbered from 1 with no gap or repeat, exactly one cursor, exactly one plain one-time `Yes` and exactly one option starting with No. Other options may be there, with any text, and are never pressed. Anything unclear in the block, a numbered line in the command or file content included, gives no buttons.
- No block of the recorded shape at the end of the screen (an MCP tool, another version): today's whole-screen rule, unchanged.

**What stays as it is.** Only `blocked` shows Allow and Deny. Exactly one waiting tool call is needed. The waiting call's tool is NOT compared with the block's title: a subagent's prompt says `Fetch · from the web-fetch agent` while the waiting call is `Agent`, and must keep its buttons. Allow sends the digit of the one-time Yes, Deny sends Escape. The page and the key press share one rule, and the screen is read again before any key is sent. The sidebar badge, the notification and approval menus do not change.

## Acceptance criteria

- [ ] The five recorded prompts, replayed as tests from the note, give Allow (`1`) and Deny (Escape) under `blocked`, the cursor on another option and the subagent's prompt included.
- [ ] The same prompts give the same buttons with a numbered list above them, both as recorded and under an intro line, and with a quoted prompt in the text above (tests).
- [ ] Allow sends only the key of the plain one-time Yes; no key is sent when the screen changed since the page drew it (tests).
- [ ] No buttons for: a running tool with no prompt, a quoted prompt with no real one below it, two waiting calls, no or two plain Yes, no or two No options, a gap in the numbers, no or two cursors, a numbered line in the block's own content, other text after the footer of a block (tests). A case where today's rule still applies and shows buttons is named in the done report, never loosened.
- [ ] Any other status than `blocked` still shows no Allow or Deny (test).
- [ ] The existing approval menu tests pass unchanged; an existing permission test that changes is named in the done report with the reason.
- [ ] A cold review of the guard change is done from the task text and diff before the tests are written, and its findings are answered.
- [ ] The guard-design and manager-page docs state the new rule, the recorded prompts and versions, and what was not recorded; the old known limit is removed.
- [ ] The done report gives the user's hand check: a real permission prompt in a manager, below a numbered question, allowed and denied from the app.

## Touched surfaces

- apps/maestro/src/core/manager-menu.ts (guarded)
- apps/maestro/test/core/ manager menu and page tests
- .claude/maestro-tasks/notes/permission-prompt-screen.md (read only)
- .claude/skills/guard-design/, .claude/skills/workers-and-landing/sub-concepts/manager-page.md (skill edits: commit and merge stops go to the user)
- plugins/maestro/scripts/lib/ (generated) and plugins/maestro/.claude-plugin/plugin.json, only if the rebuilt libs change; whoever merges bumps the version
- parallel OK with 447 and 452, either merge order, the later one brings in main

## Blocked by

- `448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md`
- `449-every-chat-row-shows-when-it-was-said-and-the-terminal-screen-starts-collapsed-while-approve-and-reject-are-shown.md`
