# Report r005: 267-the-maestro-app-shows-every-live-epic-manager-in-herdr-as-an-avatar-in-a-right-hand-rail-with-a-needs-you-badge.md

- Task: 267-the-maestro-app-shows-every-live-epic-manager-in-herdr-as-an-avatar-in-a-right-hand-rail-with-a-needs-you-badge.md
- Written: 2026-12-18T14:10:54.711Z
- From session: manager-sidebar-267

Outcome: 267 is done. The managers rail is on screen. It has live herdr managers from every project as avatars, the needs-you badge, the unread dot, the "herdr isn't running" state, the open project's "Not running" group with "Copy start command", and a placeholder /manager/$key route. The new modules are herdr-client.ts (the app's one herdr client) and managers.ts, plus a main-process poller with IPC, unit tests and the managers-rail concept skill.
Commit: b67a960ebe9cedc521e1002a50c11830ce5361a4 on task-267.
Run on it: just typecheck passes; eslint and prettier are clean; the affected tests pass (4 files, 202 tests: managers, herdr-client, managers-rail-267, isolation). The full verification is left to the landing (the tested run in my merge turn).
Findings (reviewer, non-blocking):
- main/managers-rail.ts and the renderer components have no tests.
- herdr's read, prompt, send-keys and focus argv have not been run against a live herdr; the next task first uses them.
- copyStartLine checks the key against a snapshot up to 5 s old, but openManagerPlan still refuses a live manager.
- A typed reply that starts with '<' leaves the badge on.
Deviations (accepted at m002): unread is keyed by message id; startLine can also return reason "error"; the clipboard is written in main; task-scope managers are left out (epic decision).
Acceptance by hand: two projects in live herdr, a project switch, and a restart (the seen record and stable colours).
Merge: the branch changes apps/maestro/.claude/skills/** (a new managers-rail skill and the claude-session-bridge edit), so the merge may need the user's host-run-change answer. No plugin change, so no version bump and no refresh:runtime.
Post-mortem: p001, a one-off "epic does not exist" from maestro-epic.cjs question that a retry fixed.
Suggested ticket changes: none.
