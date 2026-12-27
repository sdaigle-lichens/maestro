# 363 manager review, round 1: direction brief

## Goal
Update the managers rail, and an open manager page, from herdr's `pane.agent_status_changed` socket events instead of a 5 s poll, with a 15 s backstop poll and reconnect with backoff.

## Deviations
- **Driver input:** the driver takes a `connect(handlers)` factory instead of a ready-made `source`, because the event source needs the driver's handlers when it is created. The interface is otherwise unchanged.
- **Debounce:** there is one 250 ms window for all panes. It starts at the first event and later events do not extend it. A burst for one pane still gives one refresh, and events for several panes in one window share one refresh, not one refresh per pane.

## Decisions (your answers to q004, carried out)
- **Backstop poll:** 15 s in both modes (`MANAGERS_POLL_MS` = `MANAGERS_FALLBACK_POLL_MS`). Reconnect waits 1 s, 2 s, 4 s and so on, capped at 30 s, and resets when the subscription goes live.
- **Fast turn:** an event drops that manager's cached transcript. Main then always sends `managers:activity` with the manager keys, even when the snapshot did not change, and the open page reloads when its key is listed.
- **Going live:** the app refreshes every watched manager once. The pane set is unchanged, so that refresh causes no reconnect.
- **`pane.agent_detected`:** not used.
- **Bad input:** `parseHerdrEvent` is tolerant. `HERDR_EVENTS_BUILT_AGAINST = "0.9.5 / protocol 22"` records the version.

## Touches
- core: `herdr-client.ts` (`herdrEventsOver`, `nodeHerdrEvents` over `node:net`, `parseHerdrEvent`, `parseSocketPath`) and the new `managers-live-updates.ts` driver.
- main: `managers-rail.ts` (the driver replaces the `setInterval`; `refreshPanes`).
- IPC: `shared/ipc.ts` and the preload add the `managers:activity` event and `managers.onActivity`.
- renderer: `routes/manager.$key.tsx` subscribes per key.
- tests: new `test/core/managers-live-updates-363.test.ts` and `test/core/herdr-events-363.test.ts`, a comment in `test/isolation.test.ts`.
- No plugin change and no version bump.

## Sibling impact
- The managers-rail skill still says the poll is 5 s; @scribe updates it later on this path.
- A new manager is now found within at most 15 s instead of 5 s, as you agreed.

## Questions
Is the single shared debounce window acceptable, rather than one window per pane? The acceptance criterion (a burst for one pane gives one refresh) holds either way.

## Commit request (round 1, base 5216f47a)

Branch task-363, worktree /Users/samuel-d/Documents/gits/maestro-task-363. The commit is on top of 5216f47aec409277ca77c4fe539dc0319a2aebb8.

Files to stage, by path:
```
apps/maestro/.claude/skills/electron-shell-invariants/SKILL.md
apps/maestro/.claude/skills/managers-rail/SKILL.md
apps/maestro/src/core/herdr-client.ts
apps/maestro/src/core/managers-live-updates.ts
apps/maestro/src/main/managers-rail.ts
apps/maestro/src/preload/index.ts
apps/maestro/src/renderer/src/routes/manager.$key.tsx
apps/maestro/src/shared/ipc.ts
apps/maestro/test/isolation.test.ts
apps/maestro/test/core/herdr-events-363.test.ts
apps/maestro/test/core/herdr-events-363-gaps.test.ts
apps/maestro/test/core/managers-live-updates-363.test.ts
apps/maestro/test/core/managers-live-updates-363-gaps.test.ts
scribe-output/electron-shell-invariants.ast.json
```
Two developer skill files change (apps/maestro/.claude/skills/managers-rail and electron-shell-invariants, updated by @scribe). There is no plugin change and no version bump.

Proposed message:
```
feat(maestro): update managers rail from herdr status events (363)

Subscribe to herdr's pane.agent_status_changed events over its socket and
refresh a manager about 250 ms after its status changes. A 15 s backstop
poll runs in both modes. When the subscription is unavailable or drops,
reconnect with 1 s to 30 s backoff, and refresh once when it goes live.
A new managers:activity push makes an open manager page reload even when
the snapshot did not change.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified
- Done before this commit, on the working tree based on 5216f47a: `just typecheck` passes. The 7 affected test files pass (herdr-events-363, herdr-events-363-gaps, managers-live-updates-363, managers-live-updates-363-gaps, herdr-client, managers and isolation): 296 passed, 0 failed, 5 skipped (isolation cases that need built bundles). ESLint and Prettier pass.
- @reviewer: SUCCESS. Non-blocking warning: after a fast turn that happens while another refresh is running, the rail's badge (not the open page) can lag up to 30 s.
- Full verification left to the landing.
