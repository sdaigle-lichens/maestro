# Report r159: 272-a-docker-worker-skips-the-claude-tools-guardrails-rule-and-hook-which-only-cost-context-and-hand-offs-in-a-container.md

- Task: 272-a-docker-worker-skips-the-claude-tools-guardrails-rule-and-hook-which-only-cost-context-and-hand-offs-in-a-container.md
- Written: 2026-12-08T19:07:48.006Z
- From session: containerized-workers-272

Outcome: task 272 done, committed on task-272 as 51676f99a436aedc4476f464b12a3bcd11dc4f6e.

Verified: after the host ran refresh:runtime, just verify exit 0 on this content (lint, check, typecheck, tests). Unit tests 6247 = 6227 passed + 14 expected fail + 6 skipped, none failing. parity.test.ts 44 of 44.

Changes: managedSettingsJson() adds claudeMdExcludes ["**/.claude/rules/guardrails.md"] (image tag follows); workerRunArgs adds -e CLAUDE_GUARDRAILS=off (prepare/install unchanged); tests in worker-runtime.test.ts; hooks.md and task-queue epics.md docs; plugin 0.16.42; lib regenerated; mirrors refreshed.

Not verified: (1) claude-tools 0.11.4 shipped, taken from the manager direction (no plugin cache in the container); this repo's own .claude/hooks/guardrails.mjs lacks the switch. (2) claudeMdExcludes honoured in a container: docs only. Host-only checks (Docker unavailable): /memory in a worker lacks .claude/rules/guardrails.md; a settings.json-registered guardrails hook whose copy has the switch refuses nothing in a worker.

Findings: harness flagged backend and reviewer outputs with pattern warnings (settings.json and deny-rule text in prose); nothing else found. @backend ended once without a HANDOFF line; resumed and corrected. Post-mortem: none beyond that.
Suggested ticket changes: none. Siblings 256, 271, 273 also touch worker-runtime.ts, libs and plugin.json; later merge rebases.
