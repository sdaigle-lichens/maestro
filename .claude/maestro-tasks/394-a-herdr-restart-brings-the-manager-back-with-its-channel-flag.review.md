# 394 — manager review (round 1): direction brief

## Goal
Find out whether herdr keeps a pane's resume command (e.g. resume_argv / `report-agent ... -- <argv>`) across its own Claude hook and a restore. If it does, a Maestro-launched manager with channels on comes back with --dangerously-load-development-channels. If it does not, write a note only. Also answer whether the fallback watch still leaves .git/config.lock after 388.

## Deviations
- herdr is not installed in this Docker worker, so step 1 can't be probed here. Per your answer, @backend wrote a host probe instead of running one: worktree `.claude/maestro-tasks/notes/394-herdr-resume-probe.sh` (untracked). It uses a throwaway HOME and its own server and socket. It stops if a herdr server is already running, or if its socket or panes land outside the throwaway HOME. A trap cleans up. It never runs claude. It passed `bash -n` and a stub run; it has never run against a real herdr. It can't start herdr if herdr has no `server` subcommand and tmux is missing; then it stops and says so.
- No code changed. Code is allowed only after the host probe passes.

## Decisions
- From code: Docker workers already pass herdr a resume command (worker-herdr-relay.ts:224-232; never checked against a live herdr). Managers get the channel flag only in their first `pane run` (epics.ts:3471-3536). Inferred, not verified: herdr's own hook records only the session id.
- config.lock, from code: YES, the 25-min sandboxed Monitor fallback watch still leaves the placeholder (388 didn't touch it). But after 388 it blocks a worktree step only when that step records an upstream (origin/<default> start point, or autoSetupMerge always/inherit; maestro-task-status.cjs:1003-1012). `merge` and `mark-merged` can still block (:2226, :3828). Possible gap: finish-worker's `git branch -d` has no lock check.
- Still needs a host run on Linux: the lock existing under Monitor; a plain worktree step succeeding; an upstream-recording step stopping after 10 s. macOS behaviour unknown.

## Touches
Untracked notes only: notes/394-herdr-resume-probe.sh, notes/394-herdr-restart-channel-flag.md (facts, options, draft follow-up ticket text for both outcomes). If the probe passes: epics.ts manager launch / herdr-client.ts, plus a test.

## Sibling impact
None yet. If code follows, it touches epics.ts, the same file as the sibling task the ticket orders A then F.

## Questions
1. Can you (or the user) run the probe on the host: `bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /tmp/394-herdr-probe.log`, and send me the log?
2. Should the Linux config.lock host checks run now, or go to the follow-up ticket?
