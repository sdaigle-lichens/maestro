# Report r074: 450-the-manager-page-shows-allow-and-deny-when-a-permission-prompt-is-open-whatever-herdr-calls-the-status.md

- Task: 450-the-manager-page-shows-allow-and-deny-when-a-permission-prompt-is-open-whatever-herdr-calls-the-status.md
- Written: 2026-12-30T22:55:56.143Z
- From session: manager-sidebar-450

Outcome: done
Task: 450-the-manager-page-shows-allow-and-deny-when-a-permission-prompt-is-open-whatever-herdr-calls-the-status.md
Commit: f97979b52bdafd347c98344267c59671a0562375 (branch task-450, on base 2083055c)
Ran on that code (before the commit, same tree plus docs): `just typecheck` pass; `just affected-tests` 36 files, 1224 passed, 0 failed, 5 skipped; new tests in manager-permission-450.test.ts: 102 pass, 22 of the first 101 fail on base. Cold review (reviewer--cold-review): no blockers. @reviewer: pass.
full verification left to the landing (the `tested` run in the merge turn).

Findings:
- New permissionPromptBlock in apps/maestro/src/core/manager-menu.ts. When a recorded permission-prompt footer is on screen, only the prompt block at the end of the screen is judged. An unclear block gives no buttons, with no fallback.
- Today's whole-screen rule still shows buttons when no recorded footer is on screen: an MCP or other-version prompt, a footer wrapped on a narrow pane, or a quoted prompt without its footer. Not loosened.
- A real unrecorded prompt below a quoted recorded footer gets no buttons (manager m021).
- A wrapped non-Yes option keeps Allow/Deny (manager m021). The wrap indent is assumed as hanging at the label column; not recorded.
- No existing test changed. Existing approval-menu tests pass unchanged.
- Docs: guard-design SKILL.md and manager-page.md updated. managers-rail SKILL.md also had the stale known-limit text removed; it was not listed in the ticket.
- Not run: the code-graph extract for workers-and-landing was refused (ast written by 0.3.81, running 0.3.79). Re-run it after the plugin update.
- Plugin libs unchanged (manager-menu.ts is not bundled), so no plugin.json bump.
- Skill files changed. Merge needs the user's answer (host-run change).

User's hand check: in a manager, open a real permission prompt below a numbered question, then Allow it and Deny it from the app.

Post-mortem: one loop-back to @backend after the manager review (wrapped options). Otherwise clean.
Suggested follow-up: record a narrow-pane wrap, a named-session permission prompt and an MCP prompt so the rule can rely on recorded screens.
