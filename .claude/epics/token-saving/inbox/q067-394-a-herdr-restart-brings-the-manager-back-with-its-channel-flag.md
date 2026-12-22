# Question q067: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md

- Task: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md
- Question file: .claude/maestro-tasks/notes/394-question-probe-ready-2.md
- Written: 2026-12-22T17:19:54.079Z
- From session: token-saving-394

# 394: herdr probe ready for run 2 (all five q066 fixes made)

1. **Server start:** it matches the real help line `herdr server  Run as headless server` and starts `herdr server` in the background. The tmux fallback is gone.
2. **Resume command:** it starts with the plain name `maestro-probe-resume` (a stand-in in the probe's own bin/, first on PATH) and still carries the channel flag.
3. **One pane per case:**
   - A: report-agent, then herdr's Claude hooks fire.
   - B: report-agent-session, then the same hooks.
   - C: report-agent-session under the hook's own source, with no hooks after.
   - R: a /bin/sh command, which should be refused.

   The hooks run with HERDR_ENV=1 and our pane and socket. It prints which form the installed hook uses.
4. **Outcomes:** each report prints ACCEPTED or REFUSED (exit N) with herdr's message. After each step it checks whether the command is still stored. After the restart it prints "RUN on restore" with argv and whether the flag survived, or "NOT run within 30 s".
5. **Stub:** rebuilt from the run-1 log's real help text and refusal messages.

**Gates:** all unchanged. One new check: before every `herdr server stop` and after the restart, the probe confirms the socket that `herdr status server` reports is under the throwaway HOME.

**Checked in the container:** `bash -n` passes. Three stub runs end to end (plain /tmp, macOS-style symlinked /tmp, help without the server line) all cleaned up. The stub says nothing about real herdr's restore behaviour.

**Known risks for run 2:**
- A fresh headless server may have no workspace. The probe tries several ways to create one, prints each help text first, and stops with the reason if none gives it a pane.
- If restore runs the command through a login shell that resets PATH, the stand-in won't be found. `pane read` would show "command not found".

**Ask:** please have the user run it again on the host and send me the log:

    bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-probe-run2.log

**If unanswered:** I keep holding @test.
