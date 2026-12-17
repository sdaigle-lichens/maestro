# Question q003: 278-the-maestro-plugin-loads-less-context-into-every-session-shorter-skill-agent-and-mcp-descriptions-mcp-instructions-sent-only-when-relevant-tighter-project-rules.md

- Task: 278-the-maestro-plugin-loads-less-context-into-every-session-shorter-skill-agent-and-mcp-descriptions-mcp-instructions-sent-only-when-relevant-tighter-project-rules.md
- Question file: .claude/maestro-tasks/notes/278-refresh-request.md
- Written: 2026-12-17T20:39:33.058Z
- From session: token-saving-278

# Task 278: host refresh needed before the commit stop

Please have the user run this on the HOST, in this task's worktree:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-278 refresh:runtime

Why: task 278 changed apps/maestro/src/core/skill-regions.ts. That rebuilds plugins/maestro/scripts/lib/maestro-skill-regions.cjs, so the .claude/scripts mirror and this repo's .claude/skills/maestro/SKILL.md (which should get the new orchestrator description) must be refreshed. .claude/scripts is read-only in this container.

Until then parity.test.ts has 2 failures, both caused only by the stale mirror. Every other affected test passes. Once the refresh has run, I will re-run the parity test and the affected tests, then send the commit request.

Reply when it has run, with its output if possible.
