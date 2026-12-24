# Report r315: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md

- Task: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md
- Written: 2026-12-24T17:22:46.847Z

# 351 done (not committed, not merged)

**Commit:** none yet. All work is uncommitted on `task-351` against bba9edfc.
**What was run:**
- `pnpm --filter maestro typecheck`: exit 0.
- 11 affected test files: 345 passed, 5 skipped. This covers 351 (29 tests), 395's reproduction test with the node renamed, 346, 350 and the install and IPC tests.
- `test/core/parity.test.ts`: 44/44, after the user's host `pnpm refresh:runtime`.
- Prettier on plugins: clean. Lint: clean.
**full verification left to the landing.**

## Steps
1. @backend
2. @frontend
3. manager review (m051, on-track)
4. @reviewer--cold-review: round 1 FAIL (path traversal in the generated-agent sync), fixed; round 2 SUCCESS
5. @test: round 1 FAIL (step-slug collision not refused), fixed; round 2 PASS
6. @reviewer: SUCCESS
7. @scribe: ended **PARTIAL**, the edge not taken (q075)

## Acceptance criteria
All are met.
- **Probes:** both answered in notes/351-probe.md, so the probe criterion is met. Probe 1: a new agent file loads mid-session. Probe 2 was run by the user on Claude Code 2.1.358: PreToolUse runs before the unknown-agent check. A hook that denies was not tested.
- **Version:** plugin bumped to 0.16.154 (patch). The new script registers on PreToolUse, an event the plugin already hooks.

## Follow-ups (not done)
- **Stale `reviewer-cold` comments:** fork-template.ts:3, channel-write-guard.ts:26 and :71, plugins/maestro/scripts/maestro-workflow-drift.cjs:26 and :39. @scribe ended PARTIAL on these. The edge to @backend was not taken (manager, q075) because the comments are comment-only and fixing them would cost a host refresh and a re-review.
- **forkable-agents.ts** is dead in src; only its 350 test imports it.
- **workflow-canvas.tsx** is 1,937 lines, over the advisory 1,500. It was not split: the named-step edits were spread across the file's existing concerns, and splitting it would have widened a guard-adjacent change.
- **Guard lib-load fallback:** untested, because reaching it needs a broken lib.
- **installing-maestro:** may need a row for `maestro-agent-step-guard.js` and the `maestro-generated-agents` lib. @scribe could not verify the exact text; repo-root skill, user-owned.

## Agent, skill, workflow and handoff files the branch changes (the user decides at the commit stop)
- **.claude/agents:** reviewer-cold.md renamed to reviewer--cold-review.md (the generated agent).
- **.claude/handoffs:** backend/reviewer-cold.md renamed to backend/reviewer--cold-review.md, and reviewer-cold/backend.md renamed to reviewer--cold-review/backend.md.
- **Workflow and fork state:** .claude/maestro.json (cold review is now a named step) and .claude/agent-forks.json (a generated record).
- **Rendered orchestrator:** .claude/skills/maestro/SKILL.md.
- **Published template:** plugins/maestro/templates/maestro/SKILL.md (the "start a new session" line).
- **Concept skills (@scribe):** apps/maestro/.claude/skills/{agent-fork-sync, agents-view, maestro-config-model, plugin-libs-parity, workflow-view}/SKILL.md.

## Exact user-edit lines (repo-root .claude/skills, sandbox-denied)
# 351: lines for the user to edit by hand (.claude/skills is sandbox-denied)

## .claude/skills/guard-design/guarded-files.txt
Add these three lines:
- apps/maestro/src/core/generated-agents.ts
(Only generated-agents.ts. The guard script is already matched by `plugins/maestro/scripts/maestro-*-guard.js`, and the file leaves plugin-entries out on purpose. Manager, q075.)

## .claude/skills/guard-design/SKILL.md
- Line 16: replace "takes the `@reviewer-cold` step" with "takes the `@reviewer--cold-review` step (the generated agent of the "cold review" step)".
- Line 35: replace "(for example `reviewer-cold`)" with "(for example `reviewer--cold-review`, the generated agent of the cold review step)".
- Add bypass-catalogue row **42**. The table's columns are Bypass | Rule that closed it | Where:
  - **Bypass:** a maestro.json instance or agent name, or an agent-forks.json key, containing `..` or `/` makes the unsandboxed render's generated-agent sync write or delete files outside the project.
  - **Where:** `handoffRel`, `confinedPath` and `linkedOnPath` in apps/maestro/src/core/generated-agents.ts.
  - **Defence:** senders and orphan keys must pass `isPlainName`. Every write and delete must resolve under .claude/agents or .claude/handoffs; anything else is skipped and reported in `problems`.
  - **Task:** 351.

## .claude/skills/maestro-architecture/SKILL.md
- Line 213: replace `reviewer-cold` with `reviewer--cold-review` (the generated agent of the "cold review" step).


## Post-mortem
Items p131 to p135, recorded unreviewed: hooks not recording, channel files written in the worktree, missing HANDOFF lines, the path traversal caught by the cold review, the slug collision caught by @test.
