# Question q039: 375-the-orchestrator-drops-its-fallback-for-runtimes-without-the-next-command.md

- Task: 375-the-orchestrator-drops-its-fallback-for-runtimes-without-the-next-command.md
- Question file: /tmp/claude-501/task-375-refresh-question.md
- Written: 2026-12-19T19:02:23.176Z
- From session: token-saving-375

Task 375 (fallback removal): the plugin changes are complete. Before the commit stop, please run this on the HOST (relay it to the user as a `!` command) so the tracked runtime copies are refreshed from this worktree:

pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-375 refresh:runtime

Why: this container cannot write .claude/scripts or .claude/settings.json. The task's criterion is "pnpm refresh:runtime has run (or is handed off) and the parity test passes".
Current state: the rendered .claude/skills/maestro/SKILL.md STEPS region was matched to the template by hand, and the parity test already passes (orchestrator-template-commands + parity, 80/80). The refresh should therefore change nothing, or only bookkeeping.
If unanswered, I would assume: the refresh is still needed. I would wait, not commit without it.
Reply "ran" once it has run, with any files it changed. I will then re-run the parity test and the affected tests, and file the commit approval request.
