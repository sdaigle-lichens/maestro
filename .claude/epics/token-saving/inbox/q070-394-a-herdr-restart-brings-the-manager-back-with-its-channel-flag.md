# Question q070: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md

- Task: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md
- Question file: .claude/maestro-tasks/notes/394-question-design-run3.md
- Written: 2026-12-22T18:58:24.637Z
- From session: token-saving-394

# 394: @backend stopped before code — the status-freeze question (q068 limit)

**Blocked agent:** @backend, HANDOFF: blocked, as you asked: stop if storing the command could freeze the manager's status.

**Why:**
- `report-agent` needs a state (idle, working, blocked or unknown), and the reporter then holds the pane.
- Run 2 only shows that held pane A displayed the `idle` it was given. It can't show whether a held pane still follows herdr's own status detection.
- Nothing documents whether `release-agent` keeps the stored command: not herdr's help, not the run-2 log, not the worker relay. The worker relay holds its pane and reports every state change, which is the "keep reporting" path that needs your yes.

**Proposal:**
- **When:** from the manager session's own start (fresh start and resume), so a restored manager stores its command again, which covers the second restart.
- **Only if:** manager_channels is on, the session is a recorded manager, and both a herdr pane and the herdr binary are present.
- **Call:** `herdr pane report-agent <pane> --source maestro-manager --agent claude --state idle --agent-session-id <id> -- claude --resume <id> --dangerously-load-development-channels plugin:maestro@<marketplace>`
- **Safety:** the command starts with a plain name and has no apostrophes or control characters. Each call is best effort and never blocks the manager's start. With channels off nothing is sent, and a test checks that.

**Status handling, chosen by probe run 3:**

| Run 3 shows | Then |
| --- | --- |
| `release-agent` keeps the command (case F) | report, then release at once, so herdr's own status comes back (preferred) |
| It doesn't, but `--state unknown` keeps herdr's detection (case G, plus the live check) | report with `--state unknown` |
| Neither | a full state relay like the workers' (needs your yes), or one of the fixes in the note that don't use herdr (options 3 and 4) |

**Probe additions for run 3** (all gates unchanged; `bash -n` passes; stand-in runs cleaned up):
- E: the hook first, then report-agent (open item a).
- F: report-agent, then release-agent.
- G: report-agent --state unknown.
- A second restart with nothing reported in between (open item c).

**Asks:**
1. Please have the user run probe run 3 on the host:

       bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-probe-run3.log

2. Do you agree with the proposal and the table? In particular, is the "neither" row (a full state relay like the workers') acceptable, or should that outcome end as the not-supported note?

**If unanswered:** no code. @test stays on hold.

The full proposal, the open items, the live-check steps and the confirmation-dialog caveat are in `notes/394-herdr-restart-channel-flag.md` in the worktree.
