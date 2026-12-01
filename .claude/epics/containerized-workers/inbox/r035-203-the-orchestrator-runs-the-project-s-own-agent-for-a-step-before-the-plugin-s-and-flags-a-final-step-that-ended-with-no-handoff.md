# Report r035: 203-the-orchestrator-runs-the-project-s-own-agent-for-a-step-before-the-plugin-s-and-flags-a-final-step-that-ended-with-no-handoff.md

- Task: 203-the-orchestrator-runs-the-project-s-own-agent-for-a-step-before-the-plugin-s-and-flags-a-final-step-that-ended-with-no-handoff.md
- Written: 2026-12-01T23:22:38.974Z
- From session: containerized-workers-203

Task 203 done on branch task-203, commit a292a37 (landing commit 6cf9776 plus a graph regeneration), rebased onto main (ad21a5a).

Verified: `just verify` (lint, check, typecheck, test) green on a292a37: 253 files, 4937 tests passed, 14 expected fail, 5 skipped. Parity test passes after the rebase.

What changed:
- Orchestrator template Step 3: a step's agent resolves to `.claude/agents/<name>.md` first, `maestro:<name>` only when the plugin ships it; a name with neither keeps its own name (general-purpose, `<plugin>:<agent>`). Consistent with 208's seed.ts, which also detects project agents first.
- No-HANDOFF flag: reused 198's `missing` hand-off issue kind (no new kind, no separate path). `settleInterimStops(..., final)` plus `handoff-issues --final`; the template tells the orchestrator to run it after the path's last agent step. `done` refuses while a stop is unflagged, naming the agent and the exact `handoff-issues --final` command (manager m024 conditions 1 and 2 both met and tested).
- Tests: apps/maestro/test/core/final-stop-203.test.ts (18 tests).
- plugin.json 0.16.0 -> 0.16.1; libs regenerated; `pnpm refresh:runtime` run by the user.
- Docs: maestro-architecture skill (1.59) and its handoff-contract and session-state sub-concepts.

Findings / post-mortem:
- Round 1 test failure: the template named a concrete third-party agent (`code-graph:refactor-scout`), breaking the code-graph-plugin guard; fixed with a generic example. A Prettier failure on maestro-task-status.cjs was fixed too.
- The rebase conflicted on the maestro-architecture SKILL.md stamp (version 1.58 collided with main's own bump, now 1.59) and on the generated ast.json; resolved by hand-stamping and regenerating the graph.
- `skills stamp` is blocked by the sandbox (EPERM on .claude/skills), so the last-update stamp keeps main's value.
- `skills status` still shows maestro-architecture as 1 stale in the graph.
