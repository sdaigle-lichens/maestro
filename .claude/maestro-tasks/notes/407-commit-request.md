# Commit request: task 407 (commit stop, base 9b2f881d38996555552535c7046b53462ead0064)

## Proposed message
```
fix(guard): one shared shell set for the pinned git guard and one Docker worker predicate (407)

- shell-names.ts: the union of every earlier shell list; the pinned-run planner, approval guard,
  heartbeat and hook proof read it; the planner's runner list is built from it; busybox sh/ash
  applets are read or refused in both forms
- docker-worker.ts: isContainerWorker reads MAESTRO_WORKER_RUNTIME trimmed and lowercased; core,
  libs and plugin scripts use it; 5 named self-contained copies keep the same reading
- guard-design catalogue row 43; plugin 0.16.158 -> 0.16.159; libs and mirrors refreshed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files (all staged by path; nothing else in the tree)
```
 M .claude/agent-forks.json
 M .claude/maestro.json
 M .claude/scripts/lib/maestro-epic.cjs
 M .claude/scripts/lib/maestro-session.cjs
 M .claude/scripts/lib/maestro-skill-availability.cjs
 M .claude/scripts/lib/maestro-stop-instructions.cjs
 M .claude/scripts/lib/maestro-worker-runtime.cjs
 M .claude/scripts/maestro-agent-forks.cjs
 M .claude/scripts/maestro-approval-guard.cjs
 M .claude/scripts/maestro-check-runtime.cjs
 M .claude/scripts/maestro-enable-task-routing.cjs
 M .claude/scripts/maestro-human-review-gate.cjs
 M .claude/scripts/maestro-inject-agent-context.cjs
 M .claude/scripts/maestro-step1-gates.cjs
 M .claude/scripts/maestro-task-status.cjs
 M .claude/skills/guard-design/SKILL.md
 M .claude/skills/guard-design/guarded-files.txt
 M .claude/skills/maestro-architecture/SKILL.md
 M .claude/skills/workers-and-landing/SKILL.md
 M apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md
 M apps/maestro/src/core/approval-guard.ts
 M apps/maestro/src/core/approval-record-files.ts
 M apps/maestro/src/core/hook-arbitration.ts
 M apps/maestro/src/core/plugin-entries/maestro-session.ts
 M apps/maestro/src/core/plugin-entries/maestro-skill-availability.ts
 M apps/maestro/src/core/plugin-entries/maestro-stop-instructions.ts
 M apps/maestro/src/core/protected-plugin.ts
 M apps/maestro/src/core/session-heartbeat.ts
 M apps/maestro/src/core/worker-hook-proof.ts
 M apps/maestro/src/core/worker-runtime.ts
 M apps/maestro/src/core/worktree-deps.ts
 M apps/maestro/test/core/runtime-374-cli.test.ts
 M plugins/maestro/.claude-plugin/plugin.json
 M plugins/maestro/scripts/lib/maestro-epic.cjs
 M plugins/maestro/scripts/lib/maestro-session.cjs
 M plugins/maestro/scripts/lib/maestro-skill-availability.cjs
 M plugins/maestro/scripts/lib/maestro-stop-instructions.cjs
 M plugins/maestro/scripts/lib/maestro-worker-runtime.cjs
 M plugins/maestro/scripts/maestro-agent-forks.cjs
 M plugins/maestro/scripts/maestro-approval-guard.js
 M plugins/maestro/scripts/maestro-check-runtime.cjs
 M plugins/maestro/scripts/maestro-enable-task-routing.js
 M plugins/maestro/scripts/maestro-human-review-gate.js
 M plugins/maestro/scripts/maestro-inject-agent-context.js
 M plugins/maestro/scripts/maestro-sandbox-allow.cjs
 M plugins/maestro/scripts/maestro-step1-gates.cjs
 M plugins/maestro/scripts/maestro-task-status.cjs
 M plugins/maestro/scripts/maestro-team-meeting.cjs
 M scribe-output/maestro-architecture.ast.json
 M scribe-output/workers-and-landing.ast.json
?? apps/maestro/src/core/docker-worker.ts
?? apps/maestro/src/core/shell-names.ts
?? apps/maestro/test/core/shell-names-407.test.ts```
Includes .claude/maestro.json and .claude/agent-forks.json: runtime version stamps only (0.16.158 -> 0.16.159) written by the host's `pnpm refresh:runtime`. Also .claude/skills/** concept-skill updates (guard-design, workers-and-landing, maestro-architecture) and scribe-output stamps.

## Verified on this tree (uncommitted, base 9b2f881d38996555552535c7046b53462ead0064)
- parity.test.ts: 44/44 after the host refresh
- 16 affected test files: 954 passed, 5 skipped; `just typecheck` ok
- full verification left to the landing (merge turn `tested` run)

## Notes
- Version becomes 0.16.160 in the merge turn when main is brought in (manager direction).
- The host refresh asked in q005 was run by the user in this pane.
