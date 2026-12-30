# Commit request: 443

Commit on task-443 (worktree /Users/samuel-d/Documents/gits/maestro-task-443), parent 51f4d1ff.

## Message
feat(maestro): chat/log switch per session, Other sessions section, session log page removed (443)

- Every manager-page tab (manager and workers) gets a Chat / Log switch; Log shows only that session's log.
- Main resolves the log folder from a manager key + worker name or session id (no renderer path); reads follow no link, cap size, skip malformed lines; one tail for the open log.
- Sidebar "Other sessions": live sessions not shown elsewhere (herdr panes + fresh heartbeats; heartbeat-only fallback), opening a read-only chat and log at /session/$id.
- Session log page, its nav link, tabs, clean-up button, contexts, channels and providers removed.
- A final SessionEnd keeps the folder, marks it ended (no-follow writes), releases claims and drops run_id; the app-start clean-up deletes it after 7 days.
- Plugin libs regenerated; plugin 0.16.187; skills and plugin docs updated.

Task: .claude/maestro-tasks/443-every-live-session-shows-its-log-in-its-chat-view-other-live-sessions-get-a-sidebar-section-and-the-session-log-page-is-gone.md

## Files (104)
- .claude/agent-forks.json
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/lib/maestro-session.cjs
- .claude/scripts/maestro-session-cleanup.cjs
- .claude/scripts/maestro-session-heartbeat.cjs
- .claude/scripts/maestro-task-status.cjs
- .claude/skills/maestro-architecture/SKILL.md
- .claude/skills/maestro-architecture/sub-concepts/channels.md
- .claude/skills/maestro-architecture/sub-concepts/hooks.md
- .claude/skills/maestro-architecture/sub-concepts/session-end-reasons.md
- .claude/skills/maestro-architecture/sub-concepts/session-state.md
- apps/maestro/.claude/skills/claude-session-bridge/SKILL.md
- apps/maestro/.claude/skills/claude-session-bridge/sub-concepts/agent-sdk.md
- apps/maestro/.claude/skills/electron-shell-invariants/SKILL.md
- apps/maestro/.claude/skills/log-view/SKILL.md
- apps/maestro/.claude/skills/log-view/sub-concepts/deleting-sessions.md
- apps/maestro/.claude/skills/log-view/sub-concepts/hook-writers.md
- apps/maestro/.claude/skills/log-view/sub-concepts/panes.md
- apps/maestro/.claude/skills/log-view/sub-concepts/tailing-and-tabs.md
- apps/maestro/.claude/skills/managers-rail/SKILL.md
- apps/maestro/docs/ideas/sandcastle.md
- apps/maestro/src/core/claims.ts
- apps/maestro/src/core/contracts.ts
- apps/maestro/src/core/finished-scopes.ts
- apps/maestro/src/core/handoff-channels.ts
- apps/maestro/src/core/hook-registrations.ts
- apps/maestro/src/core/index.ts
- apps/maestro/src/core/plugin-entries/maestro-session.ts
- apps/maestro/src/core/session-heartbeat.ts
- apps/maestro/src/core/session-ipc.ts
- apps/maestro/src/core/session-log.ts
- apps/maestro/src/core/session-paths.ts
- apps/maestro/src/core/session-runtime.ts
- apps/maestro/src/core/session-sweep.ts
- apps/maestro/src/core/session-title.ts
- apps/maestro/src/core/worker-conversation.ts
- apps/maestro/src/core/worktree-tabs.ts
- apps/maestro/src/main/bundled-assets.ts
- apps/maestro/src/main/ipc.ts
- apps/maestro/src/main/managers-rail.ts
- apps/maestro/src/preload/index.ts
- apps/maestro/src/renderer/src/components/clean-sessions-button.tsx
- apps/maestro/src/renderer/src/components/managers-rail.tsx
- apps/maestro/src/renderer/src/components/session-log-panes.tsx
- apps/maestro/src/renderer/src/components/session-log-tabs.tsx
- apps/maestro/src/renderer/src/components/session-pane.tsx
- apps/maestro/src/renderer/src/components/top-nav.tsx
- apps/maestro/src/renderer/src/components/worker-chat.tsx
- apps/maestro/src/renderer/src/components/worktree-tab-bar.tsx
- apps/maestro/src/renderer/src/dev-stub/projects.ts
- apps/maestro/src/renderer/src/dev-stub/session-log.ts
- apps/maestro/src/renderer/src/routeTree.gen.ts
- apps/maestro/src/renderer/src/routes/__root.tsx
- apps/maestro/src/renderer/src/routes/maestro-tasks.tsx
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/routes/session-log.tsx
- apps/maestro/src/renderer/src/utils/managers-context.tsx
- apps/maestro/src/renderer/src/utils/session-context.tsx
- apps/maestro/src/renderer/src/utils/session-log-context.tsx
- apps/maestro/src/renderer/src/utils/worktree-log-context.tsx
- apps/maestro/src/shared/ipc.ts
- apps/maestro/test/core/dead-code-removal-152.test.ts
- apps/maestro/test/core/dedupe-project-roots.test.ts
- apps/maestro/test/core/guard-once-321.test.ts
- apps/maestro/test/core/hooks-subfolder-202.test.ts
- apps/maestro/test/core/install.test.ts
- apps/maestro/test/core/per-session-state.test.ts
- apps/maestro/test/core/plan-reviewer-157.test.ts
- apps/maestro/test/core/run-metrics.test.ts
- apps/maestro/test/core/session-cleanup-python3-179.test.ts
- apps/maestro/test/core/session-end-resumable-159.test.ts
- apps/maestro/test/core/session-ipc.test.ts
- apps/maestro/test/core/session-log.test.ts
- apps/maestro/test/core/session-sweep-caps.test.ts
- apps/maestro/test/core/session-sweep.test.ts
- apps/maestro/test/core/worktree-isolation.test.ts
- apps/maestro/test/core/worktree-tabs.test.ts
- apps/maestro/test/isolation.test.ts
- apps/maestro/test/renderer/session-log-context.test.ts
- apps/maestro/test/renderer/worktree-log-context.test.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/docs/app/overview.md
- plugins/maestro/docs/app/session-and-log.md
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-session.cjs
- plugins/maestro/scripts/maestro-session-cleanup.cjs
- plugins/maestro/scripts/maestro-session-cleanup.sh
- plugins/maestro/scripts/maestro-session-heartbeat.js
- plugins/maestro/scripts/maestro-task-status.cjs
- scribe-output/log-view.ast.json
- apps/maestro/src/core/live-sessions.ts
- apps/maestro/src/core/session-end.ts
- apps/maestro/src/main/session-logs.ts
- apps/maestro/src/renderer/src/components/chat-log-switch.tsx
- apps/maestro/src/renderer/src/components/session-log-panel.tsx
- apps/maestro/src/renderer/src/routes/session.$id.tsx
- apps/maestro/src/renderer/src/utils/chat-log-view.ts
- apps/maestro/src/renderer/src/utils/other-sessions.ts
- apps/maestro/src/renderer/src/utils/session-log-tail.ts
- apps/maestro/test/core/live-sessions-443.test.ts
- apps/maestro/test/core/session-end-443.test.ts
- apps/maestro/test/renderer/chat-log-view-and-other-sessions.test.ts
- apps/maestro/test/renderer/session-log-tail.test.ts

## Verified
- Tree 852bcd43 (before scribe round 5, markdown only after): `just affected-tests` 11667 passed, 0 failed, 21 skipped; typecheck, lint, check green (reviewer round 5).
- Manager review on-track (m017); cold review passed (3 rounds); reviewer SUCCESS (round 5).
- Full verification left to the landing (the merge turn's `tested` run).

## Notes for the merge
- Host-run files change (.claude/scripts/**, .claude/skills/**, .claude/maestro.json, .claude/agent-forks.json from the host's `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-443 refresh:runtime`): the merge needs the user's recorded answer.
- Plugin version: already 0.16.187 (main 0.16.186), as the manager confirmed.
- Open doubts: maestro-task-status ended check vs core isSessionEnded untested; readFileNoFollow has no size cap on session.json; routeTree.gen.ts hand-edited; contracts.ts (~3,130 lines) grew without a split.
- Post-mortem items p024 to p031.
