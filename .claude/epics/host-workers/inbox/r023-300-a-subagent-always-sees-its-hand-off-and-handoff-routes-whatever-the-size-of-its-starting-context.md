# Report r023: 300-a-subagent-always-sees-its-hand-off-and-handoff-routes-whatever-the-size-of-its-starting-context.md

- Task: 300-a-subagent-always-sees-its-hand-off-and-handoff-routes-whatever-the-size-of-its-starting-context.md
- Written: 2026-12-14T18:39:39.718Z
- From session: host-workers-300

# Task 300 done report

Outcome: done. SubagentStart keeps every agent's additionalContext within an 8,500-character budget, under Claude Code's documented cap of 10,000 characters per hook output string (https://code.claude.com/docs/en/hooks, "Hook input and output > JSON output", read 2026-12-14; quoted in the task notes; the docs leave open whether the JSON wrapping counts, hence the 1,500 margin). HANDOFF labels and required payload file names always stay inline. Spillable parts (payload shapes, report, large blocks) move to main-checkout channels/<scope>/.context/<agent_id>/, removed when the workflow run ends. A same-run hand-off too large to inline is named by absolute path, recorded in path_deliveries, retired at that agent's SubagentStop and logged via "path". Plugin 0.16.78 (rebased onto 304's 0.16.77).

Commit: 40cd8818ca5bdb757a7999f6acc916a8ccc9396b on task-300, rebased onto main 3682927c.
Run on it: `pnpm verify` via `maestro-task-status tested --base 3682927c`, exit 0 (log .claude/logs/verify-20261214T183927.log). Full verification green on it. Also parity + the 3 new test files, 258 passed, after the rebase.

Manager review: m006 on-track. Commit approval: r022 (user, recorded).

Findings (reviewer, non-blocking):
- A cold start with no agent_id: a by-path hand-off is not retired at run end and spill files share one no-agent-id folder; untested.
- A resumed agent whose hand-off went by path may be logged via "resume" instead of "path".
- "Small contexts unchanged" holds by construction, not by comparison with pre-change output.

Live host check still owed (AC 8), for the user on the host:
1. In the main checkout, start a host worker with MAESTRO_CONTEXT_BUDGET=3000 (or write a same-run hand-off over 8,500 chars into the receiving agent's lane).
2. Let a workflow agent start with that hand-off; its context names the lane file by absolute path, with no preview notice.
3. Ask the agent to quote its HANDOFF labels and content found only in that file.
4. After its SubagentStop: the lane file is in .consumed, session.json path_deliveries no longer holds its agent id, the log has channel_delivery via "path".
5. At the final SessionEnd, channels/<scope>/.context/<agent_id>/ is removed.

Post-mortem items recorded: p016 (test agent wrote its payload to the scope root, orchestrator wrote the reviewer lane file), p017 (scribe stamp EROFS on the worktree's .claude/skills), p018 (.git/config.lock placeholder stopped the worktree command).

Suggested ticket changes: a follow-up for the no-agent_id case (record or retire by-path hand-offs without an agent id, separate spill folders).
