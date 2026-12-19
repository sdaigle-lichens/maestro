# Report r112: 350-a-renamed-fork-keeps-its-template-s-role-handoff-templates-and-report-format-and-a-project-agent-such-as-test-or-scribe-can-be-forked.md

- Task: 350-a-renamed-fork-keeps-its-template-s-role-handoff-templates-and-report-format-and-a-project-agent-such-as-test-or-scribe-can-be-forked.md
- Written: 2026-12-19T00:04:03.830Z
- From session: token-saving-350

Outcome: task 350 is done. Renamed forks take their template's role, handoff pair and report format, including from a worker worktree through the main checkout's records. A project agent that has its own fork record (test, scribe) can be forked under a new name from the app and the terminal. Plugin 0.16.124 (patch).

Commit: c124623de8c22b259b741dc13ce906dccc0c50ca on task-350 (base 37cb1d56).
Run on it: type check; affected tests (9 files, 333 passed, 5 skipped); new hook-spawn tests (15 passed); parity 44/44 after the host's pnpm refresh:runtime; Prettier and lint. All green.
full verification left to the landing

Findings, non-blocking:
- forkProjectAgent reads fork records only from the project root, so forking from inside a worker worktree is refused. The app and the main checkout are unaffected. This is a candidate for 351.
- @scribe reports stale graph vertices after extract/apply (maestro-architecture 6, agent-fork-sync 4, workflow-view 1). The docs are correct either way.
- The task's touched list named maestro-task-status.cjs and plugin-entries/maestro-agent-fork.ts; neither needed a change, since both are covered through judgeReport and forkAgent.

Post-mortem: clean session, nothing recorded.
Suggested ticket changes: none.
