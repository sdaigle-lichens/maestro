# 267 manager review — direction brief (round 1)

## Goal
Build a right-hand rail in the Maestro app. It shows every live epic manager in herdr, from every project, as an avatar with a needs-you badge and an unread dot. Under the avatars it shows the open project's closed managers as a "Not running" group, each with a "Copy start command" button. This follows the approved design q002.

## Deviations
- The unread dot compares the newest message **id** with the seen record, not a time, because the SDK's stored messages carry no timestamps. markSeen stores that id.
- `startLine` also returns `{ok:false, reason:"error"}` when an epic is missing or can't be read, in addition to `live`.
- The main process writes the clipboard (`managers:copyStartLine`) and returns the line and notices. It only accepts keys of the cached Not running list, and markSeen only accepts keys of avatars on screen.
- Task-scope managers (`task:NNN`) are not shown; only `.claude/epics/*` managers are.
- `@repo/ui` has no tooltip component, so the tooltip is a small hover/focus panel plus an aria-label.
- A manager never opened shows the unread dot as soon as it has written anything.

## Decisions
- q002 is applied: herdr is polled every 5 s, and a transcript is re-read only when its pane's session, status or title changed, or after 30 s.
- herdr is found on the GUI PATH with `resolveOnPath` (the same helper the claude CLI lookup uses). Only `herdr pane list` has been run against herdr 0.9.5; read, prompt, send-keys and focus are untested until the next tasks use them.

## Touches
- New: `apps/maestro/src/core/herdr-client.ts`, `src/core/managers.ts`, `src/main/managers-rail.ts`, `renderer/src/components/managers-rail.tsx`, `renderer/src/utils/managers-context.tsx`, `renderer/src/utils/managers.ts`, `renderer/src/routes/manager.$key.tsx`.
- Changed: `src/core/contracts.ts`, `src/shared/ipc.ts`, `src/preload/index.ts`, `src/main/ipc.ts`, `renderer/src/routes/__root.tsx`, `routeTree.gen.ts` (regenerated).
- Not changed: `epics.ts`, `manager-channels.ts`, `worker-delivery.ts`, `worker-herdr-relay.ts`, `agent-sdk.ts` (the existing `readStoredMessages` was enough), `plugins/`.

## Sibling impact
- The next task (manager page) fills the placeholder `/manager/$key` route and uses herdr-client's read, prompt, send-keys and focus.
- The isolation test needs herdr-client.ts on its reviewed child_process list. That entry is @test's next step and is the only failing check right now.

## Questions
- Is it fine to leave task-scope (`task:NNN`) managers out of the rail for this task?

Commit: none yet (uncommitted on task-267). Run so far: typecheck, lint and build pass. isolation.test.ts fails 1 of 83, only on the missing list entry. Unit tests are not written yet (@test is next). Full verification left to the landing.


## Commit request

Commit: base 42196fb7dbbbde7a4774f98b429dc35024801075 (nothing committed yet on task-267). Run on this tree:
- just typecheck: pass
- eslint and prettier: clean
- affected tests: 4 files, 202 tests passed (managers, herdr-client, managers-rail-267, isolation)
- full verification left to the landing

Files staged by path (all of them are this task's):
- `pps/maestro/.claude/skills/claude-session-bridge/SKILL.md`
- `apps/maestro/src/core/contracts.ts`
- `apps/maestro/src/main/ipc.ts`
- `apps/maestro/src/preload/index.ts`
- `apps/maestro/src/renderer/src/routeTree.gen.ts`
- `apps/maestro/src/renderer/src/routes/__root.tsx`
- `apps/maestro/src/shared/ipc.ts`
- `apps/maestro/test/isolation.test.ts`
- `scribe-output/claude-session-bridge.ast.json`
- `apps/maestro/.claude/skills/managers-rail/`
- `apps/maestro/src/core/herdr-client.ts`
- `apps/maestro/src/core/managers.ts`
- `apps/maestro/src/main/managers-rail.ts`
- `apps/maestro/src/renderer/src/components/managers-rail.tsx`
- `apps/maestro/src/renderer/src/routes/manager.$key.tsx`
- `apps/maestro/src/renderer/src/utils/managers-context.tsx`
- `apps/maestro/src/renderer/src/utils/managers.ts`
- `apps/maestro/test/core/herdr-client.test.ts`
- `apps/maestro/test/core/managers.test.ts`
- `apps/maestro/test/renderer/managers-rail-267.test.ts`

Proposed message:

```
feat(maestro): managers rail with live herdr managers, needs-you badge and Not running group (267)

Adds herdr-client.ts (the app's one herdr client), managers.ts (pane-to-epic join
with the /clear title fallback, badge and unread rule, seen record, Not running
rule, start line over openManagerPlan), the main-process poller and IPC, the
renderer rail and a placeholder /manager/$key route, unit tests with a fake
herdr, and the managers-rail concept skill.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Note for the merge: the branch changes `apps/maestro/.claude/skills/**`, so it may need the user's host-run-change answer at merge time. No plugin change, so no version bump.


## Merge request

Commit fb95eed1a9ec6edacfe4af58063f6e5f9499cd3a on task-267: task commit b67a960e with the handed default-branch commit 5bcc097c merged in cleanly. The merge brought in 3 files: the plugin-libs-parity skill, its scribe-output file, and scribe.config.json.
Run on it: `pnpm verify` (verify_command) through `tested --base 5bcc097c`. VERIFY PASSED, recorded GREEN. Full verification green on it. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261218T141534.log
Merge plan: the host's `excluded merge` command (printed by `maestro-task-status.cjs merge`) merges task-267 into the default branch with --no-ff, removes the worktree and records the landing.
The branch changes apps/maestro/.claude/skills/** (a new managers-rail skill and the claude-session-bridge edit), so a host-run-change answer from the user may be needed.
