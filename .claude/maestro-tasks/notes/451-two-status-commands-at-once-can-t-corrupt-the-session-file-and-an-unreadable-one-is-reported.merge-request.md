Merge request: 451, two status commands at once can't corrupt the session file, and an unreadable one is reported

Merge task-451 at 095bbf0821fb4636796a1cde88d3a8c3cbe059a4 into the default branch.
- This commit is task commit 37b6fcfb merged with a3635e44 (the commit handed over in the merge turn). The merge had no conflicts.
- Main has since moved to 19f8f3dd, which only changes task file 453. Per the manager, that doesn't void this run.

Full verification: `tested --base a3635e4491ba7ebda38d9c01e301224f3512904a` ran `pnpm verify` on 095bbf0821fb, recorded GREEN, full verification green on it.
- Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261230T235627.log.
- The first run was red only because jsdom was missing; the user ran `pnpm install --frozen-lockfile` in the container, and the one allowed rerun passed.

Version rule: any change under plugins/maestro/ bumps plugin.json (patch). This branch has 0.16.189, and a3635e44 has 0.16.188.

The host runs these files, so the merge needs the user's answer for this commit:
- Skills (3):
  - .claude/skills/guard-design/guarded-files.txt
  - .claude/skills/maestro-architecture/sub-concepts/session-state.md
  - .claude/skills/task-queue/sub-concepts/epics.md
- Scripts and settings (16):
  - .claude/agent-forks.json
  - .claude/maestro.json
  - .claude/scripts/lib/maestro-epic.cjs
  - .claude/scripts/lib/maestro-generated-agents.cjs
  - .claude/scripts/lib/maestro-session.cjs
  - .claude/scripts/lib/maestro-skill-availability.cjs
  - .claude/scripts/lib/maestro-stop-instructions.cjs
  - .claude/scripts/lib/maestro-worker-runtime.cjs
  - .claude/scripts/maestro-handback-gate.cjs
  - .claude/scripts/maestro-inject-agent-context.cjs
  - .claude/scripts/maestro-next-action.cjs
  - .claude/scripts/maestro-resume-target.cjs
  - .claude/scripts/maestro-session-heartbeat.cjs
  - .claude/scripts/maestro-set-session-workflow.cjs
  - .claude/scripts/maestro-subagent-log.cjs
  - .claude/scripts/maestro-task-status.cjs
- Plugin source (17):
  - plugins/maestro/.claude-plugin/plugin.json
  - plugins/maestro/scripts/lib/maestro-epic.cjs
  - plugins/maestro/scripts/lib/maestro-generated-agents.cjs
  - plugins/maestro/scripts/lib/maestro-rule-move.cjs
  - plugins/maestro/scripts/lib/maestro-session.cjs
  - plugins/maestro/scripts/lib/maestro-skill-availability.cjs
  - plugins/maestro/scripts/lib/maestro-stop-instructions.cjs
  - plugins/maestro/scripts/lib/maestro-worker-runtime.cjs
  - plugins/maestro/scripts/maestro-handback-gate.js
  - plugins/maestro/scripts/maestro-inject-agent-context.js
  - plugins/maestro/scripts/maestro-next-action.js
  - plugins/maestro/scripts/maestro-resume-target.cjs
  - plugins/maestro/scripts/maestro-session-heartbeat.js
  - plugins/maestro/scripts/maestro-set-session-workflow.cjs
  - plugins/maestro/scripts/maestro-subagent-log.js
  - plugins/maestro/scripts/maestro-task-status.cjs
  - plugins/maestro/scripts/maestro-team-meeting.cjs

Also changed:
- 15 files under apps/maestro/src/core, including the new session-state.ts and dir-lock.ts
- 11 test files

Follow-ups, not blockers:
- the sweep trusts main_root from session.json
- task-status plan in a worktree after a sweep gives a raw ENOENT
- fixed temp names remain in writers that don't touch the session file (out of scope)
