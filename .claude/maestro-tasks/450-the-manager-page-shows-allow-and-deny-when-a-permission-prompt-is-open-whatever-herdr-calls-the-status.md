# The manager page shows Allow and Deny when a permission prompt is open, whatever herdr calls the status

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Guarded approval code, its tests and its docs. Today a tool permission prompt gets Allow / Deny buttons only when herdr says `blocked`, and its menu is judged over the whole screen, so a numbered list above the prompt hides the buttons. Task 445 fixed the same two limits for approval menus from a real recording.

**Precondition:** `.claude/maestro-tasks/notes/permission-prompt-screen.md` exists and is committed. It holds, redacted, real permission prompts of a manager in herdr: at least a Bash prompt, a file edit, and one web or MCP tool, each with every option visible; the screen, herdr's status second by second while the prompt was open, the pending tool call in the transcript, and the Claude Code and herdr versions. If it is missing, stop and report blocked; never build from an assumed layout.

**Which rule applies.** The kind of prompt comes from the pending call's tool name. Only tool names in the recording are recorded kinds; all MCP tools count as one kind only if the recorded block does not depend on the tool. A recorded kind uses only the new rule and never falls back to the old one. A kind with no recording keeps exactly today's rule, under `blocked` only.

**New rule.** Show the buttons under the statuses the recording proves, judged on the closing block of the screen only, with the text above it ignored. If it shows only `blocked`, the status rule stays and only the screen rule changes. The page's own status check follows the same rule as the core. Fail closed: exactly one pending tool call, the block's layout as recorded, the tool matching the pending call, exactly one plain Yes and one No option, no option that was not seen in the recording, one cursor; anything else gives no buttons. Allow answers this one call only: an option that also allows later calls is never pressed. The page and the key press share one rule, and the screen is read again before any key is sent.

**Sidebar badge and notification.** Under `blocked` the badge works as today. Under any other recorded status, the refresh reads the screen of a manager with exactly one pending non-question call, and raises the badge only when the page's own menu rule recognises a permission prompt. The notification, when it exists, follows the badge, once per tool call id.

Approval menus stay exactly as they are.

## Acceptance criteria

- [ ] The recorded prompts, replayed as tests, show Allow and Deny under every status seen in the recording, with and without a numbered list above the prompt.
- [ ] For each recorded kind, every option list seen in the recording gives buttons under `blocked`. The old Bash and Edit test screens are replaced by recorded ones, and the done report names each replaced test. For a kind with no recording, today's tests pass unchanged.
- [ ] Allow sends only the key of the plain one-time Yes; Deny sends the recorded deny key; no key is sent when the screen changed since the page drew it (tests).
- [ ] No buttons for: a running tool with no prompt, prompt-like text quoted in the conversation, two pending calls, a tool that does not match, a missing or extra option, an unclear start or end of the block (tests).
- [ ] A pending call with no prompt on screen raises no badge and no notification, under every recorded status (test).
- [ ] The existing approval menu tests pass unchanged.
- [ ] A cold review of the guard change is done from the task text and diff before the tests are written, and its findings are answered.
- [ ] The guard-design, manager-page and managers-rail docs state the new rule, the recorded kinds and versions, and every kind of prompt that loses its buttons; the old known limit is removed.
- [ ] The done report lists that same set of prompts that lose their buttons, and the hand check: a real permission prompt in a manager, allowed and denied from the app.

## Touched surfaces

- apps/maestro/src/core/manager-menu.ts, manager-page.ts (guarded), managers.ts (badge)
- apps/maestro/src/renderer/src/utils/manager-page.ts (the page's own status check)
- apps/maestro/src/main/managers-rail.ts and the notification module (permission prompts outside blocked)
- apps/maestro/test/core/ manager menu and page tests
- .claude/maestro-tasks/notes/permission-prompt-screen.md (read only)
- .claude/skills/guard-design/, .claude/skills/workers-and-landing/sub-concepts/manager-page.md, apps/maestro/.claude/skills/managers-rail/SKILL.md (skill edits: commit and merge stops go to the user)
- plugins/maestro/scripts/lib/ (generated) and plugins/maestro/.claude-plugin/plugin.json, only if the rebuilt libs change; whoever merges bumps the version
- parallel OK with 447, either merge order, the later one brings in main (447 also edits guard-design notes, in another file)

## Blocked by

- `448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md`
- `449-every-chat-row-shows-when-it-was-said-and-the-terminal-screen-starts-collapsed-while-approve-and-reject-are-shown.md`
