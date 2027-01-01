# 451 commit request (branch task-451)

Commit: on task-451, HEAD before commit 2bf0762410d2b2fa0bb5928f985e654b34b51325 (base, no task commit yet).

Message:
fix(session): safe concurrent session.json writes; unreadable file is reported (451)

- one core helper (session-state.ts) for every session.json writer: unique temp
  name, short lock next to the file (dir-lock.ts, shared with epics), re-read
  inside the lock; only a dead holder's lock is broken; bounded 5 s wait
- unparseable session.json: commands exit non-zero naming the file and write
  nothing; hooks fail open and never overwrite it
- swept session folders are not recreated by late hooks (.swept marks in every
  checkout, fail closed); lock excluded from the worktree copy
- plugin 0.16.189, libs and .claude/scripts mirrors rebuilt; docs updated

Files (62, staged by path, no node_modules):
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
- .claude/skills/guard-design/guarded-files.txt
- .claude/skills/maestro-architecture/sub-concepts/session-state.md
- .claude/skills/task-queue/sub-concepts/epics.md
- apps/maestro/src/core/epics.ts
- apps/maestro/src/core/handoff-channels.ts
- apps/maestro/src/core/index.ts
- apps/maestro/src/core/meeting-mode.ts
- apps/maestro/src/core/next-action.ts
- apps/maestro/src/core/no-follow-fs.ts
- apps/maestro/src/core/plugin-entries/maestro-session.ts
- apps/maestro/src/core/runtime-helpers.ts
- apps/maestro/src/core/session-end.ts
- apps/maestro/src/core/session-name.ts
- apps/maestro/src/core/session-paths.ts
- apps/maestro/src/core/session-runtime.ts
- apps/maestro/src/core/session-sweep.ts
- apps/maestro/test/core/channel-scope-gaps.test.ts
- apps/maestro/test/core/session-name.test.ts
- apps/maestro/test/core/team-meeting.test.ts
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
- apps/maestro/src/core/dir-lock.ts
- apps/maestro/src/core/session-state.ts
- apps/maestro/test/core/session-state-451-cli-2.test.ts
- apps/maestro/test/core/session-state-451-cli-3.test.ts
- apps/maestro/test/core/session-state-451-cli-4.test.ts
- apps/maestro/test/core/session-state-451-cli-5.test.ts
- apps/maestro/test/core/session-state-451-cli-common.ts
- apps/maestro/test/core/session-state-451-cli.test.ts
- apps/maestro/test/core/session-state-451.test.ts
- apps/maestro/test/core/session-swept-mark-451.test.ts

Note per q008: includes .claude/maestro.json (runtimeVersion) and .claude/agent-forks.json (pluginVersion), only 0.16.188 -> 0.16.189 from the host refresh. Also touches .claude/skills/** (session-state.md, epics.md, guarded-files.txt) and .claude/scripts/** mirrors: skills/settings-class changes may need the user's answer.

Verified on this tree (uncommitted, over 2bf0762): `just affected-tests` 385 files, 9080 passed, 0 failed, 18 skipped, no sandbox skips; `pnpm --filter maestro exec vitest run test/core/parity.test.ts` 44/44 passed after the host refresh; `just typecheck`, `just lint`, `just check` passed (reviewer). Full verification left to the landing.

Workflow: backend, manager review (m020 on-track), cold review (passed round 7), test (passed), reviewer (passed), scribe done. Post-mortem p036-p040.
Follow-ups (not blockers): sweep trusts main_root from session.json; task-status plan in a worktree after a sweep gives raw ENOENT; fixed temp names in non-session writers (out of scope per m020 Q3).
