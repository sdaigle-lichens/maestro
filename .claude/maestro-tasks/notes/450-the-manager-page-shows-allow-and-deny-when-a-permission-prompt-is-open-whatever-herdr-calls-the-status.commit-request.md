# Commit request: task 450, branch task-450

**Commit on:** HEAD 2083055c (task-450). Nothing is committed yet.

## Files (staged by path)
- apps/maestro/src/core/manager-menu.ts (guarded): new `permissionPromptBlock`
- apps/maestro/test/core/manager-permission-450.test.ts (new, 102 cases)
- apps/maestro/test/core/manager-permission-screens-450.ts (new, the recorded screens)
- .claude/skills/guard-design/SKILL.md (skill change)
- .claude/skills/workers-and-landing/sub-concepts/manager-page.md (skill change)
- apps/maestro/.claude/skills/managers-rail/SKILL.md (skill change: same stale known-limit text removed; not listed in the ticket)
- scribe-output/guard-design.ast.json (regenerated)

The skill edits need the user's answer; the ticket says so.

## Message
fix(manager): judge only the permission prompt block at the end of the screen (450)

A numbered list above a permission prompt (the manager's own question) no
longer hides Allow and Deny: when the screen ends with a prompt block of the
recorded shape, only that block is judged; anything unclear in it gives no
buttons. Screens without a recorded footer keep the whole-screen rule.

## Checks on this tree (2083055c + uncommitted, write-tree 0940a615 before the docs)
- `just typecheck`: pass
- `just affected-tests`: 36 files, 1224 passed, 0 failed, 5 skipped
- New tests: 22 of the first 101 fail on the base code
- Cold review: no blockers. @reviewer: pass.
- Full verification left to the landing (the `tested` run in the merge turn).

## Notes for the done report
- When no recorded footer is on screen, today's whole-screen rule still shows buttons: an MCP or other-version prompt, a footer wrapped on a narrow pane, or a quoted prompt without its footer.
- A real but unrecorded prompt below a quoted recorded footer gets no buttons (manager agreed).
- A wrapped option other than the one-time Yes keeps its buttons, as long as the wrap is indented at least to the option's text. That indent is assumed, not recorded.
- No existing test changed. plugin libs unchanged, so no plugin.json bump.
