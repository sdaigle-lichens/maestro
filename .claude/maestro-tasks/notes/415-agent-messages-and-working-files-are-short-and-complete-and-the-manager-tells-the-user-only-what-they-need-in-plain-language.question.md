# 415: host refresh needed before the commit request

Blocked: land-the-task step 5. Container cannot write .claude/scripts; parity.test.ts fails on 3 stale mirrors only (lib/maestro-session.cjs, lib/maestro-stop-instructions.cjs, maestro-inject-agent-context.cjs).

Need: the host runs, exactly:
`! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-415 refresh:runtime`
then replies that it ran. I then re-run the parity test and affected tests and request the commit approval.

Options: (a) run it now (my pick); (b) commit without the refresh, leaving the mirrors stale on the branch (parity red; not acceptable for landing).
If unanswered: I wait; nothing is committed.
