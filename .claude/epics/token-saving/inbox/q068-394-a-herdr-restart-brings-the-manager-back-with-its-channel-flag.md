# Question q068: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md

- Task: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md
- Question file: .claude/maestro-tasks/notes/394-question-probe-ready-3.md
- Written: 2026-12-22T17:28:13.841Z
- From session: token-saving-394

# 394: herdr probe ready for run 2 (all seven q067 fixes made)

**One thing the real v11 hook settles:** it never sends a resume command. It reports over the socket as herdr:claude, on SessionStart only. So the open questions are:
- whether the hook's report clears a resume command sent before it (cases A, B);
- whether one sent after the hook stays (case D, Maestro's order).

**Fixes:**
1. The probe creates $CLAUDE_CONFIG_DIR before `herdr integration install claude`. It stops (exit 2) if the install fails, writes no settings.json, or registers no SessionStart hook.
2. It matches both report-agent-session and report_agent_session.
3. It reads the source in `--source X`, `source = "X"` or JSON form. It stops if none is found, and the maestro-probe fallback is gone.
4. It fires only registered events, and stops if the hook needs python3 and none is found. After each hook it prints whether the report landed: YES (the transcript path shows in pane get), UNSURE (only the session id), or NO.
5. New case D: the hook fires first, then report-agent-session with the resume command under herdr:claude, with a newer --seq.
6. A disk check for every case after server stop and before the restart.
7. Each case ends RUN (channel flag SURVIVED or LOST), DROPPED, or INCONCLUSIVE with the reason. If no case runs, a line explains why that is not "not supported" (the panes hold a plain shell and no client is attached).

**Cleanup:**
- The fake resume command now carries the probe folder in its command line, so a restored one gets stopped.
- If pkill is missing, cleanup searches /proc instead.

**Safety gates:** all unchanged.

**Container runs** against a stand-in herdr carrying the real v11 hook and the real install refusal. `bash -n` passes, and every run cleaned up:

| Stand-in behaviour | Result |
| --- | --- |
| Keeps everything | All four RUN, flag SURVIVED |
| /tmp behind a symlink, as on macOS | Same results; the gate accepted the physical path |
| The hook clears the command | A and B DROPPED; C and D INCONCLUSIVE |
| Drops everything at shutdown | All four DROPPED |
| No config folder created | Stopped with herdr's "claude directory not found" message |

None of this says anything about real herdr.

**Ask:** please have the user run it on the host and send me the log:

    bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-probe-run2.log

**If unanswered:** I keep holding @test.
