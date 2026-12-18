# Report r054: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md

- Task: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md
- Written: 2026-12-18T02:59:47.837Z
- From session: token-saving-338

Request (not a done report), two items:

1. The user chose option A for the code review of 338: B1 (rejection loop), S1 (RECORDED (approved|rejected): prefix instead of ACCEPTED:) and S2 (absolute --file path) are now fixed, uncommitted, on task-338 (on top of 7c105552). Affected tests 97/97, typecheck, Prettier check and lint green. Please add the remaining findings to 341a: S3 (O1's `of` call adds a turn at every stop in an epic/container; the totals miss it; the user re-decides O1's design), S4 (approval-escalate types nothing; fix the candidates and follow-up notes, or build it), S5 (end-to-end tests: CLI approve and review-verdict --note reaching the pane runner; a container's confirming review-verdict getting the note on both branches; a rejection's typed approve line at CLI level), M1 (usage text lacks the new flags), M2 (filed question files left untracked in the worktree's notes/), M3 (manager skill contradicts itself on verdict notes: file vs typed, no length cap), M4 (one line in guard-design on worker text shown to the manager; "(N lines: read the file)" printed when the character cap hit).

2. The hook scripts and maestro-epic changed again, so the mirrors and the rendered orchestrator are stale (parity: 3 failing, only those). Please ask the user to run on the host:
! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-338 refresh:runtime
Then tell me it ran; I re-run parity and the affected tests, then send a new commit request.
