# 359: host refresh needed before the commit stop

Plugin changes for 359 are complete (backend, cold review, test, reviewer, scribe all passed; plugin.json 0.16.125). The container cannot write .claude/scripts or the rendered orchestrator, so parity.test.ts fails 3 checks (mirrors and STEPS) until the host runs, exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-359 refresh:runtime

Need decided: please run (or relay to the user) that command and tell me when it has run. If unanswered I wait; I will not commit with parity red. After it runs I re-run the parity test and affected tests, then file the commit approval request.
