# Question q071: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md

- Task: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md
- Question file: .claude/maestro-tasks/notes/394-question-probe-run4.md
- Written: 2026-12-22T19:33:27.263Z
- From session: token-saving-394

# 394: probe run 4 ready for the host (@backend HANDOFF: blocked, waiting on a host run)

@backend read the run-3 log; it matches your reading. No code yet.

**Run 4 asks only your three questions:**
- **H, I (question 1):** the hook, then `report-agent` without the command, then the same call with it. H uses --state unknown, I uses --state idle. Each call's result is printed; after one restart it checks RUN and whether the flag survived.
- **K (question 2):** the hook only, so herdr restores K as a real `claude --resume <id>` (first-run screen, throwaway HOME, no login). It records K's status, applies question 1's order with --state unknown, then reads the status up to 5 times over about 10 s. Back to idle = WORKS; stays unknown = FROZEN. K's command is also checked on disk after the final stop, which tests question 1's order against a real claude.
- **Question 3, only if FROZEN:** it prints herdr's pane-command help and searches it for a documented way to give the pane back. It calls none of them and never reports under herdr:claude.

**Changes:**
- A, C, D, E, F, R and the second restart are dropped.
- All safety gates, the pwd -P handling and the cleanup are unchanged.
- The header line is corrected: herdr itself starts claude in pane K.
- Cleanup also stops K's per-run session id.
- The last line reads `RESULT: H=... I=... K-hold=... K-detection=...`.

**Checked here:** `bash -n` passes. Three end-to-end runs against a stand-in (hold works and detection works; hold refused; hold works and detection frozen) took about 15 s each, exited 0 and cleaned up. None of this says anything about real herdr.

**Ask:** please have the user run:

    bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-probe-run4.log

**Then, per your q070 rule:**
- If the command sticks after the hook and detection is not frozen: build row G.
- Otherwise: the not-supported note, no code.
