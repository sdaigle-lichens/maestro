# Question q002: 267-the-maestro-app-shows-every-live-epic-manager-in-herdr-as-an-avatar-in-a-right-hand-rail-with-a-needs-you-badge.md

- Task: 267-the-maestro-app-shows-every-live-epic-manager-in-herdr-as-an-avatar-in-a-right-hand-rail-with-a-needs-you-badge.md
- Question file: .claude/maestro-tasks/notes/267-design-question.md
- Written: 2026-12-18T13:40:30.429Z
- From session: manager-sidebar-267

# 267 design question: approve the managers-rail design?

Task: 267-the-maestro-app-shows-every-live-epic-manager-in-herdr-as-an-avatar-in-a-right-hand-rail-with-a-needs-you-badge.md

The design-check start skill said a design pass is needed (a new herdr client and a new cross-project managers module). The brief is below. **What I need decided:** approve it, or name what to change.
**If unanswered, I'd assume:** the design as written, with the assumptions under "Open questions".

## Design Brief

**Module:** `src/core/managers.ts`. It produces what the managers rail shows: avatars for live epic managers in herdr across every workspace, plus the open project's "Not running" group. It also builds the "Copy start command" line.

**Concepts touched:** epics (`epics.ts`: `readEpicState`, `isManagerSessionLive`, `openManagerPlan`, `mainCheckoutRoot`; read only), manager channels (`CHANNEL_DIALOG_NOTICE`; read only), plain questions (`MANAGER_QUESTION_MARKER` from `manager-question-gate.ts`), the claude-session bridge (`agent-sdk.ts` `readStoredMessages`, which already wraps `getSessionMessages(sessionId, {dir})`; it gets a small extension only if reading another project's folder needs one), main-side state that survives a project switch (like the worktree log tabs), the isolation test.

**Interface:**
- `src/core/herdr-client.ts` (new, app-only, the one herdr module; added once to the isolation test's child_process list). It exports `HerdrPort { listPanes(): Promise<HerdrPane[] | null>; readPane(id); promptAgent(id, text); sendKeys(id, keys); focusPane(id) }` and `nodeHerdr({ env })`. `nodeHerdr` uses execFile argv (no shell), herdr is looked up on the GUI PATH the same way the claude CLI is, and every call names an explicit pane id (never `--current` or the focused pane). JSON parsing is tolerant: unknown fields are ignored, and any error or missing binary returns `null`/unavailable, never a throw. `HerdrPane = { paneId, cwd, agentStatus, title, sessionId | null }`. worker-delivery.ts and worker-herdr-relay.ts stay as they are.
- `managers.ts`:
  - `snapshotManagers({ herdr, openProjectRoot, readMessages, seen, now }) -> Promise<{ herdr: "ok" | "unavailable"; avatars: ManagerAvatar[]; notRunning: ClosedManager[] }>`
    - `ManagerAvatar = { key, slug, projectName, projectRoot, paneId, initials, color, state: "working" | "waiting" | "blocked", needsYou, unread, rerunSetManager }`
  - `startLine(projectRoot, slug, at?) -> { ok: true, line, notices: string[] } | { ok: false, reason: "live" }`. The line is `cd <shell-quoted launchFrom> && <plan.command>`, computed at click time from `openManagerPlan()`. The notices cover `unknown-marketplace` (copied without the flag, with the reason), `on` (`CHANNEL_DIALOG_NOTICE`) and `channelsBlocked`. When the plan throws for a live manager, the result is `{ok:false}` and nothing is copied.
  - `markSeen(seenFile, key, at)` / `readSeen(seenFile)`: a JSON file whose path main supplies from userData.
  - Invariants:
    - The join is per pane: cwd → git main-checkout root → `.claude/epics/*/state.json`; `manager.session_id === pane.sessionId` wins.
    - The fallback is pane title === `manager.name`, which sets `rerunSetManager`.
    - `key` = main-checkout root + slug. Colour = a fixed palette indexed by a stable hash of the key; initials come from the slug. Both are stable across restarts.
    - State: `working`; `idle`/`done` → `waiting`; `blocked`.
    - `needsYou` = blocked, OR the latest marked question (assistant text containing the marker) has no later user message.
    - `unread` = an assistant message newer than seen[key] and not needsYou.
    - `notRunning` = the open project's epics only: at least one task not done, the manager not live by `isManagerSessionLive`, and no avatar for that key. It needs no herdr.

**Hidden behind it:** herdr argv and JSON quirks, git-root resolution, the epic join and its fallback, the badge/unread rule, the colour/initials derivation, the closed-manager rule and the command assembly. The renderer gets one snapshot over IPC.

**Seam:** herdr is true external, so it gets an injected `HerdrPort` (adapters: `nodeHerdr`, and a fake in tests). Transcripts come through an injected `readMessages(sessionId, dir)` (adapters: `readStoredMessages`, and a fake). Epic state files and the seen file are local-substitutable (tmp dirs in tests), so they need no port. `src/main` owns the poll interval, holds the last snapshot (so it survives a project switch), owns the userData path and exposes the IPC (`managers:snapshot`, `managers:copyStartLine`, `managers:markSeen`) through shared/ipc.ts and preload. The renderer adds a rail beside the session pane in `__root.tsx` and a placeholder `/manager/$key` route.

**Alternatives rejected:**
- (B) Flexible: the join, badge and notRunning as separate exports, with main composing them. Main would then sequence the logic and the tests would have to run through main.
- (C) managers.ts spawning herdr itself: it can't be tested with a fake, and it breaks "one herdr module".
- (D) Putting the new code in epics.ts: that file is bundled into the plugin, and the ticket forbids it.

**Tests:** `test/core/managers.test.ts` and `herdr-client` parse tests with a fake herdr and a fake readMessages over tmp epic dirs:
- two projects listed
- a subfolder cwd
- the /clear title fallback with the hint
- stable initials and colour
- the badge: blocked / marked question vs the unread dot
- the seen record round-trip
- herdr unavailable
- the notRunning rule
- startLine: resume, fresh, channels on, off and unknown-marketplace, a path with a space, live → nothing

Plus the isolation-test list entry. No e2e, Electron or live herdr test. No existing tests are deleted.

**Open questions:**
1. "Opening a manager" (which clears the dot) = clicking its avatar, i.e. a `markSeen` on navigation. I'll assume yes.
2. The poll interval is 5 s while the window is open. I'll assume that's fine.
