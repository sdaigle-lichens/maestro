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
