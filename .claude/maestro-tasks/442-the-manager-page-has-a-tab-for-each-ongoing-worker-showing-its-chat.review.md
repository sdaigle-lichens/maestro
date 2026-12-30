# 442 manager review, round 1 (direction brief)

## Goal
Manager page header: manager tab + one read-only tab per unfinished worker (epic or lone task), with the same chat display as the manager's. Section A of plan-chat-and-log-tabs.md only; no log view.

## Deviations
- Docker transcripts: the SDK alpha session store can't read the kept folder by itself. We wrote a small tolerant line reader that feeds the SDK through a read-only session store, and the SDK still links the messages. The ticket allowed this fallback.
- Host transcripts: no link or size check of our own, because the skill forbids walking ~/.claude/projects.
- Manager messages a worker picked up mid-turn are dropped by the SDK and not shown.
- The tab row is hidden when the manager has no unfinished worker.
- core/manager-page.ts (guarded) is unchanged. The worker reader is a new module.

## Decisions
- New core module worker-conversation.ts, added to guarded-files.txt (decides authorship and resolves sessions).
- New IPC calls on managers: workers, workerConversation, focusWorker, unwatchWorkers, onWorkerActivity. A worker's event never re-reads the manager transcript. Only the open tab is read.
- Expected update delay for a working worker: up to about 5 s (stated in the skill).
- Chat display moved into shared components (manager-chat.tsx), used by both tabs. The worker tab (worker-chat.tsx) has no reply box, options or approval buttons, only "Open in herdr".
- plugin-libs regenerated (worker-delivery.ts export only). Bundles unchanged, so no version bump.

## Touches
core: worker-conversation.ts (new), agent-sdk.ts, contracts.ts, index.ts, managers-live-updates.ts, worker-delivery.ts. main: ipc.ts, managers-rail.ts. preload/index.ts, shared/ipc.ts. renderer: routes/manager.$key.tsx, components/manager-chat.tsx (new), components/worker-chat.tsx (new), utils/manager-worker-tabs.ts (new). Docs: managers-rail SKILL.md, workers-and-landing sub-concepts/manager-page.md, guard-design guarded-files.txt.

## Sibling impact
- 445: manager-menu.ts and the menu rules are untouched. manager-page-269 / managers-435 tests are not edited. Skill and sub-concept edits are additive. Merge order per your direction.
- 444: shared skill text only. Whoever merges second takes main in.

## Questions
- Is it OK to hide the tab row when there are no unfinished workers (manager tab only)?
- Is it acceptable that manager messages picked up mid-turn are not shown, as an SDK limitation?
