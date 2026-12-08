# Question q010: 272-a-docker-worker-skips-the-claude-tools-guardrails-rule-and-hook-which-only-cost-context-and-hand-offs-in-a-container.md

- Task: 272-a-docker-worker-skips-the-claude-tools-guardrails-rule-and-hook-which-only-cost-context-and-hand-offs-in-a-container.md
- Question file: /tmp/claude-1000/q272-refresh.md
- Written: 2026-12-08T18:51:44.999Z
- From session: containerized-workers-272

Task 272 is implemented, reviewed and its steps are all done (uncommitted in /home/superadmin/gits/maestro-task-272). Before I ask for the commit stop, the host must refresh the mirrors, because .claude/scripts and .claude/settings.json are read-only in this container.

Please have the user run on the host (paste with the ! prefix):

! pnpm --dir /home/superadmin/gits/maestro-task-272 refresh:runtime

Then tell me it ran. I will re-run the parity test and the full verification and only then send the commit request. Until then parity.test.ts shows 2 expected failures (stale .claude/scripts/lib/maestro-worker-runtime.cjs mirror); everything else is green (lint, typecheck, 6239 of 6247 unit tests, the 2 being those).

Also for the done report, host-only checks (Docker is unavailable here): /memory in a worker lacks .claude/rules/guardrails.md; a settings.json-registered guardrails hook whose copy has the CLAUDE_GUARDRAILS switch (claude-tools 0.11.4) refuses nothing in a worker. This repo's own .claude/hooks/guardrails.mjs lacks the switch.
