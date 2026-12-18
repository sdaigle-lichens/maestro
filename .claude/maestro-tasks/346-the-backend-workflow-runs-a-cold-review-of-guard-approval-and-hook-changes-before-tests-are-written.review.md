# 346 — manager review brief (round 1)

## Goal
Add a cold review step (`reviewer-cold`, a renamed fork of `reviewer`) to the Backend workflow after the manager review and before @test. It runs only when `scripts/guard-diff-check.mjs` says the diff touches guard, approval or hook code. The channel write guard confines a renamed fork of `reviewer` by its fork record.

## Deviations
- **Orchestrator template edit (plugin surface).** One sentence was added to `plugins/maestro/templates/maestro/SKILL.md`, step 3, on-track verdict, and to the rendered copy. It tells the orchestrator that an on-track verdict may take a condition edge out of the manager review, here the guard-diff-check edge. Without it the orchestrator never sees condition edges out of a manager review, because the handoff table shows only success paths. The ticket did not name this file.
- **Shared module.** `fork-template.ts` is a new shared module for the template-name lookup, used by `channel-write-guard.ts` and `agent-sync.ts`. `maestro-session.ts` (plugin entry) re-exports it, so the `maestro-session.cjs` bundle diff is large.
- **Two-round cap.** The cap is written only in the edge labels; no code enforces it.
- **Leftover findings.** After the second cold round, findings reach @reviewer only as orchestrator direction. There is no reviewer-cold → reviewer hand-off path, because such an edge would skip @test.

## Decisions
- **No fork record: judged by its own name.** A project agent with no fork record is judged by its own name, fail closed per guard-design.
- **Broken or unreadable `agent-forks.json`:** only agents that have a project agent file are confined.
- **Guard hook error:** the hook confines the agent.
- **`guard-diff-check.mjs`:** prints `cold-review` or `skip`, and prints `cold-review` on any error. A range ending at HEAD also counts uncommitted and untracked files.
- **Fork creation:** `reviewer-cold` was created with the fork command, so it has a record in `agent-forks.json`.
- **Plugin version:** one patch bump, 0.16.117 → 0.16.118.

## Touches
- **Project:** `.claude/maestro.json` (Backend workflow), `.claude/agents/reviewer-cold.md`, `.claude/agent-forks.json`, `.claude/handoffs/backend/reviewer-cold.md`, `.claude/handoffs/reviewer-cold/backend.md`, `.claude/skills/guard-design/` (`SKILL.md` line and `guarded-files.txt`), `.claude/skills/maestro/SKILL.md`, `scripts/guard-diff-check.mjs`
- **Core:** `apps/maestro/src/core/` `channel-write-guard.ts`, `agent-sync.ts`, new `fork-template.ts`, `plugin-entries/maestro-session.ts`
- **Plugin:** `maestro-channel-write-guard.js`, `maestro-workflow-drift.cjs`, `templates/maestro/SKILL.md`, regenerated libs, `plugin.json`

## Sibling impact
- **Shared files:** the plugin libs, the `.claude/scripts` mirrors and `plugin.json` are shared with other tasks. The merge order is 342 (landed), then this task.
- **Host step:** `pnpm refresh:runtime` must run on the host for this worktree. 2 parity tests fail until then.

## Questions
- Is the template edit (orchestrator told that on-track may take a condition edge out of the manager review) within scope, or should it be a follow-up ticket?
- Is it acceptable that the two-round cap is enforced only by the labels?

Commit: none yet (uncommitted on task-346). Checks run: typecheck, lint and Prettier pass; affected vitest files pass except 2 parity tests, which wait for the host refresh. Full verification left to the landing.
