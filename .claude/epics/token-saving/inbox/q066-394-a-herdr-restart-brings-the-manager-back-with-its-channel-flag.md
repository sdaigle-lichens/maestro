# Question q066: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md

- Task: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md
- Question file: .claude/maestro-tasks/notes/394-question-probe-ready.md
- Written: 2026-12-22T17:00:25.014Z
- From session: token-saving-394

# 394: herdr probe is fixed and ready for a host run

Both m049 fixes are made:
- The probe resolves ROOT with `pwd -P` (macOS /tmp -> /private/tmp). Gate 2 accepts our own panes in either form, comparing whole path segments. The case, pkill and rm paths all use the physical path.
- If the server is still up 10 s after `server stop` returns, the probe kills its own server's process. A stub run had hung there.

Checks so far: `bash -n` passes. Stub runs with plain /tmp, with a macOS-style symlinked /tmp, and an interrupted run all went through every step and removed their folder. Never run against a real herdr.

The config.lock answer in the note is now labelled "from code, not verified on a host", and the Linux host checks are in the follow-up ticket text.

**Ask:** please hand the user this host command and send me the log:

    bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /tmp/394-herdr-probe.log

It stops without changing anything if a herdr server is already running on the host. Then the user would need to run it at a moment with no herdr server up, or tell me to write the not-supported note on the evidence from code alone.

**If unanswered:** I hold @test. Its step depends on the probe result: either a test of the new code, or the note-only outcome.
