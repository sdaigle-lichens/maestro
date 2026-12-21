# Report r261: 380-options-note-a-docker-worker-s-host-refresh-runtime-without-the-user-s-command.md

- Task: 380-options-note-a-docker-worker-s-host-refresh-runtime-without-the-user-s-command.md
- Written: 2026-12-21T16:18:05.906Z
- From session: token-saving-380

Outcome: task 380 is done. The options note is committed: .claude/maestro-tasks/notes/380-host-refresh-runtime-options.md, the only file changed.
Commit: d4e5e73ccba14268d205df02793f9f046baa1829 on task-380.
What was run on it: nothing. The note is docs only, so the type check and tests do not apply. Full verification left to the landing (the tested run in the merge turn).
Findings: the note sorts the 13 refresh hand-offs by what each one refreshed: 9 lib or script mirrors only; 3 also a part of the orchestrator's SKILL.md (p005, p006, p028); p061 only the runtimeVersion stamp. p032 is listed separately and cites the 382 note. Option (1) conflicts with guard-design row 7. Six items do not name every file their refresh touched, and the note says so.
Decision recorded in the note: the user picked option 2 (q044). The manager writes the follow-up ticket.
Post-mortem: none (a clean session). The one refusal, a stale epic state.json in the container, was fixed by the --resume restart.
Suggested ticket changes: none.
